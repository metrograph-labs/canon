import { startNodeContext } from "@mark1russell7/otel-ts/node/context";
import { captureTelemetry } from "@mark1russell7/rigor-testkit/otel";
import type { Clock } from "@mark1russell7/service";
import { type RestAnswer, type RestClient, RestRateError, type RestRequest } from "@procedures/gh";
import { describe, expect, it } from "vitest";
import { FILES_MOST, FILES_TRIES, FILES_WAIT_MS, readChangedFiles } from "./pr-files.ts";

const signal = new AbortController().signal;

/** A fake REST client that answers each page of the list of files with `pages[page - 1]`. */
function client(pages: readonly unknown[], status = 200): Pick<RestClient, "request"> & { readonly sent: RestRequest[] } {
  const sent: RestRequest[] = [];
  return {
    sent,
    request(request) {
      sent.push(request);
      const page = Number(request.query?.["page"] ?? "1");
      const answer: RestAnswer = { status, body: pages[page - 1] ?? [], cached: false };
      return Promise.resolve(answer);
    },
  };
}

const file = (filename: string, previous?: string): Record<string, unknown> => ({ filename, ...(previous === undefined ? {} : { previous_filename: previous }) });

describe("readChangedFiles", () => {
  it("reads each page of the files, with the old path of a renamed file", async () => {
    const first = Array.from({ length: 100 }, (_, i) => file(`docs/${String(i)}.md`));
    const api = client([first, [file("ontology/target/a.json", "ontology/count/2026-12-01.json")]]);
    const read = await readChangedFiles(api, "acme/canon", 7, 101, signal);
    expect(read.ok).toBe(true);
    expect(read.ok ? read.paths.slice(-2) : []).toEqual(["ontology/target/a.json", "ontology/count/2026-12-01.json"]);
    expect(api.sent.map((request) => request.path)).toEqual(["/repos/acme/canon/pulls/7/files", "/repos/acme/canon/pulls/7/files"]);
  });

  it("fails for a refusal, a list that is shorter than the count of the event, a file with no path and too many files", async () => {
    expect(await readChangedFiles(client([], 403), "acme/canon", 7, 1, signal)).toMatchObject({ ok: false, reason: expect.stringContaining("403") as unknown });
    expect(await readChangedFiles(client([[file("a")]]), "acme/canon", 7, 2, signal)).toMatchObject({ ok: false, reason: expect.stringContaining("1 of the 2") as unknown });
    expect(await readChangedFiles(client([[{ sha: "x" }]]), "acme/canon", 7, 1, signal)).toMatchObject({ ok: false, reason: expect.stringContaining("no path") as unknown });
    expect(await readChangedFiles(client([]), "acme/canon", 7, FILES_MOST + 1, signal)).toMatchObject({ ok: false });
  });

  /** A client that fails with `errors` in sequence, and then gives one page with one file. */
  function failing(errors: readonly Error[]): Pick<RestClient, "request"> & { readonly sent: RestRequest[] } {
    const good = client([[file("a")]]);
    return {
      sent: good.sent,
      request(request, abort) {
        const error = errors[good.sent.length];
        if (error === undefined) return good.request(request, abort);
        good.sent.push(request);
        return Promise.reject(error);
      },
    };
  }

  /** A clock that keeps each wait and ends it at once. */
  function quickClock(): Clock & { readonly waits: number[] } {
    const waits: number[] = [];
    return {
      waits,
      now: () => 0,
      after(ms, run) {
        waits.push(ms);
        queueMicrotask(run);
        return () => undefined;
      },
    };
  }

  /** The error of a runner that found a wrong address of the host. */
  const wrongAddress = new Error("the host api.github.com of the URL is not allowed: 127.0.0.2 is a loopback address");

  it("tries a page again when a try got no answer of GitHub", async () => {
    const api = failing([wrongAddress, wrongAddress]);
    const clock = quickClock();
    expect(await readChangedFiles(api, "acme/canon", 7, 1, signal, clock)).toEqual({ ok: true, paths: ["a"] });
    expect(api.sent).toHaveLength(FILES_TRIES);
    expect(clock.waits).toEqual([FILES_WAIT_MS, FILES_WAIT_MS * 2]);
  });

  it("gives a log record for each failed try, also when a later try passes", async () => {
    const capture = captureTelemetry();
    const context = startNodeContext({ serviceName: "canon-pr-files", meterProvider: () => capture.meterProvider, loggerProvider: () => capture.loggerProvider });
    try {
      expect(await readChangedFiles(failing([wrongAddress]), "acme/canon", 7, 1, signal, quickClock())).toMatchObject({ ok: true });
      const logs = await capture.logRecords();
      expect(logs.map((record) => [record.severityText, record.body, record.attributes["page"], record.attributes["attempt"]])).toEqual([["WARN", "a try of the list of the files got no answer", 1, 1]]);
      expect(logs[0]?.attributes["error"]).toContain("127.0.0.2");
    } finally {
      await context.shutdown();
    }
  });

  it("throws the error after the last try, so the gate fails closed", async () => {
    const api = failing(Array.from({ length: FILES_TRIES }, () => wrongAddress));
    await expect(readChangedFiles(api, "acme/canon", 7, 1, signal, quickClock())).rejects.toBe(wrongAddress);
    expect(api.sent).toHaveLength(FILES_TRIES);
  });

  it("does not try again for the rate limit or for a refusal of GitHub", async () => {
    const limit = new RestRateError("The wait is too long.", 60_000);
    const limited = failing([limit]);
    await expect(readChangedFiles(limited, "acme/canon", 7, 1, signal, quickClock())).rejects.toBe(limit);
    expect(limited.sent).toHaveLength(1);
    const refused = client([], 403);
    expect(await readChangedFiles(refused, "acme/canon", 7, 1, signal, quickClock())).toMatchObject({ ok: false });
    expect(refused.sent).toHaveLength(1);
  });
});
