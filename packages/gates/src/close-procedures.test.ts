import { resolve } from "node:path";
import { type MergedPull, type TargetClose, TRIAL_LIMITS } from "@mark1russell7/canon-ontology";
import { startNodeContext } from "@mark1russell7/otel-ts/node/context";
import { captureTelemetry } from "@mark1russell7/rigor-testkit/otel";
import type { RestClient } from "@procedures/gh";
import { describe, expect, it } from "vitest";
import { closeProcedures, type RateOutput } from "./close-procedures.ts";
import { classOfClose, closesOfPull, readTargetCloses } from "./close-rate-reads.ts";
import { CLOSE_SAMPLE_PLAN } from "./close-sample.ts";
import type { Git } from "./target-history.ts";
import { runProcedure } from "./typed-procedure.ts";

type Request = Parameters<RestClient["request"]>[0];

const ROOT = resolve(import.meta.dirname, "../../..");
const DAY_MS = 86_400_000;
const TARGETS = 200;
const idOf = (index: number): string => `target.find-copy.t${String(index)}`;

/** This function gives a git whose first version has 200 targets, and whose second version has all targets but the first `gone`. */
function gitWith(gone: number): Git {
  const lines = (from: number): string => Array.from({ length: TARGETS - from }, (_, index) => `100644 blob ${String(index + from)}\tontology/target/${String(index + from)}.json\n`).join("");
  return (args, input) => {
    if (args[0] === "rev-parse") return Promise.resolve("false\n");
    if (args[0] === "log") return Promise.resolve("one 86400\ntwo 864000\n");
    if (args[0] === "ls-tree") return Promise.resolve(lines(args[2] === "one" ? 0 : gone));
    const texts = (input ?? "").trim().split("\n").map((id) => [id, JSON.stringify({ id: idOf(Number(id)), attrs: { claimable: true } })] as const);
    return Promise.resolve(texts.map(([id, text]) => `${id} blob ${String(Buffer.byteLength(text))}\n${text}\n`).join(""));
  };
}

/** This function gives a merged pull request that closes the target `index`. */
const itemOf = (index: number): object => ({
  repository_url: "https://api.github.com/repos/acme/r",
  html_url: `https://github.com/acme/r/pull/${String(index)}`,
  user: { login: "ann", type: "User" },
  pull_request: { merged_at: "1970-01-09T00:00:00Z" },
  body: `Target: ${idOf(index)}`,
});

/** This function gives a client with `count` merged pull requests. The search of more than one day has more results than GitHub gives. */
function githubWith(count: number, mergerOf: (index: number) => string): { readonly client: Pick<RestClient, "request">; readonly searches: string[] } {
  const searches: string[] = [];
  const answerOf = ({ path, query }: Request): unknown => {
    if (path !== "/search/issues") return { merged_by: { login: mergerOf(Number(path.slice(path.lastIndexOf("/") + 1))) } };
    const q = String(query?.["q"]);
    searches.push(q);
    const [, first, last] = /merged:(\S+)\.\.(\S+)/u.exec(q) ?? [];
    if (first !== last) return { total_count: 1_013, items: [] };
    return first === "1970-01-09" ? { total_count: count, items: Array.from({ length: count }, (_, index) => itemOf(index)) } : { total_count: 0, items: [] };
  };
  return { client: { request: (request: Request) => Promise.resolve({ status: 200, headers: {}, body: answerOf(request) }) } as unknown as Pick<RestClient, "request">, searches };
}

const input = { root: ROOT, ref: "HEAD", days: 30, now: 40 * DAY_MS };

describe("the closes of the targets", () => {
  const merged: MergedPull = { repository: "acme/r", author: "ann", bot: false, association: "NONE", mergedAt: "1970-01-09T00:00:00Z", url: "https://github.com/acme/r/pull/1", body: "Target: target.a\nTarget: target.b" };
  const spans = ["target.a", "target.b", "target.c"].map((target) => ({ target, start: 0, end: DAY_MS }));

  it("a pull request closes the targets that it names and that left the list, and a bot closes none", () => {
    expect(closesOfPull(merged, new Set(["target.b"])).map(({ target }) => target)).toEqual(["target.b"]);
    expect(closesOfPull({ ...merged, bot: true }, new Set(["target.b"]))).toEqual([]);
  });

  it("the class of a close is the class of its merger", () => {
    const close = { author: "ann", repository: "acme/r" };
    expect(["ann", "acme", "bob", "merge[bot]", undefined].map((mergedBy) => classOfClose({ ...close, ...(mergedBy === undefined ? {} : { mergedBy }) }))).toEqual(["agent", "owner", "person", "bot", "unknown"]);
  });

  it("only a close that a person merged counts, and a target with two pull requests counts one time", async () => {
    const mergers = (closes: readonly TargetClose[]): Promise<readonly TargetClose[]> => Promise.resolve(closes.map((close) => ({ ...close, mergedBy: close.url.endsWith("/2") ? "bob" : "ann" })));
    const search = (): Promise<readonly MergedPull[]> => Promise.resolve([merged, { ...merged, url: "https://github.com/acme/r/pull/2", body: "Target: target.a" }]);
    expect(await readTargetCloses(spans, { search, mergers }, 2 * DAY_MS)).toEqual({ closed: new Set(["target.a"]), classes: { owner: 0, person: 1, bot: 0, agent: 1, unknown: 0 } });
  });
});

describe("the procedures of the closes", () => {
  // The logger binds to the first context of the process, so one test has each check of the telemetry.
  it("give a span and a duration for each call, a log record of the result, and an error record for a bad result", async () => {
    const capture = captureTelemetry();
    const done = (): Promise<void> => Promise.resolve();
    const toCapture = { onStart: () => undefined, onEnd: (span: Parameters<typeof capture.spanExporter.export>[0][number]) => capture.spanExporter.export([span], () => undefined), forceFlush: done, shutdown: done };
    const context = startNodeContext({ serviceName: "canon-closes", spanProcessors: [toCapture], meterProvider: () => capture.meterProvider, loggerProvider: () => capture.loggerProvider });
    try {
      const rateOf = (closes: number, merger: string): Promise<RateOutput> => runProcedure(closeProcedures(githubWith(closes, () => merger).client, () => gitWith(closes)).rate, input);
      const good = await rateOf(8, "bob");
      expect(good).toMatchObject({ targets: TARGETS, closed: 8, classes: { person: 8, agent: 0 }, now: TRIAL_LIMITS, read: "agree" });
      expect(await rateOf(8, "ann")).toMatchObject({ closed: 0, classes: { person: 0, agent: 8 }, read: "disagree" });
      await expect(runProcedure(closeProcedures(undefined).sample, { read: "2026-12-29" })).rejects.toThrow("GITHUB_TOKEN");
      const empty = { request: () => Promise.resolve({ status: 200, headers: {}, body: { total_count: 0, items: [] } }) } as unknown as Pick<RestClient, "request">;
      expect((await runProcedure(closeProcedures(empty).sample, { plan: CLOSE_SAMPLE_PLAN, read: "2026-12-29" })).problems.length).toBeGreaterThan(0);

      const spans = await capture.spans();
      const points = await capture.metricPoints();
      const logs = await capture.logRecords();
      for (const [name, failed] of [["rate", [false, false]], ["sample", [true, false]]] as const) {
        expect(spans.filter((span) => span.name === `closes.${name}`).map((span) => span.status.code === 2), name).toEqual(failed);
        expect(points.some((point) => point.attributes["rpc.method"] === `closes.${name}` && point.name.endsWith("duration")), name).toBe(true);
      }
      expect(logs.filter((record) => record.body === "the measured rate of closes")).toHaveLength(2);
      const errors = logs.filter((record) => record.severityText === "ERROR").map((record) => record.body);
      expect(errors.filter((body) => body === "the limits of a trial do not agree with the share")).toHaveLength(1);
      expect(errors).toContain("the sample gives no limits");
    } finally {
      await context.shutdown();
    }
  });

  it("rate reads shorter times when the search of all times has more results than GitHub gives", async () => {
    const { client, searches } = githubWith(8, () => "bob");
    expect(await runProcedure(closeProcedures(client, () => gitWith(8)).rate, input)).toMatchObject({ closed: 8 });
    expect(searches.length).toBeGreaterThan(1);
  });

  it("rate with no client counts each target that left the list", async () => {
    const rate = await runProcedure(closeProcedures(undefined, () => gitWith(8)).rate, input);
    expect(rate).toMatchObject({ closed: 8 });
    expect(rate.classes).toBeUndefined();
  });
});
