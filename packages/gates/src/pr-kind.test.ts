import { type EntityRecord, factSetRecord, findRoot, type Ontology, pathOfId, programHashOf, readOntology, trialRecord } from "@mark1russell7/canon-ontology";
import { describe, expect, it } from "vitest";
import { checkKinds, kindReportOf, noKindTargetReason, withKindTargets } from "./pr-kind.ts";
import { checkPullRequest, type FolderRecord, type PullRequestFacts } from "./pr-target.ts";

const repository = readOntology(findRoot(import.meta.dirname) ?? ".");

/** This function gives an ontology with the grammar of the repository and the records `records` only. */
function ontologyOf(records: readonly EntityRecord[]): Ontology {
  return { ...repository, records: records.map((record) => ({ path: pathOfId(record.id), record })) };
}

const lit = (value: unknown): unknown => ({ tag: "lit", value });
const ref = (...path: readonly string[]): unknown => ({ tag: "ref", path });
const app = (op: string, ...args: readonly unknown[]): unknown => ({ tag: "app", op, args });

/** The program of a target at each function with no entry. With `shared`, each target has the same acceptance. */
function program(shared = false, title: unknown = app("concat", lit("Name the entry of "), ref("attrs", "name"))): string {
  const text = shared ? lit("Each function has an entry.") : app("concat", lit("The function has an entry: "), ref("attrs", "name"));
  const output = {
    tag: "rec",
    fields: {
      title,
      home: lit("acme/rigor"),
      size: lit("S"),
      acceptance: { tag: "rec", fields: { text, checks: lit(["A check reads the entry."]) } },
      why: lit("A contributor finds the code from the entry."),
    },
  };
  return JSON.stringify(app("if", app("eq", app("ifError", ref("attrs", "entry"), lit("")), lit("")), output, lit(false)));
}

function kind(name: string, text: string): FolderRecord {
  return { id: `target-kind.someone.${name}`, kind: "target-kind", attrs: { title: "Entries", subject: "function", why: "A need.", proposer: "someone", program: text } };
}

function fn(slug: string, attrs: Readonly<Record<string, unknown>> = {}): EntityRecord {
  return { id: `function.acme.rigor.${slug}`, kind: "function", attrs: { name: slug, summary: "A function.", state: "exists", ...attrs }, edges: [{ type: "part-of", to: "repository.acme.rigor" }] };
}

const records: readonly EntityRecord[] = [
  { id: "repository.acme.rigor", kind: "repository", attrs: { owner: "acme", name: "rigor", url: "https://github.com/acme/rigor", exists: true } },
  fn("median"),
  fn("mean"),
  fn("mode", { entry: "@acme/stats" }),
];
const base = ontologyOf(records);

describe("checkKinds", () => {
  it("passes a kind that gives targets, and tells the count of its targets", () => {
    const verdict = checkKinds(base, [kind("entries", program())]);
    expect(verdict.problems).toEqual([]);
    expect(verdict.lines).toEqual(["- Kind `target-kind.someone.entries`: 2 targets over the records of the base branch, 2 with a home. The kind starts in trial, so only the samples that the daily import draws are claimable."]);
    expect(kindReportOf(verdict)).toContain("Each kind passes.");
  });

  it("refuses a kind that fails at a record, a kind with no target and a program that is not valid", () => {
    const fails = checkKinds(base, [kind("entries", program(false, ref("attrs", "nothing")))]);
    expect(fails.problems).toEqual([expect.stringContaining("fails at 2 records")]);
    const none = checkKinds(ontologyOf(records.filter((record) => record.kind !== "function")), [kind("entries", program())]);
    expect(none.problems).toEqual([expect.stringContaining("gives no target")]);
    const bad = checkKinds(base, [kind("entries", "{}")]);
    expect(bad.problems).toEqual([expect.stringContaining("is not valid")]);
  });

  it("refuses a kind whose targets ask for the same work, and a kind that asks for the work of a target that exists", () => {
    const same = checkKinds(base, [kind("entries", program(true))]);
    expect(same.problems).toEqual([expect.stringContaining("asks for the work of other targets")]);
    const old = kind("old", program());
    const twice = checkKinds(ontologyOf([...records, old as EntityRecord]), [kind("entries", program())]);
    expect(twice.problems).toEqual([expect.stringContaining("target.kind.someone.old.acme.rigor")]);
  });

  it("does not count the old targets of a kind that the pull request changes as other work", () => {
    const old = kind("entries", program());
    const changed = { ...old, attrs: { ...(old.attrs as object), title: "The entries" } };
    expect(checkKinds(ontologyOf([...records, old as EntityRecord]), [changed]).problems).toEqual([]);
  });

  it("refuses two kinds in one pull request, and reads a record with no attributes", () => {
    const two = checkKinds(base, [kind("entries", program()), kind("names", program())]);
    expect(two.problems[0]).toContain("adds or changes one kind");
    const empty = checkKinds(base, [{ id: "target-kind.someone.empty", kind: "target-kind" }]);
    expect(empty.problems).toEqual([expect.stringContaining("is not valid")]);
  });

  it("stops a kind at its time budget", () => {
    let now = 0;
    const verdict = checkKinds(base, [kind("entries", program())], { budgetMs: 5, clock: () => (now += 10) });
    expect(verdict.problems).toEqual([expect.stringContaining("needs more than 5 ms")]);
  });
});

describe("a kind that reads a fact set", () => {
  const facts = factSetRecord({ name: "entries", title: "A function", sources: ["source.scan"], rows: [{ key: "median", facts: { name: "median" } }, { key: "mode", facts: { name: "mode", entry: "@acme/stats" } }] });
  const reader: FolderRecord = { id: "target-kind.someone.rows", kind: "target-kind", attrs: { ...(kind("rows", program()) as EntityRecord).attrs, subject: facts.id } };

  it("passes with the set on the base branch, and is not valid when the base branch has no such set", () => {
    const verdict = checkKinds(ontologyOf([...records, facts]), [reader]);
    expect(verdict.problems).toEqual([]);
    expect(verdict.counts).toEqual([{ kind: reader.id, targets: 1, homed: 1 }]);
    expect(checkKinds(base, [reader]).problems).toEqual([expect.stringContaining("is not valid")]);
  });

  it("tells why a row has no target", () => {
    const known = ontologyOf([...records, facts, reader as EntityRecord]);
    expect(noKindTargetReason(known, "target.kind.someone.rows.entries.gone")).toContain("no row agrees with the id");
    expect(noKindTargetReason(known, "target.kind.someone.rows.entries.median")).toContain("did not pass its trial");
  });
});

describe("withKindTargets", () => {
  it("adds the targets of the kinds of the base branch to the known targets", () => {
    const known = withKindTargets({ targets: new Set(["target.a"]), items: new Set() }, ontologyOf([...records, kind("entries", program()) as EntityRecord]));
    expect([...known.targets].sort()).toEqual(["target.a", "target.kind.someone.entries.acme.rigor.mean", "target.kind.someone.entries.acme.rigor.median"]);
  });
});

describe("noKindTargetReason", () => {
  const entries = kind("entries", program()) as EntityRecord;
  const withKind = ontologyOf([...records, entries]);
  const named = (name: string): string => `target.kind.someone.entries.acme.rigor.${name}`;

  it("tells that the record has no gap at this time", () => {
    expect(noKindTargetReason(withKind, named("mode"))).toBe("The record `function.acme.rigor.mode` has no gap at this time: the program of the target kind `target-kind.someone.entries` gives false for it.");
  });

  it("tells that the kind or the record does not exist, or that the record has another kind than the subject", () => {
    expect(noKindTargetReason(withKind, "target.kind.someone.sizes.acme.rigor.mean")).toContain("No target kind of the base branch");
    expect(noKindTargetReason(withKind, named("sum"))).toContain("no live record of that kind agrees with the id");
    expect(noKindTargetReason(withKind, "target.kind.someone.entries.acme.rigor")).toContain("reads each record of kind function");
  });

  it("tells that the program fails at the record, and that the kind did not pass its trial", () => {
    const failing = ontologyOf([...records, kind("entries", program(false, ref("attrs", "nothing"))) as EntityRecord]);
    expect(noKindTargetReason(failing, named("mean"))).toContain("fails at the record `function.acme.rigor.mean`: ");
    const refused = trialRecord({ kind: entries.id, programHash: programHashOf(entries), started: "2026-12-01", state: "refused", reason: "A test.", samples: [] });
    expect(noKindTargetReason(ontologyOf([...records, entries, refused]), named("mean"))).toContain("did not pass its trial");
  });

  it("is the problem of the gate for a target that a pull request names", () => {
    const facts: PullRequestFacts = { body: `Target: ${named("mode")}\nTarget: ${named("mean")}`, author: "ann", authorType: "User", headRepo: "ann/canon", baseRepo: "metrograph-labs/canon", headRef: "work" };
    const known = withKindTargets({ targets: new Set(), items: new Set() }, withKind, [named("mode"), named("mean"), "target.find-copy.a"]);
    expect([...(known.reasons?.keys() ?? [])]).toEqual([named("mode")]);
    expect(checkPullRequest(facts, known).problems).toEqual([`The target \`${named("mode")}\` is not open on the base branch. ${noKindTargetReason(withKind, named("mode"))}`]);
  });
});
