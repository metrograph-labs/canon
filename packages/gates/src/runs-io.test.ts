// The client of the runs counts and guards its GraphQL calls with the meter of its home, `@procedures/gh/graphql-meter`.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RestExchange, RestReply } from "@procedures/gh";
import { fileCountSink, readCallCountFile } from "@procedures/gh/conditional-get/node";
import { GraphqlFloorError } from "@procedures/gh/graphql-meter";
import { afterEach, describe, expect, it } from "vitest";
import { readRuns, RUNS_REPOSITORY } from "./runs.ts";
import { meteredGithubClient } from "./runs-io.ts";

const NOW = Date.parse("2026-12-22T05:00:00Z");
const RESET = NOW / 1000 + 3600;
const TOKEN = "token-for-a-test";
const SIGNAL = new AbortController().signal;

/** This function gives the headers of the GraphQL budget of an answer. */
const budget = (remaining: number): RestReply["headers"] => ({ "x-ratelimit-resource": "graphql", "x-ratelimit-limit": "5000", "x-ratelimit-remaining": String(remaining), "x-ratelimit-reset": String(RESET) });

const CLAIMS = { data: { repository: { issues: { pageInfo: { hasNextPage: false }, nodes: [] } } } };
const PULLS = { data: { repository: { pullRequests: { pageInfo: { hasNextPage: true, endCursor: "c2" }, nodes: [] } } } };

/** This function gives a GitHub with the replies in their order. It records each exchange. */
function github(replies: readonly RestReply[]) {
  const exchanges: RestExchange[] = [];
  return {
    exchanges,
    transport: (exchange: RestExchange): Promise<RestReply> => {
      exchanges.push(exchange);
      const reply = replies[exchanges.length - 1];
      return reply === undefined ? Promise.reject(new Error("no answer")) : Promise.resolve(reply);
    },
  };
}

describe("meteredGithubClient", () => {
  let folder: string | undefined;
  afterEach(async () => {
    if (folder !== undefined) await rm(folder, { recursive: true, force: true });
    folder = undefined;
  });

  it("stops the read of the runs at the floor, and the count file has the pages that it read", async () => {
    folder = await mkdtemp(join(tmpdir(), "canon-calls-"));
    const path = join(folder, "deep", "calls.jsonl");
    const { exchanges, transport } = github([
      { status: 200, headers: {}, body: { resources: { graphql: { remaining: 1100, limit: 5000, reset: RESET } } } },
      { status: 200, headers: budget(1050), body: CLAIMS },
      { status: 200, headers: budget(990), body: PULLS },
    ]);
    const client = meteredGithubClient(TOKEN, { by: "canon-runs", now: () => NOW, transport, sink: fileCountSink(path) });
    await expect(readRuns(client, RUNS_REPOSITORY, { signal: SIGNAL, pages: 5 })).rejects.toThrow(GraphqlFloorError);
    expect(exchanges.map((exchange) => new URL(exchange.url).pathname)).toEqual(["/rate_limit", "/graphql", "/graphql"]);
    expect(client.stats()).toMatchObject({ calls: 2, holds: 1, budget: { remaining: 990 } });
    await client.flush();
    expect(await readCallCountFile(path)).toEqual([{ from: "2026-12-22T05:00:00Z", at: "2026-12-22T05:00:00Z", by: "canon-runs", calls: 2, notModified: 0 }]);
  });

  it("sends the caller name as the user agent, and no error text has the token", async () => {
    const { exchanges, transport } = github([{ status: 200, headers: {}, body: { resources: { graphql: { remaining: 400, limit: 5000, reset: RESET } } } }]);
    const client = meteredGithubClient(TOKEN, { by: "canon-site", now: () => NOW, transport });
    const error: unknown = await client.request({ method: "POST", path: "/graphql", body: { query: "{ viewer { login } }" } }, SIGNAL).catch((e: unknown) => e);
    expect(exchanges[0]?.headers["user-agent"]).toBe("canon-site");
    expect(error).toBeInstanceOf(GraphqlFloorError);
    expect((error as Error).message).toMatch(/400 of 5000 points left until 2026-12-22T06:00:00Z, under the floor of 1000/u);
    expect((error as Error).message).not.toContain(TOKEN);
  });
});
