import { describe, expect, it } from "vitest";
import type { OtlpSpan, TracesExport } from "@mark1russell7/otel-ts/otlp";
import {
  checkOf,
  claimPageOf,
  EXPORT_BATCH,
  exportRuns,
  type PullFacts,
  pullPageOf,
  readRuns,
  type Run,
  type RunPage,
  runOf,
  RunsReadError,
  spanIdOf,
  tracesOf,
  traceIdOf,
} from "./runs.ts";

const REPO = "metrograph-labs/canon";
const TARGET = "target.find-copy.mark1russell7.algebra.random";
const at = (text: string): number => Date.parse(text);

/** One check run node, as the GraphQL API gives it. */
function checkNode(name: string, start: string, end: string, conclusion = "SUCCESS"): unknown {
  return { __typename: "CheckRun", name, startedAt: start, completedAt: end, conclusion, detailsUrl: `https://github.com/${REPO}/runs/${name}`, checkSuite: { workflowRun: { workflow: { name: "CI" } } } };
}

/** One pull request node, as the GraphQL API gives it. */
function pullNode(number: number, more: Record<string, unknown> = {}, checks: unknown[] = [], moreChecks = false): unknown {
  return {
    number,
    title: `Close the target ${String(number)}`,
    url: `https://github.com/${REPO}/pull/${String(number)}`,
    body: `Target: ${TARGET}\n\nThe change.`,
    createdAt: "2026-12-01T10:00:00Z",
    mergedAt: null,
    closedAt: null,
    headRefName: `close-${String(number)}`,
    baseRefName: "main",
    author: { login: "agent-a", __typename: "User" },
    commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { pageInfo: { hasNextPage: moreChecks }, nodes: checks } } } }] },
    ...more,
  };
}

function answerOf(nodes: unknown[], next?: string): unknown {
  return { data: { repository: { pullRequests: { pageInfo: { hasNextPage: next !== undefined, endCursor: next ?? null }, nodes } } } };
}

const MERGED = pullNode(7, { mergedAt: "2026-12-01T12:00:00Z", closedAt: "2026-12-01T12:00:00Z" }, [
  checkNode("test", "2026-12-01T10:05:00Z", "2026-12-01T10:20:00Z"),
  checkNode("lint", "2026-12-01T10:05:00Z", "2026-12-01T10:08:00Z", "FAILURE"),
  { __typename: "StatusContext", context: "old status", state: "SUCCESS" },
  { __typename: "CheckRun", name: "running", startedAt: "2026-12-01T10:05:00Z", completedAt: null, conclusion: null },
]);

const CLAIM = { target: TARGET, login: "agent-a", at: at("2026-12-01T08:00:00Z") };

function pullFacts(node: unknown): PullFacts {
  const facts = pullPageOf(answerOf([node])).items[0];
  if (facts === undefined) throw new Error("The fixture has no pull request.");
  return facts;
}

describe("the read of the pull requests", () => {
  it("keeps each ended check run, and drops the status contexts and the checks that did not end", () => {
    const facts = pullFacts(MERGED);
    expect(facts.checks.map((check) => [check.name, check.conclusion, check.workflow])).toEqual([
      ["test", "success", "CI"],
      ["lint", "failure", "CI"],
    ]);
    expect(facts.mergedAt).toBe(at("2026-12-01T12:00:00Z"));
    expect(facts.checksComplete).toBe(true);
    expect(checkOf({ __typename: "StatusContext" })).toBeUndefined();
  });

  it("tells when the last commit has more checks than the read, and gives the cursor of the next page", () => {
    const page = pullPageOf(answerOf([pullNode(8, {}, [], true)], "cursor-2"));
    expect(page.items[0]?.checksComplete).toBe(false);
    expect(page.next).toBe("cursor-2");
  });

  it("gives the account ghost to a pull request of a deleted account, and marks a bot", () => {
    expect(pullFacts(pullNode(9, { author: null })).author).toBe("ghost");
    expect(pullFacts(pullNode(10, { author: { login: "canon-version[bot]", __typename: "Bot" } })).bot).toBe(true);
  });

  it("throws a RunsReadError for an answer with errors or with no repository", () => {
    expect(() => pullPageOf({ errors: [{ message: "Bad credentials" }] })).toThrow(RunsReadError);
    expect(() => pullPageOf({ data: { repository: null } })).toThrow(/no repository/);
  });
});

describe("the read of the claims", () => {
  it("gives one claim for each assignment of an issue with the hidden line of a target", () => {
    const body = {
      data: {
        repository: {
          issues: {
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [
              { body: `The target.\n<!-- canon-target: ${TARGET} -->`, timelineItems: { nodes: [{ createdAt: "2026-12-01T08:00:00Z", assignee: { login: "agent-a" } }, {}] } },
              { body: "An issue with no hidden line", timelineItems: { nodes: [{ createdAt: "2026-12-01T08:00:00Z", assignee: { login: "agent-b" } }] } },
            ],
          },
        },
      },
    };
    expect(claimPageOf(body)).toEqual({ items: [CLAIM], next: undefined });
  });
});

describe("the run of a pull request", () => {
  const run = runOf(REPO, pullFacts(MERGED), [CLAIM, { ...CLAIM, at: at("2026-12-01T11:00:00Z") }, { ...CLAIM, login: "agent-b", at: at("2026-12-01T09:00:00Z") }]);

  it("starts at the claim of the author before the open, and ends at the merge", () => {
    expect(run.result).toBe("merged");
    expect(run.start).toBe(CLAIM.at);
    expect(run.end).toBe(at("2026-12-01T12:00:00Z"));
    expect(run.targets).toEqual([TARGET]);
    expect(run.spans.map((span) => [span.kind, span.name, span.status])).toEqual([
      ["run", "contribution run", "ok"],
      ["claim", "claim", "ok"],
      ["pull", "pull request", "ok"],
      ["check", "lint", "error"],
      ["check", "test", "ok"],
    ]);
  });

  it("gives the same ids for the same facts, and other ids for another pull request", () => {
    const again = runOf(REPO, pullFacts(MERGED), [CLAIM]);
    expect(again.traceId).toBe(run.traceId);
    expect(again.spans.map((span) => span.id)).toEqual(run.spans.map((span) => span.id));
    expect(traceIdOf(REPO, 8)).not.toBe(run.traceId);
    expect(run.traceId).toMatch(/^[0-9a-f]{32}$/);
    expect(spanIdOf(run.traceId, "run")).toMatch(/^[0-9a-f]{16}$/);
  });

  it("gives each span a unique id, and puts each child in the time of the whole run", () => {
    const cases = [run, runOf(REPO, pullFacts(pullNode(11, { closedAt: "2026-12-02T00:00:00Z" }, [checkNode("late", "2026-12-02T00:30:00Z", "2026-12-02T01:00:00Z")])), [])];
    for (const each of cases) {
      const [root, ...children] = each.spans;
      expect(new Set(each.spans.map((span) => span.id)).size).toBe(each.spans.length);
      for (const child of children) {
        expect(child.parent).toBe(root?.id);
        expect(child.start).toBeGreaterThanOrEqual(each.start);
        expect(child.end ?? 0).toBeLessThanOrEqual(each.end ?? 0);
      }
    }
    expect(cases[1]?.result).toBe("closed");
    expect(cases[1]?.end).toBe(at("2026-12-02T01:00:00Z"));
  });

  it("gives an open run with no end and no claim from another account", () => {
    const open = runOf(REPO, pullFacts(pullNode(12)), [{ ...CLAIM, login: "agent-b" }]);
    expect(open.result).toBe("open");
    expect(open.end).toBeUndefined();
    expect(open.spans.map((span) => span.kind)).toEqual(["run", "pull"]);
  });
});

describe("the OTLP body of the runs", () => {
  const merged = runOf(REPO, pullFacts(MERGED), [CLAIM]);
  const open = runOf(REPO, pullFacts(pullNode(12)), []);
  const spans: readonly OtlpSpan[] = tracesOf([merged, open], REPO).resourceSpans?.[0]?.scopeSpans?.[0]?.spans ?? [];

  it("has the spans of the ended runs only, with ids in hex and times in nanoseconds", () => {
    expect(spans).toHaveLength(merged.spans.length);
    expect(new Set(spans.map((span) => span.traceId))).toEqual(new Set([merged.traceId]));
    expect(spans[0]?.startTimeUnixNano).toBe(`${String(CLAIM.at)}000000`);
    expect(spans[0]?.parentSpanId).toBeUndefined();
    expect(spans.slice(1).every((span) => span.parentSpanId === spans[0]?.spanId)).toBe(true);
  });

  it("gives the status codes of OTLP and the names of the semantic conventions", () => {
    const lint = spans.find((span) => span.name === "lint");
    expect(lint?.status?.code).toBe(2);
    expect(lint?.attributes?.find((a) => a.key === "cicd.pipeline.task.run.result")?.value?.stringValue).toBe("failure");
    expect(spans[0]?.attributes?.find((a) => a.key === "vcs.change.id")?.value?.stringValue).toBe("7");
    const closed = tracesOf([runOf(REPO, pullFacts(pullNode(13, { closedAt: "2026-12-02T00:00:00Z" })), [])], REPO).resourceSpans?.[0]?.scopeSpans?.[0]?.spans?.[0];
    expect(closed?.status).toEqual({ code: 2, message: "The pull request closed with no merge." });
  });
});

/** A client that gives the answers of a list in order, and records each request. */
function clientOf(answers: unknown[]): { request: (request: { body?: unknown }) => Promise<{ status: number; body: unknown; cached: boolean }>; sent: unknown[] } {
  const sent: unknown[] = [];
  return {
    sent,
    request(request) {
      sent.push(request.body);
      return Promise.resolve({ status: 200, body: answers.shift(), cached: false });
    },
  };
}

const NO_CLAIMS = { data: { repository: { issues: { pageInfo: { hasNextPage: false }, nodes: [] } } } };

describe("the read of the runs", () => {
  it("reads the claims, then the pages of pull requests, and stops at the limit of pages", async () => {
    const client = clientOf([NO_CLAIMS, answerOf([MERGED], "c2"), answerOf([pullNode(6)], "c3")]);
    const read = await readRuns(client as never, REPO, { signal: AbortSignal.timeout(5000), pages: 2, now: () => 99 });
    expect(read.runs.map((run) => run.number)).toEqual([7, 6]);
    expect(read.complete).toBe(false);
    expect(read.readAt).toBe(99);
    expect(client.sent).toHaveLength(3);
  });

  it("is complete when GitHub has no older pull request", async () => {
    const read = await readRuns(clientOf([NO_CLAIMS, answerOf([MERGED])]) as never, REPO, { signal: AbortSignal.timeout(5000) });
    expect(read.complete).toBe(true);
  });
});

describe("the export of the runs", () => {
  const ended = (number: number): Run => runOf(REPO, pullFacts(pullNode(number, { mergedAt: "2026-12-01T12:00:00Z" })), []);

  async function* pagesOf(pages: RunPage[]): AsyncGenerator<RunPage> {
    for (const page of pages) yield page;
  }

  it("sends each ended run that the store does not have, in bodies of EXPORT_BATCH runs", async () => {
    const runs = Array.from({ length: EXPORT_BATCH + 2 }, (_, index) => ended(index + 1));
    const stored = new Set([runs[0]?.traceId]);
    const bodies: TracesExport[] = [];
    const count = await exportRuns(REPO, {
      pages: pagesOf([{ runs: [runOf(REPO, pullFacts(pullNode(100)), []), ...runs], last: true }]),
      has: (traceId) => Promise.resolve(stored.has(traceId)),
      send: (body) => {
        bodies.push(body);
        return Promise.resolve();
      },
    });
    expect(count).toEqual({ sent: EXPORT_BATCH + 1, present: 1, open: 1, pages: 1, complete: true });
    const traces = bodies.map((body) => new Set(body.resourceSpans?.[0]?.scopeSpans?.[0]?.spans?.map((span) => span.traceId)).size);
    expect(traces).toEqual([EXPORT_BATCH, 1]);
  });

  it("stops at the limit of pages and tells that it is not complete", async () => {
    const count = await exportRuns(REPO, { pages: pagesOf([{ runs: [ended(1)], last: false }, { runs: [ended(2)], last: false }]), has: () => Promise.resolve(true), send: () => Promise.resolve() }, 1);
    expect(count).toEqual({ sent: 0, present: 1, open: 0, pages: 1, complete: false });
  });
});
