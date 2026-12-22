import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { RestAnswer, RestClientState, RestRequest } from "@procedures/gh";
import { readRuns, RUNS_REPOSITORY } from "./runs.ts";
import { fileCountSink } from "./runs-io.ts";
import { type CallCountRecord, GRAPHQL_FLOOR, graphqlBudgetOf, GraphqlFloorError, type GraphqlHold, type MeterableClient, meteredClient } from "./runs-meter.ts";

const GRAPHQL: RestRequest = { method: "POST", path: "/graphql", body: { query: "{ viewer { login } }" } };
const RATE_LIMIT: RestRequest = { method: "GET", path: "/rate_limit" };
const SIGNAL = new AbortController().signal;

/** The body of `GET /rate_limit` with a GraphQL budget. */
const budgetBody = (remaining: number, reset: number): unknown => ({ resources: { core: { remaining: 4000, limit: 5000, reset }, graphql: { remaining, limit: 5000, reset } } });

/** One scripted reply of the fake client: the answer, and the `x-ratelimit-remaining` that the client records after it. */
interface Reply {
  readonly answer?: RestAnswer;
  readonly remaining?: number | null;
  /** The reply throws after the exchange is sent: the client counted the send. */
  readonly fail?: boolean;
}

/** This function gives a fake REST client. Each exchange takes the next reply and counts as sent. */
function fakeClient(replies: readonly Reply[]): MeterableClient & { readonly requests: RestRequest[] } {
  const requests: RestRequest[] = [];
  let sent = 0;
  let remaining: number | null = null;
  return {
    requests,
    async request(request) {
      requests.push(request);
      const reply = replies[requests.length - 1] ?? { answer: { status: 200, body: null, cached: false } };
      sent += 1;
      if (reply.remaining !== undefined) remaining = reply.remaining;
      if (reply.fail === true) throw new Error("no answer");
      return reply.answer ?? { status: 200, body: null, cached: false };
    },
    state: (): RestClientState => ({ sent, notModified: 0, rateRefusals: 0, cacheEntries: 0, remaining, blockedForMs: 0 }),
  };
}

const ok = (body: unknown): RestAnswer => ({ status: 200, body, cached: false });
const NOW = Date.parse("2026-12-22T05:00:00Z");

describe("meteredClient", () => {
  it("counts each GraphQL call under the caller name, and writes the count record at the flush", async () => {
    const records: CallCountRecord[] = [];
    const client = fakeClient([{ answer: ok(budgetBody(4000, NOW / 1000 + 3600)) }, { remaining: 3990 }, { remaining: 3980 }]);
    const meter = meteredClient(client, { by: "canon-runs", sink: (record) => void records.push(record), now: () => NOW });
    await meter.request(GRAPHQL, SIGNAL);
    await meter.request(GRAPHQL, SIGNAL);
    expect(meter.stats()).toEqual({ calls: 2, holds: 0, remaining: 3980 });
    expect(records).toEqual([]);
    expect(await meter.flush()).toEqual({ from: "2026-12-22T05:00:00Z", at: "2026-12-22T05:00:00Z", by: "canon-runs", calls: 2, notModified: 0 });
    expect(records).toHaveLength(1);
    expect(await meter.flush()).toBeNull();
  });

  it("does not count the read of the budget, and passes other requests through with no count", async () => {
    const client = fakeClient([]);
    const meter = meteredClient(client, { by: "canon-site" });
    await meter.request(RATE_LIMIT, SIGNAL);
    await meter.request({ method: "GET", path: "/search/issues", query: { q: "x" } }, SIGNAL);
    expect(meter.stats().calls).toBe(0);
    expect(client.requests.map((request) => request.path)).toEqual(["/rate_limit", "/search/issues"]);
  });

  it("reads the budget one time, before the first GraphQL call", async () => {
    const client = fakeClient([{ answer: ok(budgetBody(4000, NOW / 1000 + 3600)) }]);
    const meter = meteredClient(client, { by: "canon-runs", now: () => NOW });
    await meter.request(GRAPHQL, SIGNAL);
    await meter.request(GRAPHQL, SIGNAL);
    expect(client.requests.map((request) => request.path)).toEqual(["/rate_limit", "/graphql", "/graphql"]);
  });

  it("holds the first call when the budget of the read is under the floor, and sends no GraphQL request", async () => {
    const holds: GraphqlHold[] = [];
    const client = fakeClient([{ answer: ok(budgetBody(400, NOW / 1000 + 1800)) }]);
    const meter = meteredClient(client, { by: "canon-runs", onHold: (hold) => void holds.push(hold), now: () => NOW });
    const error = await meter.request(GRAPHQL, SIGNAL).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GraphqlFloorError);
    expect((error as GraphqlFloorError).message).toBe("The GitHub GraphQL budget has 400 calls left until 2026-12-22T05:30:00Z, under the floor of 1000. The next read of canon-runs waits.");
    expect(holds).toEqual([{ by: "canon-runs", remaining: 400, floor: GRAPHQL_FLOOR, reset: "2026-12-22T05:30:00Z" }]);
    expect(client.requests.map((request) => request.path)).toEqual(["/rate_limit"]);
    expect(meter.stats()).toEqual({ calls: 0, holds: 1, remaining: 400 });
  });

  it("holds the next call when an answer takes the budget under the floor", async () => {
    const client = fakeClient([{ answer: ok(budgetBody(1500, NOW / 1000 + 3600)) }, { remaining: 1200 }, { remaining: 980 }]);
    const meter = meteredClient(client, { by: "canon-runs", now: () => NOW });
    await meter.request(GRAPHQL, SIGNAL);
    await meter.request(GRAPHQL, SIGNAL);
    await expect(meter.request(GRAPHQL, SIGNAL)).rejects.toThrow(GraphqlFloorError);
    expect(client.requests).toHaveLength(3);
    expect(meter.stats()).toEqual({ calls: 2, holds: 1, remaining: 980 });
  });

  it("holds when the budget is exactly under the floor by one, and passes at the floor", async () => {
    const under = meteredClient(fakeClient([{ answer: ok(budgetBody(999, NOW / 1000 + 60)) }]), { by: "a", now: () => NOW });
    await expect(under.request(GRAPHQL, SIGNAL)).rejects.toThrow(GraphqlFloorError);
    const at = meteredClient(fakeClient([{ answer: ok(budgetBody(1000, NOW / 1000 + 60)) }]), { by: "a", now: () => NOW });
    await expect(at.request(GRAPHQL, SIGNAL)).resolves.toBeDefined();
  });

  it("does not hold after the window ended, and a floor of 0 turns the guard off", async () => {
    const ended = meteredClient(fakeClient([{ answer: ok(budgetBody(5, NOW / 1000 - 1)) }]), { by: "a", now: () => NOW });
    await expect(ended.request(GRAPHQL, SIGNAL)).resolves.toBeDefined();
    const off = meteredClient(fakeClient([{ answer: ok(budgetBody(5, NOW / 1000 + 60)) }]), { by: "a", floor: 0, now: () => NOW });
    await expect(off.request(GRAPHQL, SIGNAL)).resolves.toBeDefined();
  });

  it("works with no budget read: the first answer gives the calls left", async () => {
    const client = fakeClient([{ answer: { status: 502, body: null, cached: false } }, { remaining: 300 }]);
    const meter = meteredClient(client, { by: "canon-runs" });
    await meter.request(GRAPHQL, SIGNAL);
    expect(meter.stats().remaining).toBe(300);
    await expect(meter.request(GRAPHQL, SIGNAL)).rejects.toThrow(/300 calls left, under the floor of 1000/);
  });

  it("counts a call that got no answer, because the client sent it", async () => {
    const client = fakeClient([{ answer: ok(budgetBody(4000, NOW / 1000 + 3600)) }, { fail: true }]);
    const meter = meteredClient(client, { by: "canon-runs", now: () => NOW });
    await expect(meter.request(GRAPHQL, SIGNAL)).rejects.toThrow("no answer");
    expect(meter.stats().calls).toBe(1);
  });

  it("writes a record each time the span is over, and a failed write does not stop a read", async () => {
    let time = NOW;
    const records: CallCountRecord[] = [];
    let fail = true;
    const client = fakeClient([{ answer: ok(budgetBody(4000, NOW / 1000 + 3600)) }]);
    const meter = meteredClient(client, {
      by: "canon-runs",
      countEveryMs: 60_000,
      now: () => time,
      sink: (record) => {
        if (fail) throw new Error("disk full");
        records.push(record);
      },
    });
    await meter.request(GRAPHQL, SIGNAL);
    expect(records).toEqual([]);
    time += 61_000;
    await expect(meter.request(GRAPHQL, SIGNAL)).resolves.toBeDefined();
    fail = false;
    await meter.request(GRAPHQL, SIGNAL);
    time += 61_000;
    await meter.request(GRAPHQL, SIGNAL);
    expect(records.map((record) => record.calls)).toEqual([2]);
  });

  it("refuses options that are not valid", () => {
    const client = fakeClient([]);
    expect(() => meteredClient(client, { by: " " })).toThrow(TypeError);
    expect(() => meteredClient(client, { by: "a\nb" })).toThrow(TypeError);
    expect(() => meteredClient(client, { by: "a", floor: -1 })).toThrow(RangeError);
    expect(() => meteredClient(client, { by: "a", countEveryMs: 1.5 })).toThrow(RangeError);
  });

  it("stops the read of the runs at the floor and counts the pages that it read", async () => {
    const claims = { data: { repository: { issues: { pageInfo: { hasNextPage: false }, nodes: [] } } } };
    const pulls = { data: { repository: { pullRequests: { pageInfo: { hasNextPage: true, endCursor: "c2" }, nodes: [] } } } };
    const client = fakeClient([{ answer: ok(budgetBody(1100, NOW / 1000 + 3600)) }, { answer: ok(claims), remaining: 1050 }, { answer: ok(pulls), remaining: 990 }]);
    const meter = meteredClient(client, { by: "canon-runs", now: () => NOW });
    await expect(readRuns(meter, RUNS_REPOSITORY, { signal: SIGNAL, pages: 5 })).rejects.toThrow(GraphqlFloorError);
    expect(meter.stats()).toEqual({ calls: 2, holds: 1, remaining: 990 });
  });
});

describe("graphqlBudgetOf", () => {
  it("reads the GraphQL resource of a body of rate_limit", () => {
    expect(graphqlBudgetOf(budgetBody(42, 1_800_000_000))).toEqual({ remaining: 42, reset: 1_800_000_000 });
    expect(graphqlBudgetOf({ resources: { graphql: { remaining: 7 } } })).toEqual({ remaining: 7, reset: null });
  });

  it("gives undefined for a body with no usable budget", () => {
    for (const body of [null, {}, { resources: {} }, { resources: { core: { remaining: 1 } } }, { resources: { graphql: { remaining: -1 } } }, { resources: { graphql: { remaining: "9" } } }]) {
      expect(graphqlBudgetOf(body)).toBeUndefined();
    }
  });
});

describe("fileCountSink", () => {
  let folder: string | undefined;
  afterEach(async () => {
    if (folder !== undefined) await rm(folder, { recursive: true, force: true });
    folder = undefined;
  });

  it("appends one JSON line for each record, and makes the folder of the file", async () => {
    folder = await mkdtemp(join(tmpdir(), "canon-calls-"));
    const path = join(folder, "deep", "calls.jsonl");
    const sink = fileCountSink(path);
    const one: CallCountRecord = { from: "2026-12-22T05:00:00Z", at: "2026-12-22T05:01:00Z", by: "canon-runs", calls: 3, notModified: 0 };
    await sink(one);
    await sink({ ...one, calls: 4 });
    const lines = (await readFile(path, "utf8")).trimEnd().split("\n");
    expect(lines.map((line) => (JSON.parse(line) as CallCountRecord).calls)).toEqual([3, 4]);
  });
});
