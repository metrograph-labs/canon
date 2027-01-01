// The read of the runs for a build of the site: when GitHub has fewer than 1,000 GraphQL calls left, the build keeps the
// runs of the last good read, so the site check does not fail for that reason.
import { RestRateError, type RestTransport } from "@procedures/gh";
import { GRAPHQL_FLOOR } from "@procedures/gh/graphql-meter";
import { describe, expect, it } from "vitest";
import { type RunsClient, type RunsRead, RunsReadError, RUNS_REPOSITORY } from "./runs.ts";
import { type LastGoodRuns, lastGoodRunsAt, meteredGithubClient, pagesUrlOf, SITE_READ_TRIES, SITE_READ_WAIT_MS, siteRuns } from "./runs-io.ts";

const NOW = Date.parse("2026-12-22T05:00:00Z");
const OLD = Date.parse("2026-12-20T05:00:00Z");
const RESET = NOW / 1000 + 3600;
const ENV = { GITHUB_TOKEN: "token-for-a-test" };

/** One run of a past read, with the fields that the page needs. */
const RUN: RunsRead["runs"][number] = {
  traceId: "0".repeat(32),
  number: 79,
  title: "feat: a change",
  url: "https://github.com/metrograph-labs/canon/pull/79",
  author: "someone",
  bot: false,
  headRef: "a-branch",
  baseRef: "main",
  targets: [],
  roadmap: [],
  result: "merged",
  start: OLD - 1000,
  end: OLD - 500,
  checksComplete: true,
  spans: [{ id: "1".repeat(16), kind: "run", name: "run", start: OLD - 1000, end: OLD - 500, status: "ok" }],
};

/** The read of the last good build. */
const GOOD: RunsRead = { repository: RUNS_REPOSITORY, readAt: OLD, runs: [RUN], complete: true };

/** This function gives a metered client of GitHub with `remaining` GraphQL calls left. It records the path of each exchange. */
function clientWith(remaining: number, sent: string[] = []): RunsClient {
  const transport: RestTransport = (exchange) => {
    const path = new URL(exchange.url).pathname;
    sent.push(path);
    if (path !== "/rate_limit") return Promise.reject(new Error("The fake has no other answer."));
    return Promise.resolve({ status: 200, headers: {}, body: { resources: { graphql: { remaining, limit: 5000, reset: RESET } } } });
  };
  return meteredGithubClient(ENV.GITHUB_TOKEN, { by: "canon-site", now: () => NOW, transport });
}

/** This function gives a client whose requests all fail with the error of `errorOf`. */
function clientThatFails(errorOf: () => Error): RunsClient {
  return { request: () => Promise.reject(errorOf()) };
}

describe("siteRuns under the floor", () => {
  it("gives the last good read when GitHub has fewer than 1,000 calls, and makes no GraphQL call", async () => {
    const sent: string[] = [];
    const read = await siteRuns(ENV, () => NOW, async () => GOOD, () => clientWith(GRAPHQL_FLOOR - 1, sent));
    expect(read).toEqual(GOOD);
    expect(read.note).toBeUndefined();
    expect(sent).toEqual(["/rate_limit"]);
  });

  it("gives no runs and a note when the floor holds and there is no last good read", async () => {
    const make = () => clientWith(10);
    for (const lastGood of [undefined, (async () => undefined) satisfies LastGoodRuns]) {
      const read = await siteRuns(ENV, () => NOW, lastGood, make);
      expect(read.runs).toEqual([]);
      expect(read.readAt).toBe(NOW);
      expect(read.note).toMatch(/under the floor of 1000/u);
    }
  });

  it("gives the last good read when no try got an answer of GitHub", async () => {
    let made = 0;
    let asked = 0;
    const make = () => (made += 1, clientThatFails(() => new Error("127.0.0.2 is a loopback address")));
    const read = await siteRuns(ENV, () => NOW, async () => (asked += 1, GOOD), make, async () => undefined);
    expect(made).toBe(SITE_READ_TRIES);
    expect(asked).toBe(1);
    expect(read).toEqual(GOOD);
  });

  it("does not use the last good read for a refusal of GitHub", async () => {
    for (const refusal of [new RunsReadError("GitHub refused the read."), new RestRateError("The wait is too long.", 60_000)]) {
      let asked = 0;
      const read = await siteRuns(ENV, () => NOW, async () => (asked += 1, GOOD), () => clientThatFails(() => refusal), async () => undefined);
      expect(asked).toBe(0);
      expect(read.runs).toEqual([]);
      expect(read.note).toMatch(/^The read of the runs failed: /u);
    }
  });

  it("tells the error of the try before, when the limit of the time stops a later try", async () => {
    const stop = new AbortController();
    const errors = [new Error("127.0.0.2 is a loopback address"), new Error("The signal stopped the request.")];
    let made = 0;
    const make = (): RunsClient => clientThatFails(() => errors[made++] ?? new Error("one try too many"));
    const read = await siteRuns(ENV, () => NOW, undefined, make, async () => stop.abort(), stop.signal);
    expect(read.note).toContain("127.0.0.2 is a loopback address");
    expect(made).toBe(2);
  });

  it("tries again when GitHub gave no answer, and stops after the last try", async () => {
    let made = 0;
    const waits: number[] = [];
    const read = await siteRuns(ENV, () => NOW, undefined, () => (made += 1, clientThatFails(() => new Error("127.0.0.2 is a loopback address"))), async (ms) => void waits.push(ms));
    expect(made).toBe(SITE_READ_TRIES);
    expect(waits).toEqual([SITE_READ_WAIT_MS, SITE_READ_WAIT_MS]);
    expect(read.note).toBe("The read of the runs failed: 127.0.0.2 is a loopback address");
  });

  it("gives the read of a later try", async () => {
    let made = 0;
    const make = () => (made += 1, clientThatFails(() => (made === 1 ? new Error("The network failed.") : new RunsReadError("The second try got an answer."))));
    const read = await siteRuns(ENV, () => NOW, undefined, make, async () => undefined);
    expect(made).toBe(2);
    expect(read.note).toBe("The read of the runs failed: The second try got an answer.");
  });

  it("does not try again after a refusal of GitHub", async () => {
    for (const refusal of [new RunsReadError("GitHub refused the read."), new RestRateError("The wait is too long.", 60_000)]) {
      let made = 0;
      await siteRuns(ENV, () => NOW, undefined, () => (made += 1, clientThatFails(() => refusal)), async () => undefined);
      expect(made).toBe(1);
    }
  });

  it("keeps the note of a build with no token", async () => {
    const read = await siteRuns({}, () => NOW, async () => GOOD);
    expect(read.runs).toEqual([]);
    expect(read.note).toMatch(/no token/u);
  });
});

describe("pagesUrlOf", () => {
  it("gives the address of a file of the deployed site", () => {
    expect(pagesUrlOf("Some-Owner/canon", "runs.json")).toBe("https://some-owner.github.io/canon/runs.json");
  });
});

describe("lastGoodRunsAt", () => {
  const serving = (body: unknown, status = 200): typeof fetch => () => Promise.resolve(Response.json(body, { status }));

  it("reads the runs.json of the last deploy", async () => {
    expect(await lastGoodRunsAt("https://site.test/runs.json", serving(GOOD))()).toEqual(GOOD);
  });

  it("gives nothing for a refused fetch, a failed fetch, another repository, a note, no runs or no time", async () => {
    const failing: typeof fetch = () => Promise.reject(new Error("offline"));
    const cases: (typeof fetch)[] = [
      serving(GOOD, 404),
      failing,
      serving({ ...GOOD, repository: "someone/else" }),
      serving({ ...GOOD, note: "The read of the runs failed." }),
      serving({ ...GOOD, runs: [] }),
      serving({ repository: RUNS_REPOSITORY, runs: [RUN] }),
      serving("not an object"),
    ];
    for (const fetcher of cases) expect(await lastGoodRunsAt("https://site.test/runs.json", fetcher)()).toBeUndefined();
  });
});
