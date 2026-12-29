import type { RestClient } from "@procedures/gh";
import { describe, expect, it } from "vitest";
import { CLOSE_SAMPLE_PLAN, type CloseSamplePlan, type IssueEnd, issueSearchOf, readCloseSample, readFrame, rowOf, sampledIssueOf, sourceOf } from "./close-sample.ts";

type Client = Pick<RestClient, "request">;
type Request = Parameters<RestClient["request"]>[0];

/** The plan of the made issues: the count is on the first of November, and an issue has 30 days. */
const PLAN: CloseSamplePlan = { ...CLOSE_SAMPLE_PLAN, day: "2026-11-01", days: 30, repositories: 2, each: 3 };
const signal = new AbortController().signal;

const user = (login: string): object => ({ __typename: "User", login });
const event = (type: string, date: string, more: object = {}): object => ({ __typename: `${type}Event`, createdAt: `${date}T12:00:00Z`, ...more });
const labeled = (date: string, name = "Help Wanted"): object => event("Labeled", date, { label: { name } });
const pull = (author: object | null, mergedBy: object | null, merged = true): object => ({ __typename: "PullRequest", mergedAt: merged ? "2026-11-05T12:00:00Z" : null, author, mergedBy, repository: { owner: { login: "acme" } } });
const closed = (date: string, closer: object | null): object => event("Closed", date, { closer });
const issue = (number: number, ...nodes: readonly object[]): object => ({ number, createdAt: "2026-10-01T00:00:00Z", timelineItems: { totalCount: nodes.length, nodes } });

/** This function gives a client that answers each request with `answer`, and the requests that it got. */
function clientOf(answer: (request: Request) => { readonly status?: number; readonly body: unknown }): { readonly client: Client; readonly requests: Request[] } {
  const requests: Request[] = [];
  const client = {
    request: (request: Request) => {
      requests.push(request);
      return Promise.resolve({ status: 200, headers: {}, ...answer(request) });
    },
  } as unknown as Client;
  return { client, requests };
}

/** This function gives the answer of one page of a search of issues. */
const pageOf = (nodes: readonly object[], endCursor?: string): object => ({ data: { search: { issueCount: nodes.length, pageInfo: { hasNextPage: endCursor !== undefined, endCursor: endCursor ?? null }, nodes } } });

describe("sampledIssueOf", () => {
  const readOf = (...nodes: readonly object[]): { readonly claimable: boolean; readonly end: IssueEnd } | undefined => sampledIssueOf(issue(1, ...nodes), PLAN);

  it("takes an issue that is open on the day, with a label of the plan and with no assignee", () => {
    expect(readOf(labeled("2026-10-02"))).toMatchObject({ claimable: true, end: "open" });
    expect(readOf(labeled("2026-10-02", "bug"))).toMatchObject({ claimable: false });
    expect(readOf(labeled("2026-11-02"))).toMatchObject({ claimable: false });
    expect(readOf(labeled("2026-10-02"), event("Unlabeled", "2026-10-03", { label: { name: "help wanted" } }))).toMatchObject({ claimable: false });
    expect(readOf(labeled("2026-10-02"), event("Assigned", "2026-10-03", { assignee: user("ann") }))).toMatchObject({ claimable: false });
    expect(readOf(labeled("2026-10-02"), event("Assigned", "2026-10-03", { assignee: user("ann") }), event("Unassigned", "2026-10-04", { assignee: user("ann") }))).toMatchObject({ claimable: true });
    expect(readOf(labeled("2026-10-02"), closed("2026-10-05", null))).toMatchObject({ claimable: false });
  });

  it("does not let an event after the day change the state on the day", () => {
    expect(readOf(labeled("2026-10-02"), event("Assigned", "2026-11-02", { assignee: user("ann") }))).toMatchObject({ claimable: true, end: "open" });
    expect(sampledIssueOf({ ...issue(1, labeled("2026-10-02")), createdAt: "2026-11-02T00:00:00Z" }, PLAN)).toMatchObject({ claimable: false });
  });

  it("gives the class of the account that merged the pull request", () => {
    const endOf = (closer: object | null): IssueEnd | undefined => readOf(labeled("2026-10-02"), closed("2026-11-05", closer))?.end;
    expect(endOf(pull(user("ann"), user("bob")))).toBe("person");
    expect(endOf(pull(user("ann"), user("Acme")))).toBe("owner");
    expect(endOf(pull(user("ann"), user("Ann")))).toBe("agent");
    expect(endOf(pull(user("ann"), { __typename: "Bot", login: "merger" }))).toBe("bot");
    expect(endOf(pull(user("ann"), null))).toBe("unknown");
    expect(endOf(null)).toBe("no-pull");
    expect(endOf(pull(user("ann"), user("bob"), false))).toBe("no-pull");
    expect(endOf({ __typename: "Commit", associatedPullRequests: { nodes: [pull(user("ann"), user("bob"))] } })).toBe("person");
    expect(endOf({ __typename: "Commit", associatedPullRequests: { nodes: [] } })).toBe("no-pull");
  });

  it("does not count a close after the days, or a close that a person opened again", () => {
    const merged = pull(user("ann"), user("bob"));
    expect(readOf(labeled("2026-10-02"), closed("2026-11-30", merged))).toMatchObject({ claimable: true, end: "person" });
    expect(readOf(labeled("2026-10-02"), closed("2026-12-01", merged))).toMatchObject({ claimable: true, end: "open" });
    expect(readOf(labeled("2026-10-02"), closed("2026-11-05", merged), event("Reopened", "2026-11-06"))).toMatchObject({ claimable: true, end: "open" });
  });

  it("marks an issue with more events than one read has, and gives nothing for a node that is not an issue", () => {
    expect(sampledIssueOf({ ...issue(1), timelineItems: { totalCount: 101, nodes: [] } }, PLAN)).toEqual({ number: 1, claimable: false, end: "open", skipped: true });
    expect(sampledIssueOf({}, PLAN)).toBeUndefined();
  });
});

describe("rowOf", () => {
  it("draws at most the count of the plan, and counts each end one time", () => {
    const ends: readonly IssueEnd[] = ["person", "agent", "bot", "owner", "no-pull", "unknown", "open"];
    const issues = [...ends.map((end, index) => ({ number: index, claimable: true, end, skipped: false })), { number: 99, claimable: false, end: "person" as const, skipped: false }, { number: 100, claimable: false, end: "open" as const, skipped: true }];
    const search = sourceOf(issueSearchOf("acme/a", PLAN));
    expect(rowOf("acme/a", issues, { ...PLAN, each: 20 })).toEqual({ repository: "acme/a", claimable: 7, sampled: 7, skipped: 1, closed: { owner: 1, person: 1, bot: 1, agent: 1 }, other: { noPull: 1, unknown: 1 }, source: search });
    expect(rowOf("acme/a", issues, PLAN)).toMatchObject({ claimable: 7, sampled: 3 });
    expect(rowOf("acme/a", [...issues].reverse(), PLAN)).toEqual(rowOf("acme/a", issues, PLAN));
  });
});

describe("readFrame", () => {
  it("reads each page, and refuses a frame that a search does not show in full", async () => {
    const names = Array.from({ length: 130 }, (_, index) => ({ full_name: `acme/r${String(index).padStart(3, "0")}` }));
    const { client, requests } = clientOf(({ query }) => ({ body: { total_count: 130, items: names.slice((Number(query?.["page"]) - 1) * 100, Number(query?.["page"]) * 100) } }));
    expect(await readFrame(client, "stars:>=1", signal)).toHaveLength(130);
    expect(requests).toHaveLength(2);
    await expect(readFrame(clientOf(() => ({ body: { total_count: 1_001, items: [] } })).client, "stars:>=1", signal)).rejects.toThrow("1001 repositories");
    await expect(readFrame(clientOf(() => ({ status: 403, body: {} })).client, "stars:>=1", signal)).rejects.toThrow("status 403");
  });
});

describe("readCloseSample", () => {
  const frame = { total_count: 2, items: [{ full_name: "acme/b" }, { full_name: "acme/a" }] };
  const mark = labeled("2026-10-02");

  it("reads each page of each drawn repository, and keeps a repository with no claimable issue", async () => {
    const { client } = clientOf(({ path, body }) => {
      if (path === "/search/repositories") return { body: frame };
      const { q, after } = (body as { readonly variables: { readonly q: string; readonly after: string | null } }).variables;
      if (q.includes("repo:acme/b")) return { body: pageOf([]) };
      return { body: after === null ? pageOf([issue(1, mark)], "next") : pageOf([issue(2, mark, closed("2026-11-05", pull(user("ann"), user("bob"))))]) };
    });
    const sample = await readCloseSample(client, PLAN, { signal, read: "2026-12-29" });
    expect(sample).toMatchObject({ framed: 2, day: "2026-11-01", read: "2026-12-29" });
    expect(sample.rows.map(({ repository, claimable, closed: ends }) => [repository, claimable, ends.person])).toEqual([["acme/a", 2, 1], ["acme/b", 0, 0]]);
  });

  it("stops at an error of GitHub, because a part of the issues is not a sample", async () => {
    const failing = (answer: { readonly status?: number; readonly body: unknown }): Promise<unknown> => readCloseSample(clientOf(({ path }) => (path === "/search/repositories" ? { body: frame } : answer)).client, PLAN, { signal, read: "2026-12-29" });
    await expect(failing({ body: { ...pageOf([]), errors: [{ type: "RATE_LIMITED" }] } })).rejects.toThrow("RATE_LIMITED");
    await expect(failing({ status: 502, body: {} })).rejects.toThrow("status 502");
    await expect(failing({ body: { data: { search: { issueCount: 1_001, nodes: [] } } } })).rejects.toThrow("more results");
  });
});
