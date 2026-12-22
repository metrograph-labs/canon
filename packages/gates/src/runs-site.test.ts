// The read of the runs for a build of the site: when GitHub has fewer than 1,000 GraphQL calls left, the build keeps the
// runs of the last good read, so the site check does not fail for that reason.
import type { RestAnswer, RestClientState, RestRequest } from "@procedures/gh";
import { describe, expect, it } from "vitest";
import { type RunsRead, RUNS_REPOSITORY } from "./runs.ts";
import { type LastGoodRuns, lastGoodRunsAt, pagesUrlOf, siteRuns } from "./runs-io.ts";
import { GRAPHQL_FLOOR, type MeterableClient, meteredClient } from "./runs-meter.ts";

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

/** This function gives a fake client with `remaining` GraphQL calls left. It records each request. */
function fakeClient(remaining: number): MeterableClient & { readonly requests: RestRequest[] } {
  const requests: RestRequest[] = [];
  return {
    requests,
    async request(request): Promise<RestAnswer> {
      requests.push(request);
      if (request.path === "/rate_limit") return { status: 200, body: { resources: { graphql: { remaining, limit: 5000, reset: RESET } } }, cached: false };
      throw new Error("The fake has no other answer.");
    },
    state: (): RestClientState => ({ sent: requests.length, notModified: 0, rateRefusals: 0, cacheEntries: 0, remaining, blockedForMs: 0 }),
  };
}

describe("siteRuns under the floor", () => {
  it("gives the last good read when GitHub has fewer than 1,000 calls, and makes no GraphQL call", async () => {
    const client = fakeClient(GRAPHQL_FLOOR - 1);
    const read = await siteRuns(ENV, () => NOW, async () => GOOD, () => meteredClient(client, { by: "canon-site", now: () => NOW }));
    expect(read).toEqual(GOOD);
    expect(read.note).toBeUndefined();
    expect(client.requests.map((request) => request.path)).toEqual(["/rate_limit"]);
  });

  it("gives no runs and a note when the floor holds and there is no last good read", async () => {
    const make = () => meteredClient(fakeClient(10), { by: "canon-site", now: () => NOW });
    for (const lastGood of [undefined, (async () => undefined) satisfies LastGoodRuns]) {
      const read = await siteRuns(ENV, () => NOW, lastGood, make);
      expect(read.runs).toEqual([]);
      expect(read.readAt).toBe(NOW);
      expect(read.note).toMatch(/under the floor of 1000/u);
    }
  });

  it("does not use the last good read for a failure that is not the floor", async () => {
    let asked = 0;
    const failing: MeterableClient = {
      request: () => Promise.reject(new Error("The network failed.")),
      state: () => ({ sent: 0, notModified: 0, rateRefusals: 0, cacheEntries: 0, remaining: null, blockedForMs: 0 }),
    };
    const read = await siteRuns(ENV, () => NOW, async () => (asked += 1, GOOD), () => failing);
    expect(asked).toBe(0);
    expect(read.runs).toEqual([]);
    expect(read.note).toMatch(/^The read of the runs failed: /u);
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
