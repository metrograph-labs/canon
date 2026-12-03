// The probes of the export into the real store (roadmap C19). The fetcher of `sinkOf` goes to the functions of the
// routes of otel-sink: `POST /v1/traces` is `spanRows` and `insert`, and `GET /api/trace` is `trace`. Thus the store
// decodes and keeps the spans as a running sink does, with no port and no process.
import { readFileSync } from "node:fs";
import { openStore, spanRows, type Store, trace } from "@mark1russell7/otel-sink";
import { afterEach, describe, expect, it } from "vitest";
import { type ClaimFact, type ExportCount, exportRuns, pullPageOf, type Run, type RunPage, runOf, RUNS_REPOSITORY, RUNS_SERVICE, spanIdOf } from "./runs.ts";
import { sinkOf, StoreError } from "./runs-io.ts";

/** The pull request #79 of canon and its claims, as the GraphQL API of GitHub gave them on 2026-12-03. */
const FIXTURE = JSON.parse(readFileSync(new URL("../fixtures/run-79.json", import.meta.url), "utf8")) as { pull: Record<string, unknown>; claims: ClaimFact[] };

/** This function gives the run of a pull request node, as the read of the runs gives it. */
function runOfNode(node: unknown): Run {
  const pull = pullPageOf({ data: { repository: { pullRequests: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [node] } } } }).items[0];
  if (pull === undefined) throw new Error("The fixture has no pull request.");
  return runOf(RUNS_REPOSITORY, pull, FIXTURE.claims);
}

const RUN_79 = runOfNode(FIXTURE.pull);
/** The same pull request with another number and no merge: an open run, which an export does not send. */
const OPEN = runOfNode({ ...FIXTURE.pull, number: 80, mergedAt: null, closedAt: null });

/** This function gives a fetcher that sends each request of `sinkOf` to the functions of the routes of the sink. */
function sinkFetcher(store: Store): typeof fetch {
  return (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (init?.method === "POST" && url.pathname === "/v1/traces") {
      store.insert({ spans: spanRows(JSON.parse(String(init.body))) });
      return Promise.resolve(new Response("{}", { status: 200 }));
    }
    if (url.pathname === "/api/trace") return Promise.resolve(Response.json(trace(store.db, url.searchParams.get("id") ?? "")));
    return Promise.resolve(new Response("", { status: 404 }));
  };
}

async function* pagesOf(...pages: RunPage[]): AsyncGenerator<RunPage> {
  for (const page of pages) yield page;
}

function exportTo(store: Store): Promise<ExportCount> {
  return exportRuns(RUNS_REPOSITORY, { pages: pagesOf({ runs: [OPEN, RUN_79], last: true }), ...sinkOf("http://sink.test", sinkFetcher(store)) });
}

describe("sinkOf", () => {
  const TRACE = "0".repeat(32);

  /** This function gives the URLs that `sinkOf` asks for at `endpoint`: the query of a trace, then the send. */
  async function urlsOf(endpoint: string): Promise<string[]> {
    const urls: string[] = [];
    const fetcher: typeof fetch = (input) => {
      urls.push(String(input));
      return Promise.resolve(Response.json({ spans: [] }));
    };
    const sink = sinkOf(endpoint, fetcher);
    await sink.has(TRACE);
    await sink.send({ resourceSpans: [] });
    return urls;
  }

  it("puts the paths of the sink after the endpoint, with or without a last slash, and under a path", async () => {
    const local = [`http://127.0.0.1:4328/api/trace?id=${TRACE}`, "http://127.0.0.1:4328/v1/traces"];
    expect(await urlsOf("http://127.0.0.1:4328")).toEqual(local);
    expect(await urlsOf("http://127.0.0.1:4328/")).toEqual(local);
    expect(await urlsOf("http://sink.test/otel")).toEqual([`http://sink.test/otel/api/trace?id=${TRACE}`, "http://sink.test/otel/v1/traces"]);
  });

  // The probe of the class of CodeQL js/polynomial-redos. The pattern /\/+$/ takes about 27 s on this endpoint, more
  // than the time limit of a test. The URL API takes some milliseconds.
  it("reads an endpoint with a long run of slashes in linear time", async () => {
    const urls = await urlsOf(`http://sink.test/${"/".repeat(300_000)}x`);
    expect(urls[1]?.endsWith("x/v1/traces")).toBe(true);
  });

  it("refuses an endpoint that is not a URL", () => {
    expect(() => sinkOf("not a url")).toThrow(StoreError);
  });
});

describe("the export into otel-sink", () => {
  let store: Store | undefined;
  afterEach(() => {
    store?.close();
    store = undefined;
  });

  it("sends each ended run one time: a second export sends no copies", async () => {
    store = openStore(":memory:");
    expect(await exportTo(store)).toEqual({ sent: 1, present: 0, open: 1, pages: 1, complete: true });
    const rows = store.sizes().spans.rows;
    expect(rows).toBe(RUN_79.spans.length);
    expect(await exportTo(store)).toEqual({ sent: 0, present: 1, open: 1, pages: 1, complete: true });
    expect(store.sizes().spans.rows).toBe(rows);
  });

  it("gives back the whole span tree of #79: one root, and each check, the claim and the pull request under it", async () => {
    store = openStore(":memory:");
    await exportTo(store);
    const spans = trace(store.db, RUN_79.traceId).spans;
    expect(RUN_79.spans).toHaveLength(19);
    expect(spans).toHaveLength(RUN_79.spans.length);
    const [root, ...children] = RUN_79.spans;
    const stored = new Map(spans.map((span) => [span.spanId, span]));
    expect(stored.get(root?.id ?? "")).toMatchObject({ parentId: null, name: "contribution run", service: RUNS_SERVICE, status: 1 });
    for (const span of RUN_79.spans) {
      const kept = stored.get(span.id);
      expect(kept?.traceId).toBe(RUN_79.traceId);
      expect(kept?.name).toBe(span.name);
      expect(kept?.startMs).toBe(span.start);
      expect(kept?.durationMs).toBe((span.end ?? span.start) - span.start);
    }
    for (const span of children) expect(stored.get(span.id)?.parentId).toBe(root?.id);
    expect(stored.get(spanIdOf(RUN_79.traceId, "pull"))?.name).toBe("pull request");
    expect(trace(store.db, OPEN.traceId).spans).toEqual([]);
  });
});
