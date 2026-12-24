import { rmSync } from "node:fs";
import { mulberry32 } from "@mark1russell7/rigor-generators";
import { createPrinter } from "@mark1russell7/text/print";
import { afterAll, describe, expect, it } from "vitest";
import {
  applyBoard,
  type BoardIssue,
  CLAIM_HOURS,
  claimCommandOf,
  claimEnd,
  decideClaim,
  type IssueApi,
  type IssueChange,
  type IssueText,
  issueText,
  planBoard,
  targetOfIssue,
} from "./board.ts";
import { findRoot, runCli } from "./cli.ts";
import { smallOntology } from "./fixtures/small-ontology.ts";
import { readOntology } from "./load.ts";
import { type TargetRecord, targetsOf } from "./targets.ts";

const HOUR = 3_600_000;
const NOW = Date.parse("2026-12-03T12:00:00Z");

function target(name: string, claimable = true): TargetRecord {
  return {
    id: `target.find-copy.acme.${name}`,
    kind: "target",
    attrs: { title: `Find the copy of ${name}`, gap: "find-copy", home: "metrograph-labs/canon", size: "S", claimable, acceptance: { text: "No copy is left.", checks: ["The check passes."] }, why: `The map tells ${name}.` },
  };
}

function issueOf(record: TargetRecord, number: number, fields: Partial<BoardIssue> = {}): BoardIssue {
  const text = issueText(record);
  return { number, title: text.title, body: text.body, labels: text.labels, state: "open", assignees: [], ...fields };
}

describe("issueText and targetOfIssue", () => {
  it("puts the target id in a hidden line that targetOfIssue reads", () => {
    const text = issueText(target("a"));
    expect(targetOfIssue(text.body)).toBe("target.find-copy.acme.a");
    expect(text.labels).toEqual(["target", "gap:find-copy"]);
    expect(text.body).toContain("Target: target.find-copy.acme.a");
    expect(text.body).toContain("- [ ] The check passes.");
  });

  it("gives undefined for a body with no hidden line or a bad one", () => {
    expect(targetOfIssue("A plain issue.")).toBeUndefined();
    expect(targetOfIssue("<!-- canon-target: a b -->")).toBeUndefined();
    expect(targetOfIssue("<!-- canon-target: a")).toBeUndefined();
  });
});

describe("planBoard", () => {
  const targets = [target("a"), target("b"), target("c"), target("d", false)];

  it("opens an issue for each claimable target, up to the limit", () => {
    const actions = planBoard({ targets, issues: [], now: NOW, pulls: new Set(), limit: 2 });
    expect(actions.map((action) => `${action.kind} ${action.target}`)).toEqual(["create target.find-copy.acme.a", "create target.find-copy.acme.b"]);
  });

  it("keeps an open issue past the limit, and opens no more", () => {
    const actions = planBoard({ targets, issues: [issueOf(target("c"), 1)], now: NOW, pulls: new Set(), limit: 2 });
    expect(actions.map((action) => `${action.kind} ${action.target}`)).toEqual(["create target.find-copy.acme.a"]);
  });

  it("fills each free place with the first target of the gap with the fewest targets on the board", () => {
    const other: TargetRecord = { ...target("e"), id: "target.move-copy.acme.e", attrs: { ...target("e").attrs, gap: "move-copy" } };
    const actions = planBoard({ targets: [target("a"), target("b"), target("c"), other], issues: [issueOf(target("c"), 1)], now: NOW, pulls: new Set(), limit: 3 });
    expect(actions.map((action) => `${action.kind} ${action.target}`)).toEqual(["create target.find-copy.acme.a", "create target.move-copy.acme.e"]);
  });

  /** This function gives a claimable target of the target kind `kind`. */
  function ofKind(kind: string, name: string): TargetRecord {
    return { ...target(name), id: `target.kind.someone.${kind}.${name}`, attrs: { ...target(name).attrs, gap: "kind", target_kind: `target-kind.someone.${kind}` } };
  }

  it("gives each target kind its own share, so one kind does not take the places of another kind", () => {
    const many = Array.from({ length: 6 }, (_, index) => ofKind("big", `t${String(index)}`));
    const actions = planBoard({ targets: [...many, ofKind("small", "x"), ofKind("small", "y"), target("a"), target("b")], issues: [], now: NOW, pulls: new Set(), limit: 6 });
    expect(actions.map((action) => action.target)).toEqual([
      "target.kind.someone.big.t0",
      "target.kind.someone.big.t1",
      "target.kind.someone.small.x",
      "target.kind.someone.small.y",
      "target.find-copy.acme.a",
      "target.find-copy.acme.b",
    ]);
  });

  it("keeps the shares equal for each mix of kinds and gaps: a share is smaller than another only when its targets end", () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const next = mulberry32(seed);
      const counts = Array.from({ length: 1 + Math.floor(next() * 5) }, () => 1 + Math.floor(next() * 12));
      const limit = 1 + Math.floor(next() * 25);
      const targets = [...counts.flatMap((count, kind) => Array.from({ length: count }, (_, index) => ofKind(`k${String(kind)}`, `t${String(index)}`))), target("a"), target("b"), target("c")];
      const all = [...counts, 3];
      const actions = planBoard({ targets, issues: [], now: NOW, pulls: new Set(), limit });
      expect(actions).toHaveLength(Math.min(limit, targets.length));
      const taken = all.map((_, share) => actions.filter((action) => (share < counts.length ? action.target.startsWith(`target.kind.someone.k${String(share)}.`) : action.target.startsWith("target.find-copy."))).length);
      const most = Math.max(...taken);
      for (const [share, count] of taken.entries()) expect(count === all[share] || count >= most - 1, `seed ${String(seed)}: ${taken.join(", ")} of ${all.join(", ")}`).toBe(true);
    }
  });

  it("changes an issue whose text is old, and opens again a closed issue of a claimable target", () => {
    const issues = [issueOf(target("a"), 1, { title: "Old" }), issueOf(target("b"), 2, { state: "closed" }), issueOf(target("c"), 3)];
    const actions = planBoard({ targets, issues, now: NOW, pulls: new Set() });
    expect(actions).toEqual([
      { kind: "update", number: 1, target: "target.find-copy.acme.a", text: issueText(target("a")), reopen: false },
      { kind: "update", number: 2, target: "target.find-copy.acme.b", text: issueText(target("b")), reopen: true },
    ]);
  });

  it("closes the issue of a target that is gone or not claimable", () => {
    const issues = [issueOf(target("d", false), 4), issueOf(target("gone"), 5), issueOf(target("gone2"), 6, { state: "closed" })];
    const actions = planBoard({ targets: [target("d", false)], issues, now: NOW, pulls: new Set() });
    expect(actions).toEqual([
      { kind: "close", number: 4, target: "target.find-copy.acme.d", reason: "not_planned" },
      { kind: "close", number: 5, target: "target.find-copy.acme.gone", reason: "completed" },
    ]);
  });

  it("stops a claim after CLAIM_HOURS with no open pull request", () => {
    const old = NOW - CLAIM_HOURS * HOUR;
    const issues = [issueOf(target("a"), 1, { assignees: ["ann"], claimedAt: old }), issueOf(target("b"), 2, { assignees: ["bob"], claimedAt: old }), issueOf(target("c"), 3, { assignees: ["cy"], claimedAt: old + 1 })];
    const actions = planBoard({ targets, issues, now: NOW, pulls: new Set(["target.find-copy.acme.b"]) });
    expect(actions).toEqual([{ kind: "release", number: 1, target: "target.find-copy.acme.a", users: ["ann"] }]);
  });

  it("ignores an issue with no hidden line, and uses the first of two issues of one target", () => {
    const issues = [{ ...issueOf(target("a"), 9), body: "A plain issue." }, issueOf(target("a"), 3), issueOf(target("a"), 7)];
    const actions = planBoard({ targets: [target("a")], issues, now: NOW, pulls: new Set() });
    expect(actions).toEqual([]);
  });
});

describe("claimCommandOf", () => {
  it("reads the first word only", () => {
    expect(claimCommandOf("/claim")).toBe("claim");
    expect(claimCommandOf("  /unclaim\nI stop.")).toBe("unclaim");
    expect(claimCommandOf("/claims")).toBeUndefined();
    expect(claimCommandOf("I /claim it")).toBeUndefined();
  });
});

describe("decideClaim", () => {
  const a = target("a");
  const free = issueOf(a, 1);
  const base = { command: "claim" as const, user: "ann", issue: free, target: a, issues: [free], now: NOW };

  it("assigns a free claimable target", () => {
    expect(decideClaim(base)).toEqual({ kind: "set", assignees: ["ann"], comment: expect.stringContaining(`until ${claimEnd(NOW)}`) });
  });

  it("refuses a closed issue and a target that is not claimable", () => {
    expect(decideClaim({ ...base, issue: { ...free, state: "closed" } }).kind).toBe("refuse");
    expect(decideClaim({ ...base, target: target("a", false) }).kind).toBe("refuse");
    expect(decideClaim({ ...base, target: undefined }).kind).toBe("refuse");
  });

  it("refuses a live claim of another contributor, and replaces a claim that stopped", () => {
    const held = { ...free, assignees: ["bob"], claimedAt: NOW - HOUR };
    expect(decideClaim({ ...base, issue: held })).toMatchObject({ kind: "refuse", comment: expect.stringContaining(claimEnd(NOW - HOUR)) });
    const stopped = { ...free, assignees: ["bob"], claimedAt: NOW - CLAIM_HOURS * HOUR };
    expect(decideClaim({ ...base, issue: stopped })).toMatchObject({ kind: "set", assignees: ["ann"] });
  });

  it("refuses a second live claim of one contributor", () => {
    const other = { ...issueOf(target("b"), 2), assignees: ["ann"], claimedAt: NOW - HOUR };
    expect(decideClaim({ ...base, issues: [free, other] })).toMatchObject({ kind: "refuse", comment: expect.stringContaining("#2") });
    expect(decideClaim({ ...base, issues: [free, { ...other, claimedAt: NOW - CLAIM_HOURS * HOUR }] }).kind).toBe("set");
  });

  it("stops the claim of its author only", () => {
    const held = { ...free, assignees: ["ann", "bob"], claimedAt: NOW - HOUR };
    expect(decideClaim({ ...base, command: "unclaim", issue: held })).toMatchObject({ kind: "set", assignees: ["bob"] });
    expect(decideClaim({ ...base, command: "unclaim", user: "cy", issue: held }).kind).toBe("refuse");
    expect(decideClaim({ ...base, issue: held }).kind).toBe("refuse");
  });
});

/** A fake API of the issues: it keeps the issues in memory, and records each call. */
class FakeApi implements IssueApi {
  readonly calls: string[] = [];
  /** The logins that GitHub does not assign. */
  readonly refused = new Set<string>();
  readonly list: BoardIssue[];
  private readonly pulls: ReadonlySet<string>;
  constructor(list: BoardIssue[], pulls: ReadonlySet<string> = new Set()) {
    this.list = list;
    this.pulls = pulls;
  }
  issues(): Promise<readonly BoardIssue[]> {
    return Promise.resolve(this.list);
  }
  hasOpenPull(targetId: string): Promise<boolean> {
    this.calls.push(`pull ${targetId}`);
    return Promise.resolve(this.pulls.has(targetId));
  }
  ensureLabels(names: readonly string[]): Promise<void> {
    this.calls.push(`labels ${names.join(",")}`);
    return Promise.resolve();
  }
  create(text: IssueText): Promise<number> {
    const number = this.list.length + 1;
    this.list.push({ number, title: text.title, body: text.body, labels: text.labels, state: "open", assignees: [] });
    this.calls.push(`create #${String(number)}`);
    return Promise.resolve(number);
  }
  update(number: number, change: IssueChange): Promise<BoardIssue> {
    this.calls.push(`update #${String(number)} ${Object.keys(change).join(",")}`);
    const index = this.list.findIndex((issue) => issue.number === number);
    const before = this.list[index];
    if (before === undefined) return Promise.reject(new Error(`no issue ${String(number)}`));
    const assignees = change.assignees?.filter((login) => !this.refused.has(login)) ?? before.assignees;
    const after: BoardIssue = { ...before, ...(change.state === undefined ? {} : { state: change.state }), assignees };
    this.list[index] = after;
    return Promise.resolve(after);
  }
  comment(number: number, text: string): Promise<void> {
    this.calls.push(`comment #${String(number)} ${text.slice(0, 20)}`);
    return Promise.resolve();
  }
}

describe("applyBoard", () => {
  it("makes the labels first, and writes the comment of a close before the close", async () => {
    const api = new FakeApi([issueOf(target("gone"), 1, { assignees: ["ann"], claimedAt: NOW - 2 * CLAIM_HOURS * HOUR })]);
    const actions = planBoard({ targets: [target("a")], issues: api.list, now: NOW, pulls: new Set() });
    expect(await applyBoard(api, actions)).toEqual([2]);
    expect(api.calls).toEqual(["labels gap:find-copy,target", "create #2", "comment #1 The target query doe", "update #1 state,stateReason"]);
  });
});

describe("runCli board and claim", () => {
  const root = smallOntology(findRoot(import.meta.dirname) ?? ".", "canon-board");
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  const claimable = targetsOf(readOntology(root)).filter((record) => record.attrs.claimable);
  const first = claimable[0];
  if (first === undefined) throw new Error("The repository has no claimable target.");

  async function run(api: FakeApi | undefined, ...args: readonly string[]): Promise<{ readonly code: number; readonly out: string }> {
    let out = "";
    const sink = { write: (text: string) => (out += text) };
    const code = await runCli(args, createPrinter({ out: sink, err: sink }), root, { ...(api === undefined ? {} : { issues: () => api }), now: () => NOW });
    return { code, out };
  }

  it("shows the plan, and changes nothing with no --apply", async () => {
    const api = new FakeApi([]);
    const { code, out } = await run(api, "board", "--limit", "3");
    expect(code).toBe(0);
    expect(out).toContain(`open    ${first.id}`);
    expect(api.calls).toEqual([]);
  });

  it("opens the issues with --apply, and then has no change", async () => {
    const api = new FakeApi([]);
    expect((await run(api, "board", "--apply", "--limit", "3")).code).toBe(0);
    const gaps = new Set<string>();
    const firstOfEachGap = claimable.filter((record) => !gaps.has(record.attrs.gap) && gaps.add(record.attrs.gap).size > 0);
    expect(api.list.map((issue) => targetOfIssue(issue.body))).toEqual(firstOfEachGap.slice(0, 3).map((record) => record.id));
    expect((await run(api, "board", "--limit", "3")).out).toContain("0 changes");
  });

  it("searches pull requests only for a claim that stopped", async () => {
    const api = new FakeApi([issueOf(first, 1, { assignees: ["ann"], claimedAt: NOW - CLAIM_HOURS * HOUR })], new Set([first.id]));
    expect((await run(api, "board", "--limit", "1")).out).toContain("0 changes");
    expect(api.calls).toEqual([`pull ${first.id}`]);
  });

  it("assigns the author of /claim, and writes the answer", async () => {
    const api = new FakeApi([issueOf(first, 1)]);
    expect((await run(api, "claim", "--issue", "1", "--user", "ann", "--comment", "/claim")).code).toBe(0);
    expect(api.list[0]?.assignees).toEqual(["ann"]);
    expect(api.calls).toEqual(["update #1 assignees", "comment #1 `ann` claims this ta"]);
  });

  it("tells when GitHub does not assign the author", async () => {
    const api = new FakeApi([issueOf(first, 1)]);
    api.refused.add("ann");
    expect((await run(api, "claim", "--issue", "1", "--user", "ann", "--comment", "/claim")).code).toBe(1);
    expect(api.calls).toEqual(["update #1 assignees", "comment #1 GitHub did not assig"]);
  });

  it("does nothing for another comment or another issue, and needs the API and the options", async () => {
    const api = new FakeApi([issueOf(first, 1)]);
    expect((await run(api, "claim", "--issue", "1", "--user", "ann", "--comment", "Thanks")).code).toBe(0);
    expect((await run(api, "claim", "--issue", "9", "--user", "ann", "--comment", "/claim")).code).toBe(0);
    expect(api.calls).toEqual([]);
    expect((await run(api, "claim", "--issue", "x", "--user", "ann")).code).toBe(2);
    expect((await run(api, "board", "--limit", "-1")).code).toBe(2);
    expect(await run(undefined, "board")).toMatchObject({ code: 2, out: expect.stringContaining("GITHUB_TOKEN") });
  });
});
