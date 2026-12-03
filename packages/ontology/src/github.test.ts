import type { RestAnswer, RestClient, RestRequest } from "@procedures/gh";
import { describe, expect, it } from "vitest";
import { claimTimeOf, githubIssueApi, IssueApiError, issueOfItem } from "./github.ts";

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
