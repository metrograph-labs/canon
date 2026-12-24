// The tests of the six tools, through a client of the MCP SDK on an in-memory transport, over the clone of this
// repository.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  type BoardIssue,
  findRoot,
  GRAMMAR_FILE,
  type IssueApi,
  issueText,
  pathOfId,
  RECORD_SCHEMA_FILE,
  readOntology,
  targetId,
  targetsOf,
} from "@mark1russell7/canon-ontology";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import { HELP, optionsOf, UsageError } from "./options.ts";
import { createMcpServer } from "./server.ts";
import type { CanonToolOptions } from "./tools.ts";
import { sectionsOf } from "./tools.ts";
import { VERSION } from "./version.ts";

const root = findRoot(import.meta.dirname) ?? ".";
const targets = targetsOf(readOntology(root));
const claimable = targets.find((target) => target.attrs.claimable);

/** A fake API of the issues: it records each comment. */
function fakeIssues(issues: readonly BoardIssue[]): { readonly api: IssueApi; readonly comments: { number: number; text: string }[] } {
  const comments: { number: number; text: string }[] = [];
  const api: IssueApi = {
    issues: () => Promise.resolve(issues),
    hasOpenPull: () => Promise.resolve(false),
    ensureLabels: () => Promise.resolve(),
    create: () => Promise.reject(new Error("the tools make no issue")),
    update: () => Promise.reject(new Error("the tools change no issue")),
    comment: (number, text) => {
      comments.push({ number, text });
      return Promise.resolve();
    },
  };
  return { api, comments };
}

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

/** This function connects a client to a new server with the options. */
async function connect(options: Partial<CanonToolOptions> = {}): Promise<Client> {
  const server = createMcpServer({ root, ...options });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: "test", version: "0" });
  await client.connect(clientSide);
  closers.push(() => client.close(), () => server.close());
  return client;
}

/** This function starts a tool and gives its structured answer. A tool error fails the test. */
async function call(client: Client, name: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  const result = await client.callTool({ name, arguments: args });
  expect(result.isError, JSON.stringify(result.content)).not.toBe(true);
  return result.structuredContent as Record<string, unknown>;
}

describe("the MCP server of canon", () => {
  it("gives the six tools, and the version of package.json", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual(["check", "claim", "get_problem", "get_target", "list_targets", "rules"]);
    const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
    expect(VERSION).toBe(manifest.version);
    expect(client.getServerVersion()).toMatchObject({ name: "canon", version: VERSION });
    expect(tools.find((tool) => tool.name === "claim")?.annotations).toMatchObject({ readOnlyHint: false });
    expect(tools.find((tool) => tool.name === "list_targets")?.annotations).toMatchObject({ readOnlyHint: true });
  });

  it("lists the targets of the target query, with the filters", async () => {
    const client = await connect();
    const all = await call(client, "list_targets", { limit: 100 });
    expect(all["total"]).toBe(targets.length);
    const open = (await call(client, "list_targets", { claimable: true, limit: 100 })) as { total: number; targets: { claimable: boolean; size: string }[] };
    expect(open.total).toBe(targets.filter((target) => target.attrs.claimable).length);
    expect(open.targets.every((target) => target.claimable)).toBe(true);
    const small = (await call(client, "list_targets", { max_size: "S", limit: 100 })) as { targets: { size: string }[] };
    expect(small.targets.every((target) => target.size === "XS" || target.size === "S")).toBe(true);
    const few = (await call(client, "list_targets", { limit: 2 })) as { targets: unknown[] };
    expect(few.targets).toHaveLength(Math.min(2, targets.length));
  });

  it("gives one target with its acceptance and the line of the pull request", async () => {
    expect(claimable, "the clone has a claimable target").toBeDefined();
    const client = await connect();
    const { target } = (await call(client, "get_target", { id: claimable?.id })) as { target: Record<string, unknown> };
    expect(target).toMatchObject({ id: claimable?.id, claimable: true, pull_request_line: `Target: ${claimable?.id ?? ""}`, partial: [] });
    expect(String(target["record"])).toMatch(/^ontology\/target\/.+\.json$/);
    const missing = await client.callTool({ name: "get_target", arguments: { id: "target.none" } });
    expect(missing.isError).toBe(true);
  });

  it("gives the proposer of the target of a proposal", async () => {
    const fixture = mkdtempSync(join(tmpdir(), "canon-proposal-"));
    closers.push(() => Promise.resolve(rmSync(fixture, { recursive: true, force: true })));
    for (const file of [GRAMMAR_FILE, RECORD_SCHEMA_FILE]) {
      mkdirSync(dirname(join(fixture, file)), { recursive: true });
      copyFileSync(join(root, file), join(fixture, file));
    }
    const id = "proposal.octocat.weighted-quantile";
    const record = {
      id,
      kind: "proposal",
      attrs: {
        title: "A weighted quantile",
        home: "metrograph-labs/canon",
        size: "S",
        acceptance: { text: "The ontology has a weighted quantile.", checks: ["A test compares it with repeated values."] },
        why: "Two repositories calculate a weighted median.",
        proposer: "Octocat",
      },
    };
    mkdirSync(dirname(join(fixture, pathOfId(id))), { recursive: true });
    writeFileSync(join(fixture, pathOfId(id)), JSON.stringify(record));
    const client = await connect({ root: fixture });
    const { target } = (await call(client, "get_target", { id: targetId("proposed", id) })) as { target: Record<string, unknown> };
    expect(target).toMatchObject({ gap: "proposed", claimable: true, proposer: "Octocat", after: [] });
  });

  // An agent of a proof board knows only the Lean name of its statement (roadmap C12)
  it("gives a problem by the Lean name of a proof board, with the results about it and its target", async () => {
    const client = await connect();
    const { problem, results, target, note } = (await call(client, "get_problem", { id: "Erdos242.erdos_242" })) as {
      problem: Record<string, unknown>;
      results: { id: string; full: boolean; about: string[]; commit: string }[];
      target?: { id: string };
      note: string;
    };
    const id = "problem.formal-conjectures.erdos-problems-242.erdos-242";
    expect(problem).toMatchObject({ id, formal: "Erdos242.erdos_242", status: "open", scope: "n ≥ 3", page: `https://metrograph-labs.github.io/canon/about/#${id}` });
    expect(results.map((result) => result.id)).toContain("result.mark1russell7.algebra.erdos-straus-ledger-840-10000000");
    expect(results.every((result) => !result.full && result.commit.length === 40 && result.about.length > 0)).toBe(true);
    expect(target?.id).toBe("target.compute-problem.formal-conjectures.erdos-problems-242.erdos-242");
    expect(note).toMatch(/not a proof/);
    const quoted = (await call(client, "get_problem", { id: "Kourovka.20.51.kourovka_20_51" })) as { problem: { formal: string } };
    expect(quoted.problem.formal).toBe("Kourovka.«20.51».kourovka_20_51");
    const short = await client.callTool({ name: "get_problem", arguments: { id: "erdos_242" } });
    expect(short.isError).toBe(true);
    expect(JSON.stringify(short.content)).toContain("full name with its namespaces");
  });

  it("writes /claim on the open issue of the target, and /unclaim with release", async () => {
    const target = claimable;
    if (target === undefined) throw new Error("the clone has no claimable target");
    const issue: BoardIssue = { number: 7, state: "open", assignees: [], ...issueText(target) };
    const { api, comments } = fakeIssues([issue]);
    const client = await connect({ issues: () => api });
    const claimed = await call(client, "claim", { id: target.id });
    expect(claimed).toMatchObject({ issue: 7, comment: "/claim", url: "https://github.com/metrograph-labs/canon/issues/7" });
    await call(client, "claim", { id: target.id, release: true });
    expect(comments).toEqual([
      { number: 7, text: "/claim" },
      { number: 7, text: "/unclaim" },
    ]);
  });

  it("tells that a target with no open issue needs no claim, and writes no comment", async () => {
    const target = claimable;
    if (target === undefined) throw new Error("the clone has no claimable target");
    const closed: BoardIssue = { number: 3, state: "closed", assignees: [], ...issueText(target) };
    const { api, comments } = fakeIssues([closed]);
    const client = await connect({ issues: () => api });
    const answer = await call(client, "claim", { id: target.id });
    expect(answer["issue"]).toBeUndefined();
    expect(String(answer["note"])).toContain(`Target: ${target.id}`);
    expect(comments).toEqual([]);
  });

  it("refuses a claim with no token, and a claim of a target that is not claimable", async () => {
    const client = await connect();
    const target = claimable;
    if (target === undefined) throw new Error("the clone has no claimable target");
    const noToken = await client.callTool({ name: "claim", arguments: { id: target.id } });
    expect(noToken.isError).toBe(true);
    expect(JSON.stringify(noToken.content)).toContain("GITHUB_TOKEN");
    const closedTarget = targets.find((candidate) => !candidate.attrs.claimable);
    if (closedTarget !== undefined) {
      const { api, comments } = fakeIssues([]);
      const other = await connect({ issues: () => api });
      expect((await other.callTool({ name: "claim", arguments: { id: closedTarget.id } })).isError).toBe(true);
      expect(comments).toEqual([]);
    }
  });

  it("gives the rules of AGENTS.md, and one section of them", async () => {
    const client = await connect();
    const whole = (await call(client, "rules")) as { text: string; sections: string[] };
    expect(whole.text).toBe(readFileSync(join(root, "AGENTS.md"), "utf8"));
    expect(whole.sections.length).toBeGreaterThan(3);
    const one = (await call(client, "rules", { section: "claim" })) as { text: string };
    expect(one.text).toMatch(/^## .*Claim/);
    expect((await client.callTool({ name: "rules", arguments: { section: "no such heading" } })).isError).toBe(true);
  });

  it("checks the records of the clone", async () => {
    const client = await connect();
    const answer = await call(client, "check");
    expect(answer).toMatchObject({ ok: true, count: 0, problems: [] });
    expect(answer["records"]).toBeGreaterThan(0);
  });
});

describe("sectionsOf", () => {
  it("gives each section of level 2 with its body", () => {
    expect(sectionsOf("# Title\n\nintro\n\n## One\n\na\n### sub\nb\n\n## Two\nc\n")).toEqual([
      { heading: "One", body: "a\n### sub\nb" },
      { heading: "Two", body: "c" },
    ]);
    expect(sectionsOf("no heading")).toEqual([]);
  });
});

describe("the options of canon-mcp", () => {
  it("gives the help, the version and the root of the clone", () => {
    expect(optionsOf(["--help"], {}, root)).toBe(HELP);
    expect(optionsOf(["--version"], {}, root)).toBe(VERSION);
    expect(optionsOf([], {}, join(root, "packages"))).toEqual({ root, token: undefined });
    expect(optionsOf(["--root", root], { GH_TOKEN: "b" }, "/")).toEqual({ root, token: "b" });
    expect(optionsOf([], { CANON_ROOT: root, GITHUB_TOKEN: "a", GH_TOKEN: "b" }, "/")).toEqual({ root, token: "a" });
  });

  it("gives a usage error for an unknown option and for a folder out of a clone", () => {
    // test-ports: an unknown option of the parse, no bind
    expect(() => optionsOf(["--port", "1"], {}, root)).toThrow(UsageError);
    expect(() => optionsOf(["--root", "/"], {}, root)).toThrow(/not in a clone of canon/);
  });

  // An old clone has no grammar file, and the first text did not tell the user to pull (a finding of the release check)
  it("tells the file that it looks for, and the two fixes: pull an old clone or clone the repository", () => {
    expect(() => optionsOf([], {}, "/")).toThrow(
      'the working folder is not in a clone of canon: no folder above it has schema/grammar.json. Pull an old clone, or clone https://github.com/metrograph-labs/canon. Then give --root <the clone> or CANON_ROOT.',
    );
    expect(() => optionsOf([], { CANON_ROOT: "/" }, root)).toThrow(/^the folder "\/" is not in a clone of canon: .* Pull an old clone/);
  });
});
