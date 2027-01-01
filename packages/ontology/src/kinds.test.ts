import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { app, type Expr, fix, last, lit, rec, ref, serialize } from "@mark1russell7/vex";
import { createPrinter } from "@mark1russell7/text/print";
import { afterAll, describe, expect, it } from "vitest";
import { checkOntology } from "./check.ts";
import { findRoot, runCli } from "./cli.ts";
import { edgesOf } from "./grammar.ts";
import { GRAMMAR_FILE, pathOfId, RECORD_SCHEMA_FILE } from "./ids.ts";
import { KIND_PROGRAM_LIMIT, kindProgram, type KindRow, kindSpace, kindTargetId, textsOf } from "./kinds.ts";
import { readOntology } from "./load.ts";
import { kindTargetsOf, ONTOLOGY_REPOSITORY, type TargetRecord, targetsOf } from "./targets.ts";
import { programHashOf, trialRecord, type TrialSample, type TrialState } from "./trials.ts";
import type { EntityRecord, Ontology } from "./types.ts";

const base = readOntology(findRoot(import.meta.dirname) ?? ".");

/** This function gives an ontology with the grammar of the repository and the records `records` only. */
function ontologyOf(records: readonly EntityRecord[]): Ontology {
  return { ...base, records: records.map((record) => ({ path: pathOfId(record.id), record })) };
}

/** This function gives the JSON text of a program. */
function programText(expr: Expr): string {
  const text = serialize(expr);
  if (!text.ok) throw new Error("The test program has no JSON text.");
  return text.value;
}

const name = ref(["attrs", "name"]);

/** The fields of a target, with `more` in place of some of them. */
function output(more: Readonly<Record<string, Expr>> = {}): Expr {
  return rec({
    title: app("concat", lit("Name the entry of the function "), name),
    home: lit(ONTOLOGY_REPOSITORY),
    size: lit("S"),
    acceptance: rec({ text: app("concat", lit("The record of the function has an entry: "), name), checks: lit(["pnpm check:ontology"]) }),
    why: lit("A contributor finds the code of a function from its entry."),
    ...more,
  });
}

/** A program that gives a target at each function that exists and has no entry. */
function entryProgram(more: Readonly<Record<string, Expr>> = {}): Expr {
  const exists = app("eq", ref(["attrs", "state"]), lit("exists"));
  const noEntry = app("eq", app("ifError", ref(["attrs", "entry"]), lit("")), lit(""));
  return app("if", app("and", exists, noEntry), output(more), lit(false));
}

/** A target kind of the contributor Octocat with the program `program`. */
function kind(program: Expr | string, attrs: Readonly<Record<string, unknown>> = {}, id = "target-kind.octocat.function-entry"): EntityRecord {
  return {
    id,
    kind: "target-kind",
    attrs: {
      title: "The entry of each function",
      subject: "function",
      why: "A function with no entry has no path to its code.",
      proposer: "Octocat",
      program: typeof program === "string" ? program : programText(program),
      ...attrs,
    },
  };
}

/** The trial record of the kind `record` in the state `state`, with the samples `samples`. */
function trialOf(record: EntityRecord, state: TrialState, samples: readonly TrialSample[] = []): EntityRecord {
  return trialRecord({ kind: record.id, programHash: programHashOf(record), started: "2026-12-01", state, reason: "The test gives the state.", samples });
}

function fn(slug: string, attrs: Readonly<Record<string, unknown>>): EntityRecord {
  return {
    id: `function.acme.rigor.${slug}`,
    kind: "function",
    attrs: { name: slug, summary: `The ${slug} of a list.`, state: "exists", ...attrs },
    edges: [{ type: "part-of", to: "repository.acme.rigor" }],
  };
}

const records: readonly EntityRecord[] = [
  { id: "area.statistics", kind: "area", attrs: { title: "The area statistics", covers: "statistics" } },
  { id: "repository.acme.rigor", kind: "repository", attrs: { owner: "acme", name: "rigor", url: "https://github.com/acme/rigor", exists: true } },
  fn("median", {}),
  fn("mean", { entry: "@acme/stats" }),
  fn("mode", { state: "planned", size: "S", acceptance: { text: "The mode exists.", checks: ["A test calls it."] } }),
];

const MEDIAN = "function.acme.rigor.median";

describe("kindProgram", () => {
  it("reads the JSON text of a Vex expression", () => {
    expect(kindProgram(programText(entryProgram())).ok).toBe(true);
  });

  it("refuses a text that is not an expression, a text that is too long and a program above step A", () => {
    expect(kindProgram("{\"tag\":\"nothing\"}")).toMatchObject({ ok: false, reason: expect.stringContaining("not a Vex expression") as unknown });
    expect(kindProgram(" ".repeat(KIND_PROGRAM_LIMIT + 1))).toMatchObject({ ok: false, reason: expect.stringContaining("The limit is") as unknown });
    const column = fix("seen", "or", lit(false), last("seen"));
    expect(kindProgram(programText(column))).toMatchObject({ ok: false, reason: expect.stringContaining("not valid") as unknown });
  });
});

describe("textsOf", () => {
  it("gives the texts of an array, and nothing for a list with a value that is not a text", () => {
    expect(textsOf(["a", "b"])).toEqual(["a", "b"]);
    expect(textsOf(["a", 1])).toBeUndefined();
    expect(textsOf("a")).toBeUndefined();
  });
});

describe("kindSpace", () => {
  const rows = kindSpace(records, edgesOf(ontologyOf(records)), ["part-of", "about"], () => "");
  const row = (id: string): KindRow => rows.get(id) as KindRow;

  it("gives each row a list for each type of relation, in the order of the relations", () => {
    expect(row(MEDIAN).out).toEqual({ "part-of": ["repository.acme.rigor"], about: [] });
    expect(row("repository.acme.rigor").in).toEqual({ "part-of": [MEDIAN, "function.acme.rigor.mean", "function.acme.rigor.mode"], about: [] });
    expect(row("area.statistics").out).toEqual({ "part-of": [], about: [] });
  });

  it("makes no new list for a record with no relation, so a large ontology needs less memory", () => {
    const area = row("area.statistics");
    expect(area.in).toBe(area.out);
    expect(row(MEDIAN).in).toBe(area.in);
    expect(row(MEDIAN).out["about"]).toBe(area.out["about"]);
  });

  it("leaves out a relation of an unknown type and a relation of an absent record", () => {
    const edges = [["constructor", MEDIAN], ["about", "finding.absent"]].map(([type = "", from = ""]) => ({ from, type, to: "area.statistics", qualifiers: {}, envelope: {} }));
    const space = kindSpace(records, edges, ["about"], () => "");
    expect((space.get(MEDIAN) as KindRow).out).toEqual({ about: [] });
    expect((space.get("area.statistics") as KindRow).in).toEqual({ about: ["finding.absent"] });
    expect(space.has("finding.absent")).toBe(false);
  });
});

describe("kindTargetsOf", () => {
  const run = (...more: readonly EntityRecord[]): ReturnType<typeof kindTargetsOf> => kindTargetsOf(ontologyOf([...records, ...more]));

  it("gives a claimable target of a live kind at each record where the program gives a record, about the record and the kind", () => {
    const entries = kind(entryProgram());
    const { targets, failures } = run(entries, trialOf(entries, "live"));
    expect(failures).toEqual([]);
    expect(targets.map((target) => target.id)).toEqual([kindTargetId("target-kind.octocat.function-entry", MEDIAN)]);
    const [target] = targets;
    expect(target?.id).toBe("target.kind.octocat.function-entry.acme.rigor.median");
    expect(target?.attrs).toEqual({
      title: "Name the entry of the function median",
      gap: "kind",
      home: ONTOLOGY_REPOSITORY,
      size: "S",
      claimable: true,
      acceptance: { text: "The record of the function has an entry: median", checks: ["pnpm check:ontology"] },
      why: "A contributor finds the code of a function from its entry.",
      proposer: "Octocat",
      target_kind: "target-kind.octocat.function-entry",
    });
    expect(target?.edges?.map((edge) => edge.to)).toEqual([MEDIAN, "target-kind.octocat.function-entry"]);
  });

  it("gives a claim only to a live kind and an open sample of a kind in trial, at a home that exists", () => {
    const claims = (...more: readonly EntityRecord[]): readonly boolean[] => run(...more).targets.map((target) => target.attrs.claimable);
    const entries = kind(entryProgram());
    const sample: TrialSample = { target: kindTargetId(entries.id, MEDIAN), home: ONTOLOGY_REPOSITORY, drawn: "2026-12-01", commit: "a".repeat(40), outcome: "pending" };
    expect(claims(entries)).toEqual([false]);
    expect(claims(entries, trialOf(entries, "trial"))).toEqual([false]);
    expect(claims(entries, trialOf(entries, "trial", [sample]))).toEqual([true]);
    expect(claims(entries, trialOf(entries, "trial", [{ ...sample, outcome: "time", decided: "2026-12-04" }]))).toEqual([false]);
    expect(run(entries, trialOf(entries, "refused")).targets).toEqual([]);
    // A trial of another version of the program does not count
    expect(claims(kind(entryProgram({ size: lit("M") })), trialOf(entries, "live"))).toEqual([false]);
    const nowhere = kind(entryProgram({ home: lit("acme/nowhere") }));
    expect(claims(nowhere, trialOf(nowhere, "live"))).toEqual([false]);
    const rigor = kind(entryProgram({ home: lit("acme/rigor") }));
    expect(claims(rigor, trialOf(rigor, "live"))).toEqual([true]);
    expect(kindTargetsOf(ontologyOf([...records, entries]), { ignoreTrials: true }).targets.map((target) => target.attrs.claimable)).toEqual([true]);
  });

  it("gives the targets in targetsOf, and the targets and the trial agree with the grammar", () => {
    const entries = kind(entryProgram());
    const sample: TrialSample = { target: kindTargetId(entries.id, MEDIAN), home: ONTOLOGY_REPOSITORY, drawn: "2026-12-01", commit: "a".repeat(40), outcome: "pending" };
    const ontology = ontologyOf([...records, entries, trialOf(entries, "trial", [sample])]);
    expect(checkOntology(ontology)).toEqual([]);
    const targets: readonly TargetRecord[] = targetsOf(ontology);
    expect(targets.some((target) => target.attrs.gap === "kind")).toBe(true);
    expect(checkOntology(ontologyOf([...records, entries, ...targets]))).toEqual([]);
  });

  it("gives a failure with the record for a value that is not a target", () => {
    const cases: readonly (readonly [Readonly<Record<string, Expr>>, string])[] = [
      [{ home: lit("rigor") }, "is not a repository"],
      [{ size: lit("XXL") }, "is not one of"],
      [{ title: lit("") }, "no title"],
      [{ area: lit("area.nowhere") }, "is not the id of an area"],
      [{ owner: lit("acme") }, "the fields owner"],
      [{ acceptance: rec({ text: lit("Done."), checks: lit([]) }) }, "one or more texts"],
    ];
    for (const [more, reason] of cases) {
      const { targets, failures } = run(kind(entryProgram(more)));
      expect(targets).toEqual([]);
      expect(failures).toEqual([{ kind: "target-kind.octocat.function-entry", subject: MEDIAN, reason: expect.stringContaining(reason) as unknown }]);
    }
  });

  it("gives a failure with the record where the program gives an error", () => {
    const { failures } = run(kind(app("if", lit(true), output({ title: ref(["attrs", "nothing"]) }), lit(false))));
    expect(failures.map((failure) => failure.subject).sort()).toEqual(["function.acme.rigor.mean", MEDIAN, "function.acme.rigor.mode"]);
  });

  it("gives one failure with no record for a kind with a program or an id that is not valid", () => {
    expect(run(kind("not json")).failures).toEqual([{ kind: "target-kind.octocat.function-entry", reason: expect.stringContaining("not a Vex expression") as unknown }]);
    expect(run(kind(entryProgram(), {}, "target-kind.octocat.a.b")).failures).toEqual([{ kind: "target-kind.octocat.a.b", reason: expect.stringContaining("is not target-kind") as unknown }]);
  });

  it("stops a kind at its time budget", () => {
    let now = 0;
    const clock = (): number => (now += 10);
    const { failures } = kindTargetsOf(ontologyOf([...records, kind(entryProgram())]), { budgetMs: 5, clock });
    expect(failures).toEqual([{ kind: "target-kind.octocat.function-entry", reason: "The kind needs more than 5 ms." }]);
  });

  it("evaluates only the kinds of the option kinds, with no need for a record of them", () => {
    const { targets } = kindTargetsOf(ontologyOf(records), { kinds: [kind(entryProgram(), {}, "target-kind.octocat.other")] });
    expect(targets.map((target) => target.attrs.target_kind)).toEqual(["target-kind.octocat.other"]);
  });
});

describe("the check of the target kinds", () => {
  const problems = (record: EntityRecord): readonly string[] =>
    checkOntology(ontologyOf([...records, record]))
      .filter((problem) => problem.path === pathOfId(record.id))
      .map((problem) => problem.message);

  it("finds no problem in a valid kind", () => {
    expect(problems(kind(entryProgram()))).toEqual([]);
  });

  it("finds an id with another proposer, a subject that is not a kind or is a target, and a program that is not valid", () => {
    expect(problems(kind(entryProgram(), { proposer: "someone" }))).toEqual([expect.stringContaining("target-kind.someone.<name>")]);
    expect(problems(kind(entryProgram(), { subject: "widget" }))).toEqual([expect.stringContaining("is not a kind of the grammar")]);
    expect(problems(kind(entryProgram(), { subject: "target" }))).toEqual([expect.stringContaining("is not target, target-kind, trial, count, closed or fact-set")]);
    expect(problems(kind("[1, 2]"))).toEqual([expect.stringContaining("not a Vex expression")]);
  });
});

describe("runCli with target kinds", () => {
  const root = findRoot(import.meta.dirname) ?? ".";
  const copy = mkdtempSync(join(tmpdir(), "canon-kinds-"));
  for (const file of [GRAMMAR_FILE, RECORD_SCHEMA_FILE]) {
    mkdirSync(dirname(join(copy, file)), { recursive: true });
    cpSync(join(root, file), join(copy, file));
  }
  const write = (record: EntityRecord): void => {
    mkdirSync(dirname(join(copy, pathOfId(record.id))), { recursive: true });
    writeFileSync(join(copy, pathOfId(record.id)), JSON.stringify(record));
  };
  for (const record of [...records, kind(entryProgram())]) write(record);
  afterAll(() => rmSync(copy, { recursive: true, force: true }));

  async function run(args: readonly string[]): Promise<{ code: number; out: string }> {
    let out = "";
    const sink = { write: (text: string) => (out += text) };
    const code = await runCli([...args, "--root", copy], createPrinter({ out: sink, err: sink }), copy);
    return { code, out };
  }

  it("writes no file for a target of a kind, and the check of the files passes", async () => {
    expect((await run(["targets", "--write"])).code).toBe(0);
    expect(existsSync(join(copy, "ontology/target")) ? readdirSync(join(copy, "ontology/target")).filter((name) => name.startsWith("kind.")) : []).toEqual([]);
    expect((await run(["targets", "--check"])).code).toBe(0);
    expect((await run(["targets", "--json"])).out).toContain("target.kind.octocat.function-entry.acme.rigor.median");
  });

  it("plans the trial of each kind: the first plan draws the samples, and an open sample needs the closes of GitHub", async () => {
    const before = await run(["trials"]);
    expect(before.code).toBe(0);
    expect(before.out).toMatch(/target-kind\.octocat\.function-entry\s+trial\s+no samples/u);
    expect((await run(["trials", "--write", "--commit", "main"])).code).toBe(2);
    const commit = "b".repeat(40);
    expect((await run(["trials", "--write", "--commit", commit])).code).toBe(0);
    expect(readdirSync(join(copy, "ontology/trial"))).toEqual(["octocat.function-entry.json"]);
    expect((await run(["trials"])).out).toMatch(/target-kind\.octocat\.function-entry\s+trial\s+1 open, 0 closed/u);
    expect((await run(["check"])).code).toBe(0);
    const again = await run(["trials", "--write", "--commit", commit]);
    expect(again.code).toBe(2);
    expect(again.out).toContain("Set GITHUB_TOKEN");
  });

  it("keeps the trial of a kind open when its program fails at a record, also when each sample is settled", async () => {
    const broken = kind(app("if", lit(true), output({ title: ref(["attrs", "nothing"]) }), lit(false)), {}, "target-kind.octocat.fails");
    const samples = [{ target: "target.kind.octocat.fails.x", home: "acme/rigor", drawn: "2026-01-01", commit: "b".repeat(40), outcome: "time" as const, decided: "2026-02-01" }];
    const old = trialRecord({ kind: broken.id, programHash: programHashOf(broken), started: "2026-01-01", state: "trial", reason: "A test.", samples });
    write(broken);
    write(old);
    const out = createPrinter({ out: { write: () => true }, err: { write: () => true } });
    expect(await runCli(["trials", "--write", "--commit", "b".repeat(40), "--root", copy], out, copy, { closes: async () => [], now: () => Date.UTC(2026, 11, 31) })).toBe(0);
    const next = JSON.parse(readFileSync(join(copy, pathOfId(old.id)), "utf8")) as EntityRecord;
    expect(next.attrs).toMatchObject({ state: "trial", samples });
    for (const record of [broken, old]) rmSync(join(copy, pathOfId(record.id)));
  });

  it("shows each kind with its state and counts, and each failure with exit code 1", async () => {
    const good = await run(["kinds"]);
    expect(good.code).toBe(0);
    expect(good.out).toMatch(/target-kind\.octocat\.function-entry\s+trial\s+1\s+1\s+0/u);
    write(kind(app("if", lit(true), output({ title: ref(["attrs", "nothing"]) }), lit(false)), {}, "target-kind.octocat.broken"));
    const bad = await run(["kinds"]);
    expect(bad.code).toBe(1);
    expect(bad.out).toContain("target-kind.octocat.broken at function.acme.rigor.mean");
  });
});
