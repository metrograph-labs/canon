import type { RestAnswer, RestClient, RestRequest } from "@procedures/gh";
import { describe, expect, it } from "vitest";
import { claimTimeOf, closesOfItem, githubCloseSearch, githubIssueApi, githubPullSearch, IssueApiError, issueOfItem, mergedPullOf, withMergers } from "./github.ts";

/** A fake REST client: it answers by `METHOD path`, and records each request. */
function fakeClient(routes: Readonly<Record<string, (request: RestRequest) => RestAnswer>>): Pick<RestClient, "request"> & { readonly sent: RestRequest[] } {
  const sent: RestRequest[] = [];
  return {
    sent,
    request(request) {
      sent.push(request);
      const route = routes[`${request.method} ${request.path}`];
      return Promise.resolve(route === undefined ? { status: 404, body: null, cached: false } : route(request));
    },
  };
}

const ok = (body: unknown): RestAnswer => ({ status: 200, body, cached: false });

function item(number: number, fields: Record<string, unknown> = {}): Record<string, unknown> {
  return { number, title: `Issue ${String(number)}`, body: `<!-- canon-target: t.${String(number)} -->`, state: "open", labels: [{ name: "target" }], assignees: [], ...fields };
}

const signal = new AbortController().signal;

describe("issueOfItem", () => {
  it("reads an issue, and gives undefined for a pull request or a bad item", () => {
    expect(issueOfItem(item(1, { body: null, assignees: [{ login: "ann" }] }))).toEqual({ number: 1, title: "Issue 1", body: "", state: "open", labels: ["target"], assignees: ["ann"] });
    expect(issueOfItem(item(2, { pull_request: { url: "x" } }))).toBeUndefined();
    expect(issueOfItem(item(3, { state: "merged" }))).toBeUndefined();
    expect(issueOfItem("text")).toBeUndefined();
  });
});

describe("claimTimeOf", () => {
  it("gives the last assignment of an assignee", () => {
    const events = [
      { event: "assigned", created_at: "2026-12-01T00:00:00Z", assignee: { login: "ann" } },
      { event: "assigned", created_at: "2026-12-02T00:00:00Z", assignee: { login: "ann" } },
      { event: "assigned", created_at: "2026-12-03T00:00:00Z", assignee: { login: "bob" } },
      { event: "labeled", created_at: "2026-12-04T00:00:00Z" },
    ];
    expect(claimTimeOf(events, ["ann"])).toBe(Date.parse("2026-12-02T00:00:00Z"));
    expect(claimTimeOf(events, ["cy"])).toBeUndefined();
    expect(claimTimeOf(null, ["ann"])).toBeUndefined();
  });
});

describe("githubIssueApi", () => {
  it("reads each page of the issues, and the claim of each open issue with an assignee", async () => {
    const first = Array.from({ length: 100 }, (_, index) => item(index + 1));
    const client = fakeClient({
      "GET /repos/acme/canon/issues": (request) => ok(request.query?.["page"] === "1" ? first : [item(101, { assignees: [{ login: "ann" }] }), item(102, { pull_request: {} })]),
      "GET /repos/acme/canon/issues/101/events": () => ok([{ event: "assigned", created_at: "2026-12-03T10:00:00Z", assignee: { login: "ann" } }]),
    });
    const issues = await githubIssueApi(client, "acme/canon", signal).issues();
    expect(issues).toHaveLength(101);
    expect(issues[100]).toMatchObject({ number: 101, assignees: ["ann"], claimedAt: Date.parse("2026-12-03T10:00:00Z") });
    expect(client.sent.map((request) => `${request.path} ${request.query?.["page"] ?? ""}`)).toEqual(["/repos/acme/canon/issues 1", "/repos/acme/canon/issues 2", "/repos/acme/canon/issues/101/events "]);
    expect(client.sent[0]?.query).toMatchObject({ labels: "target", state: "all" });
  });

  it("finds an open pull request only when its body names the target", async () => {
    const client = fakeClient({ "GET /search/issues": () => ok({ items: [{ body: "About target.find-copy.a.bc" }, { body: null }] }) });
    const api = githubIssueApi(client, "acme/canon", signal);
    expect(await api.hasOpenPull("target.find-copy.a.b")).toBe(true);
    expect(await api.hasOpenPull("target.find-copy.a.x")).toBe(false);
    expect(client.sent[0]?.query?.["q"]).toBe(`"target.find-copy.a.b" type:pr state:open`);
  });

  it("makes only the labels that do not exist", async () => {
    const client = fakeClient({ "GET /repos/acme/canon/labels": () => ok([{ name: "target" }]), "POST /repos/acme/canon/labels": () => ok({}) });
    await githubIssueApi(client, "acme/canon", signal).ensureLabels(["gap:find-copy", "target"]);
    expect(client.sent.filter((request) => request.method === "POST").map((request) => request.body)).toEqual([{ name: "gap:find-copy", color: "c5def5" }]);
  });

  it("opens, changes and comments, with the names of the REST API", async () => {
    const client = fakeClient({
      "POST /repos/acme/canon/issues": () => ok(item(7)),
      "PATCH /repos/acme/canon/issues/7": () => ok(item(7, { state: "closed" })),
      "POST /repos/acme/canon/issues/7/comments": () => ok({}),
    });
    const api = githubIssueApi(client, "acme/canon", signal);
    expect(await api.create({ title: "T", body: "B", labels: ["target"] })).toBe(7);
    expect((await api.update(7, { state: "closed", stateReason: "completed", assignees: [] })).state).toBe("closed");
    await api.comment(7, "Hello.");
    expect(client.sent.map((request) => request.body)).toEqual([{ title: "T", body: "B", labels: ["target"] }, { state: "closed", state_reason: "completed", assignees: [] }, { body: "Hello." }]);
  });

  it("throws an IssueApiError with the status, and no body, for a refusal", async () => {
    const client = fakeClient({ "POST /repos/acme/canon/issues/7/comments": () => ({ status: 403, body: { message: "secret" }, cached: false }) });
    const refusal = githubIssueApi(client, "acme/canon", signal).comment(7, "Hello.");
    await expect(refusal).rejects.toBeInstanceOf(IssueApiError);
    await expect(refusal).rejects.toMatchObject({ status: 403, message: expect.not.stringContaining("secret") });
    await expect(githubIssueApi(fakeClient({ "POST /repos/acme/canon/issues": () => ok({}) }), "acme/canon", signal).create({ title: "T", body: "B", labels: [] })).rejects.toThrow(/no issue/);
  });
});

describe("closesOfItem", () => {
  const pull = (fields: Record<string, unknown> = {}): Record<string, unknown> => ({
    repository_url: "https://api.github.com/repos/acme/rigor",
    user: { login: "octocat" },
    pull_request: { merged_at: "2026-12-03T10:00:00Z" },
    html_url: "https://github.com/acme/rigor/pull/4",
    body: "Target: `target.kind.someone.entries.acme.rigor.median`\nTarget: target.find-copy.a\nTarget: target.kind.someone.sizes.b",
    ...fields,
  });

  it("gives a close for each target line of the kind, with the repository, the author and the time of the merge", () => {
    expect(closesOfItem(pull(), "target.kind.someone.entries.")).toEqual([
      { target: "target.kind.someone.entries.acme.rigor.median", repository: "acme/rigor", author: "octocat", mergedAt: "2026-12-03T10:00:00Z", url: "https://github.com/acme/rigor/pull/4" },
    ]);
  });

  it("gives no close for a pull request that is not merged, or with a missing field", () => {
    const prefix = "target.kind.someone.entries.";
    expect(closesOfItem(pull({ pull_request: { merged_at: null } }), prefix)).toEqual([]);
    expect(closesOfItem(pull({ user: null }), prefix)).toEqual([]);
    expect(closesOfItem(pull({ repository_url: "https://api.github.com/repos/acme" }), prefix)).toEqual([]);
  });
});

describe("githubCloseSearch", () => {
  const search = (body: unknown): Pick<RestClient, "request"> & { readonly sent: RestRequest[] } => fakeClient({ "GET /search/issues": () => ok(body) });
  const hit = { repository_url: "https://api.github.com/repos/acme/rigor", user: { login: "octocat" }, pull_request: { merged_at: "2026-12-03T10:00:00Z" }, html_url: "https://github.com/acme/rigor/pull/4", body: "Target: target.kind.someone.entries.x" };

  it("searches the merged pull requests that name the prefix, and gives their closes", async () => {
    const client = search({ total_count: 1, incomplete_results: false, items: [hit] });
    expect(await githubCloseSearch(client, signal)("target.kind.someone.entries.")).toHaveLength(1);
    expect(client.sent[0]?.query?.["q"]).toBe('"target.kind.someone.entries" in:body is:pr is:merged');
  });

  it("reads the merger of each close of the given targets, one time for each pull request", async () => {
    const two = { ...hit, body: "Target: target.kind.someone.entries.x\nTarget: target.kind.someone.entries.y\nTarget: target.kind.someone.entries.z" };
    const client = fakeClient({ "GET /search/issues": () => ok({ total_count: 1, incomplete_results: false, items: [two] }), "GET /repos/acme/rigor/pulls/4": () => ok({ number: 4, merged_by: { login: "keeper" } }) });
    const closes = await githubCloseSearch(client, signal)("target.kind.someone.entries.", new Set(["target.kind.someone.entries.x", "target.kind.someone.entries.y"]));
    expect(closes.map((close) => [close.target.slice(-1), close.mergedBy])).toEqual([["x", "keeper"], ["y", "keeper"]]);
    expect(client.sent.map((request) => request.path)).toEqual(["/search/issues", "/repos/acme/rigor/pulls/4"]);
  });

  it("throws when GitHub refuses the read of a merger, and keeps a close with no account that merged it", async () => {
    const only = new Set(["target.kind.someone.entries.x"]);
    await expect(githubCloseSearch(search({ total_count: 1, items: [hit] }), signal)("target.kind.someone.entries.", only)).rejects.toThrow(/pull\/4 with the status 404/);
    const [close] = await githubCloseSearch(search({ total_count: 1, items: [hit] }), signal)("target.kind.someone.entries.");
    if (close === undefined) throw new Error("no close");
    // A measure reads on without the merger. Each other refusal still throws.
    expect(await withMergers(search({}), signal, [close], "no merger")).toEqual([close]);
    await expect(withMergers(fakeClient({ "GET /repos/acme/rigor/pulls/4": () => ({ status: 403, body: {}, cached: false }) }), signal, [close], "no merger")).rejects.toThrow(/status 403/);
    const client = fakeClient({ "GET /search/issues": () => ok({ total_count: 1, items: [hit] }), "GET /repos/acme/rigor/pulls/4": () => ok({ merged_by: null }) });
    expect((await githubCloseSearch(client, signal)("target.kind.someone.entries.", only))[0]).not.toHaveProperty("mergedBy");
  });

  it("throws for a refusal, a search that is not complete and more results than the search gives", async () => {
    await expect(githubCloseSearch(fakeClient({}), signal)("target.kind.a.b.")).rejects.toBeInstanceOf(IssueApiError);
    await expect(githubCloseSearch(search({ total_count: 1, incomplete_results: true, items: [hit] }), signal)("target.kind.a.b.")).rejects.toThrow(/not complete/);
    await expect(githubCloseSearch(search({ total_count: 1001, incomplete_results: false, items: [hit] }), signal)("target.kind.a.b.")).rejects.toThrow(/1001 results/);
  });
});

describe("githubPullSearch", () => {
  const hit = { repository_url: "https://api.github.com/repos/acme/rigor", user: { login: "octocat", type: "User" }, author_association: "NONE", pull_request: { merged_at: "2026-12-03T10:00:00Z" }, html_url: "https://github.com/acme/rigor/pull/4", body: "Target: target.find-copy.x" };

  it("reads the merged pull requests of the accounts, and leaves out an item that is not merged", async () => {
    const client = fakeClient({ "GET /search/issues": () => ok({ total_count: 2, items: [hit, { ...hit, pull_request: { merged_at: null } }] }) });
    expect(await githubPullSearch(client, signal, ["acme", "other"])("2026-12-01T09:00:00Z", "2026-12-22T07:00:00Z")).toEqual([
      { repository: "acme/rigor", author: "octocat", bot: false, association: "NONE", mergedAt: "2026-12-03T10:00:00Z", url: "https://github.com/acme/rigor/pull/4", body: "Target: target.find-copy.x" },
    ]);
    expect(client.sent[0]?.query?.["q"]).toBe('"Target: target." in:body is:pr is:merged is:public merged:2026-12-01..2026-12-22 user:acme user:other');
  });

  it("splits a time with more results than the search gives, and throws for one such day", async () => {
    const answer = (request: RestRequest): RestAnswer => {
      const [, from = "", to = ""] = /merged:(\S+)\.\.(\S+)/u.exec(String(request.query?.["q"])) ?? [];
      return ok(from === to ? { total_count: 1, items: [{ ...hit, html_url: `https://github.com/acme/rigor/pull/${from.slice(-1)}` }] } : { total_count: 1001, items: [] });
    };
    const pulls = await githubPullSearch(fakeClient({ "GET /search/issues": answer }), signal, [])("2026-12-01", "2026-12-04");
    expect(pulls.map((pull) => pull.url.slice(-1))).toEqual(["1", "2", "3", "4"]);
    const full = fakeClient({ "GET /search/issues": () => ok({ total_count: 1001, items: [] }) });
    await expect(githubPullSearch(full, signal, [])("2026-12-01", "2026-12-02")).rejects.toThrow(/2026-12-01 gives 1001 results/);
  });

  it("marks a bot, and reads no pull request from an item with no author", () => {
    expect(mergedPullOf({ ...hit, user: { login: "helper", type: "Bot" } })?.bot).toBe(true);
    expect(mergedPullOf({ ...hit, user: null })).toBeUndefined();
  });
});
