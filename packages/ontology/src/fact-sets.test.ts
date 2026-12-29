import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { modPow } from "@mark1russell7/integer";
import { app, lit, rec, ref, serialize } from "@mark1russell7/vex";
import { type Random, random } from "@mark1russell7/rigor-generators";
import { createPrinter } from "@mark1russell7/text/print";
import { describe, expect, it, onTestFinished } from "vitest";
import { ATLAS_SCHEMA, ATLAS_SOURCE_ID, ATLAS_URL, type Atlas } from "./atlas.ts";
import { checkOntology } from "./check.ts";
import { findRoot, runCli } from "./cli.ts";
import { cutFactSet, FACT_ROW_LIMIT, FACT_SET_KIND, type FactRow, type FactSetInput, factRecordsOf, factSetProblems, factSetRecord, nextFactSet, readFactRows } from "./fact-sets.ts";
import { cloneFacts, cloneFactSet, COMPUTATION_PLANS, computationFacts, type ComputationPlan, exportedFunctions, exportFacts, exportFactSet, isCovered, rangesOf, settledClones, unsettledCloneSet } from "./fact-sources.ts";
import { pathOfId } from "./ids.ts";
import { KIND_DRAFTS, kindRecordOf } from "./kind-drafts.ts";
import { readOntology } from "./load.ts";
import type { UrlFetch } from "./polite.ts";
import type { Scope } from "./scope.ts";
import { kindTargetsOf, targetsOf } from "./targets.ts";
import { programHashOf, trialRecord } from "./trials.ts";
import type { EntityRecord, Ontology } from "./types.ts";

const repositoryRoot = findRoot(import.meta.dirname) ?? ".";
const base = readOntology(repositoryRoot);

const CASES = 200;

/** This function draws 1 to 8 rows with different keys and with facts of each type. */
function drawRows(rng: Random): FactRow[] {
  return Array.from({ length: rng.int(1, 8) }, (_, index) => {
    const values = [`text ${rng.int(0, 99)}`, rng.int(0, 1) === 1, rng.int(-1000, 1000)];
    return { key: `k${index}${rng.int(0, 99)}`, facts: Object.fromEntries(values.slice(0, rng.int(0, 3)).map((value, place) => [`f${place}`, value])) };
  });
}

function ontologyOf(records: readonly EntityRecord[]): Ontology {
  return { ...base, records: records.map((record) => ({ path: pathOfId(record.id), record })) };
}

function repository(owner: string, name: string, areas: readonly string[] = []): EntityRecord {
  return { id: `repository.${owner}.${name}`, kind: "repository", attrs: { owner, name, url: `https://github.com/${owner}/${name}`, exists: true }, edges: areas.map((area) => ({ type: "home-of", to: `area.${area}`, qualifiers: { state: "published" } })) };
}

const records: readonly EntityRecord[] = [
  { id: ATLAS_SOURCE_ID, kind: "source", attrs: { title: "The atlas", url: "https://example.com/atlas" } },
  { id: "area.statistics", kind: "area", attrs: { title: "Statistics", covers: "medians" } },
  repository("acme", "rigor", ["statistics"]),
  repository("acme", "app"),
  repository("acme", "site"),
];

const row = (key: string, facts: FactRow["facts"]): FactRow => ({ key, facts });
const set = (rows: readonly FactRow[]): EntityRecord => factSetRecord({ name: "things", title: "A thing", sources: [ATLAS_SOURCE_ID], rows });

/** A target kind that asks for work at each row whose fact `open` is true. */
function openKind(subject: string): EntityRecord {
  const program = serialize(
    app(
      "if",
      ref(["attrs", "open"]),
      rec({ title: app("concat", lit("Do "), ref(["attrs", "name"])), home: ref(["attrs", "repository"]), size: lit("S"), acceptance: rec({ text: app("concat", lit("Done: "), ref(["id"])), checks: lit(["A test."]) }), why: lit("It is open.") }),
      lit(false),
    ),
  );
  if (!program.ok) throw new Error("no text");
  return { id: "target-kind.octocat.things", kind: "target-kind", attrs: { title: "Each thing", subject, why: "Things are open.", proposer: "Octocat", program: program.value } };
}

/** A proposal that moves the code of the classes `settles` to `home`. */
function proposalOf(settles: readonly string[], home = "acme/rigor"): EntityRecord {
  return { id: "proposal.octocat.one-median", kind: "proposal", attrs: { title: "Build one median", home, size: "S", acceptance: { text: "The home has the median.", checks: ["A test."] }, why: "Two copies.", proposer: "octocat", settles } };
}

/** A finding that tells why the copies of the classes `settles` stay. */
function findingOf(settles: readonly string[]): EntityRecord {
  return { id: "finding.acme.app.median", kind: "finding", attrs: { claim: "one-home", result: "refuted", commit: "a".repeat(40), summary: "A generator writes each copy.", checks: ["The first line names the generator."], settles }, edges: [{ type: "about", to: "repository.acme.app" }] };
}

describe("the record of a fact set", () => {
  it("has the rows in the order of their keys and their hash, and gives each row as a record", () => {
    const record = set([row("b", { name: "two" }), row("a.x", { name: "one" })]);
    expect(factSetProblems(record)).toEqual([]);
    expect(factRecordsOf(record)).toEqual([
      { id: "fact.things.a.x", kind: "fact", attrs: { name: "one" } },
      { id: "fact.things.b", kind: "fact", attrs: { name: "two" } },
    ]);
  });

  it("refuses a changed row, a second row with one key, a bad key, a bad fact, no source and too many rows", () => {
    const good = set([row("a", { name: "one" }), row("b", { name: "two" })]);
    const withRows = (rows: readonly unknown[]): EntityRecord => ({ ...good, attrs: { ...good.attrs, rows } });
    expect(factSetProblems(withRows([row("a", { name: "changed" }), row("b", { name: "two" })]))[0]).toContain("The rows have the hash");
    expect(factSetProblems(withRows([row("a", {}), row("a", {})]))[0]).toContain("in the order of their keys");
    expect(factSetProblems(withRows([row("A b", {})]))[0]).toContain("is not one or more parts of an id");
    expect(factSetProblems(withRows([{ key: "a", facts: { name: { deep: 1 } } }]))[0]).toContain("The fact name of the row a");
    expect(factSetProblems({ ...good, envelope: {} })[0]).toContain("names no source");
    expect(factSetProblems(withRows(Array.from({ length: FACT_ROW_LIMIT + 1 }, (_, i) => row(`k${String(i)}`, {}))))[0]).toContain("The limit is");
  });

  it("keeps the old record, with its time, when a new read gives the same rows", () => {
    const input = { name: "things", title: "A thing", sources: [ATLAS_SOURCE_ID], rows: [row("a", { name: "one" })] };
    const old = nextFactSet(undefined, { ...input, observedAt: "2026-12-01T00:00:00Z" });
    expect(nextFactSet(old, { ...input, observedAt: "2026-12-02T00:00:00Z" })).toBe(old);
    expect(nextFactSet(old, { ...input, rows: [row("a", { name: "new" })], observedAt: "2026-12-02T00:00:00Z" }).envelope?.observed_at).toBe("2026-12-02T00:00:00Z");
  });

  it("holds for each list of rows: the record passes the check, and one changed text fails it", () => {
    const rng = random("canon-fact-rows");
    for (let i = 0; i < CASES; i++) {
      const record = set(drawRows(rng));
      expect(factSetProblems(record)).toEqual([]);
      const [first, ...rest] = readFactRows(record) as readonly FactRow[];
      const changed = { ...record, attrs: { ...record.attrs, rows: [{ key: first?.key, facts: { ...first?.facts, added: "x" } }, ...rest] } };
      expect(factSetProblems(changed)).toHaveLength(1);
    }
  });
});

describe("a target kind with a fact set as its subject", () => {
  const rows = [row("a", { name: "one", open: true, repository: "acme/app" }), row("b", { name: "two", open: false, repository: "acme/app" })];

  it("gives a target at each row with a gap, about the set and the kind", () => {
    const kind = openKind("fact-set.things");
    const { targets, failures } = kindTargetsOf(ontologyOf([...records, set(rows), kind]), { ignoreTrials: true });
    expect(failures).toEqual([]);
    expect(targets).toHaveLength(1);
    expect(targets[0]).toMatchObject({ id: "target.kind.octocat.things.things.a", attrs: { title: "Do one", home: "acme/app", claimable: true }, edges: [{ type: "about", to: "fact-set.things" }, { type: "about", to: kind.id }] });
  });

  it("gives a failure of the kind for a set that is absent, and for a set whose hash is wrong", () => {
    const kind = openKind("fact-set.things");
    expect(kindTargetsOf(ontologyOf([...records, kind])).failures[0]?.reason).toContain("is not a fact set of the ontology");
    const bad = { ...set(rows), attrs: { ...set(rows).attrs, sha256: "0".repeat(64) } };
    const result = kindTargetsOf(ontologyOf([...records, bad, kind]));
    expect(result.targets).toEqual([]);
    expect(result.failures[0]?.reason).toContain("The rows have the hash");
  });

  const messages = (...more: readonly EntityRecord[]): readonly string[] => checkOntology(ontologyOf([...records, ...more])).map((problem) => problem.message);

  it("passes the check with the set", () => {
    expect(messages(set(rows), openKind("fact-set.things"))).toEqual([]);
  });

  it("fails the check with no set", () => {
    expect(messages(openKind("fact-set.things"))).toEqual(["The subject fact-set.things is not a fact set of the ontology."]);
  });

  it("fails the check with the kind fact-set as the subject", () => {
    expect(messages(set(rows), openKind("fact-set"))[0]).toContain("The subject of a target kind is not");
  });
});

describe("cloneFacts", () => {
  const member = (repo: string, name = "median", line = 1): Atlas["classes"][number]["members"][number] => ({ repo, file: "src/a.ts", line, name });
  const atlas = (areas: readonly string[], ...members: Atlas["classes"][number]["members"]): Atlas => ({
    repositories: ["rigor", "app", "site"].map((repo) => ({ repo, owner: "acme", commit: "a".repeat(40) })),
    rows: [],
    classes: [{ nodes: 300, areas, members }],
  });

  const at = (repo: string, file: string, name: string, line = 1): Atlas["classes"][number]["members"][number] => ({ repo, file, line, name });

  it("gives a row for each repository with a copy of a class with a home, and none for the home", () => {
    const rows = cloneFacts(atlas(["statistics"], member("rigor"), member("app"), member("site")), records);
    expect(rows.map((item) => item.facts["repository"])).toEqual(["acme/app", "acme/site"]);
    expect(rows[0]?.facts).toMatchObject({ homed: true, home: "acme/rigor", area: "area.statistics", copies: 3 });
  });

  it("gives no row for a pair that has a candidate, because the target query has its target", () => {
    const candidate: EntityRecord = { id: "candidate.acme.app.statistics", kind: "candidate", attrs: {}, edges: [{ type: "about", to: "area.statistics" }, { type: "about", to: "repository.acme.app" }] };
    expect(cloneFacts(atlas(["statistics"], member("rigor"), member("app")), [...records, candidate])).toEqual([]);
  });

  it("gives one row for a class with no home in two repositories, and none for one repository or a small class", () => {
    const rows = cloneFacts(atlas([], member("app"), member("site")), records);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.facts).toMatchObject({ homed: false, repositories: "acme/app and acme/site" });
    expect(cloneFacts(atlas([], member("app"), member("app", "median", 9)), records)).toEqual([]);
    expect(cloneFacts(atlas([], member("app"), member("site")), records, 301)).toEqual([]);
  });

  it("keeps the key of a row when the line of a function changes", () => {
    const keys = (line: number): readonly string[] => cloneFacts(atlas([], member("app", "median", line), member("site")), records).map((item) => item.key);
    expect(keys(1)).toEqual(keys(77));
  });

  it("gives no row for a class with no home that a live proposal or finding settles", () => {
    const two: Atlas = { ...atlas([]), classes: [{ nodes: 300, areas: [], members: [member("app"), member("site")] }, { nodes: 300, areas: [], members: [at("app", "src/b.ts", "sum"), at("site", "src/c.ts", "sum")] }] };
    const [first, second] = cloneFacts(two, records);
    const settled = [`fact.clone-classes.${first?.key ?? ""}`];
    expect(first?.key).toMatch(/^no-home\./u);
    for (const record of [proposalOf(settled), findingOf(settled)]) {
      expect(cloneFacts(two, [...records, record]).map((item) => item.key), record.kind).toEqual([second?.key]);
      expect(cloneFacts(two, [...records, { ...record, envelope: { retired_from: ATLAS_SOURCE_ID } }]), `retired ${record.kind}`).toHaveLength(2);
    }
    // A record of another kind with the same attribute settles nothing.
    expect(settledClones([{ ...proposalOf(settled), kind: "function" }]).size).toBe(0);
  });

  const copyRecord = (id: string, name: string, summary = ""): EntityRecord => ({ id: `function.acme.${id}`, kind: "function", attrs: { name, summary }, edges: [{ type: "holds-copy", to: "area.statistics" }, { type: "part-of", to: "repository.acme.app" }] });
  const classesOf = (...classes: readonly Atlas["classes"][number]["members"][]): Atlas => ({ ...atlas([]), classes: classes.map((members) => ({ nodes: 300, areas: [], members })) });

  it("gives no row for a known copy: the record names its folder, or its file and its function", () => {
    const forked = classesOf([at("rigor", "src/median.ts", "median"), at("app", "tools/rigor/src/median.ts", "median")]);
    expect(cloneFacts(forked, records)).toHaveLength(1);
    expect(cloneFacts(forked, [...records, copyRecord("fork", "the statistics of tools/rigor")])).toEqual([]);
    expect(cloneFacts(forked, [...records, copyRecord("file", "median of the app", "A copy in tools/rigor/src/median.ts.")])).toEqual([]);
    // A record of another function of the file, of another folder, or of an old state covers nothing.
    expect(cloneFacts(forked, [...records, copyRecord("other", "mean of tools/rigor/src/median.ts")])).toHaveLength(1);
    expect(cloneFacts(forked, [...records, copyRecord("near", "the statistics of tools/rig")])).toHaveLength(1);
    expect(cloneFacts(forked, [...records, { ...copyRecord("old", "the statistics of tools/rigor"), envelope: { retired_from: "source.hand" } }])).toHaveLength(1);
  });

  it("asks each other repository for a move when a record of a known copy names the home of the class", () => {
    const three = classesOf([at("rigor", "src/median.ts", "median"), at("app", "tools/rigor/src/median.ts", "median"), at("site", "lib/median.ts", "median")]);
    const rows = cloneFacts(three, [...records, copyRecord("fork", "the statistics of tools/rigor")]);
    expect(rows.map((item) => item.facts)).toMatchObject([{ homed: true, home: "acme/rigor", repository: "acme/site", places: "`median` at `lib/median.ts:1` of acme/site" }]);
  });

  it("gives one row for the functions of files that move together", () => {
    const unit = [
      [at("app", "scripts/walk.ts", "walk"), at("site", "bench/walk.ts", "walk"), at("rigor", "ci/walk.ts", "walk")],
      [at("app", "scripts/walk.ts", "cut", 9), at("site", "bench/walk.ts", "cut", 12)],
      [at("app", "scripts/plan.ts", "main"), at("site", "bench/plan.ts", "main"), at("rigor", "ci/plan.ts", "main")],
    ] as const;
    const apart = [at("app", "scripts/other.ts", "sum"), at("site", "bench/total.ts", "sum")];
    const rows = cloneFacts(classesOf(...unit, apart), records);
    expect(rows).toHaveLength(2);
    const joined = rows.find((item) => String(item.facts["name"]).includes("walk"));
    expect(joined?.facts).toMatchObject({ name: "cut, main and walk", nodes: 900, copies: 8, homed: false, repositories: "acme/app, acme/rigor and acme/site" });
    expect(joined?.facts["places"]).toBe("`scripts/plan.ts` of acme/app, `scripts/walk.ts` of acme/app, `ci/plan.ts` of acme/rigor, `ci/walk.ts` of acme/rigor, `bench/plan.ts` of acme/site and `bench/walk.ts` of acme/site");
    // The order of the atlas does not change the rows.
    expect(new Set(cloneFacts(classesOf(apart, ...[...unit].reverse()), records).map((item) => item.key))).toEqual(new Set(rows.map((item) => item.key)));
    // One decision closes the full row, also its files that have no function with the settled one.
    expect(cloneFacts(classesOf(...unit, apart), [...records, findingOf([`fact.clone-classes.${joined?.key ?? ""}`])]).map((item) => item.facts["name"])).toEqual(["sum"]);
  });

  it("does not join two files of one folder that only two repositories have, and a settled function removes its file only", () => {
    const walk = [at("app", "src/walk.ts", "walk"), at("site", "src/walk.ts", "walk")];
    const cut = [at("app", "src/walk.ts", "cut", 9), at("site", "src/walk.ts", "cut", 12)];
    const retry = [at("app", "src/retry.ts", "retry"), at("site", "src/retry.ts", "retry")];
    const [alone] = cloneFacts(classesOf(walk), records);
    expect(cloneFacts(classesOf(walk, cut, retry), records).map((item) => item.facts["name"]).sort()).toEqual(["cut and walk", "retry"]);
    const rest = cloneFacts(classesOf(walk, cut, retry), [...records, findingOf([`fact.clone-classes.${alone?.key ?? ""}`])]);
    expect(rest.map((item) => item.facts["name"])).toEqual(["retry"]);
  });

  it("takes no home from the record of a folder when the home has no copy of the function", () => {
    const helper = classesOf([at("app", "tools/lint/src/cli.ts", "parseArgs"), at("site", "scripts/a.ts", "parseArgs"), at("other", "scripts/b.ts", "parseArgs")]);
    const four: Atlas = { ...helper, repositories: ["rigor", "app", "site", "other"].map((repo) => ({ repo, owner: "acme", commit: "a".repeat(40) })) };
    const all = [...records, repository("acme", "other")];
    const folder = copyRecord("lint", "the statistics of tools/lint");
    expect(cloneFacts(four, [...all, folder]).map((item) => item.facts)).toMatchObject([{ homed: false, name: "parseArgs", copies: 3 }]);
    // A record that names the function gives its home. When a record names each copy, no copy is open.
    const named = cloneFacts(four, [...all, folder, copyRecord("args", "parseArgs of tools/lint/src/cli.ts")]);
    expect(named.map((item) => [item.facts["homed"], item.facts["repository"]])).toEqual([[true, "acme/other"], [true, "acme/site"]]);
    const inSite: EntityRecord = { ...copyRecord("site", "the statistics of tools/args"), edges: [{ type: "holds-copy", to: "area.statistics" }, { type: "part-of", to: "repository.acme.site" }] };
    const two = classesOf([at("app", "tools/lint/src/cli.ts", "parseArgs"), at("site", "tools/args/a.ts", "parseArgs")]);
    expect(cloneFacts(two, [...records, folder, inSite])).toEqual([]);
  });

  it("gives a row for a copy of one area in the folder of a known copy of another area", () => {
    const both = classesOf([at("rigor", "src/median.ts", "median"), at("app", "tools/lint/src/median.ts", "median")]);
    const known: EntityRecord = { ...copyRecord("lint", "the linter of tools/lint"), edges: [{ type: "holds-copy", to: "area.prose" }, { type: "part-of", to: "repository.acme.app" }] };
    const homed = { ...both, classes: both.classes.map((found) => ({ ...found, areas: ["statistics"] })) };
    expect(cloneFacts(homed, [...records, known]).map((item) => item.facts)).toMatchObject([{ homed: true, areaTitle: "Statistics", repository: "acme/app" }]);
    expect(cloneFacts(homed, [...records, copyRecord("fork", "the statistics of tools/lint")])).toEqual([]);
  });

  it("gives the 2 rows of round 2 of the review for the 38 classes of 2026-12-25", () => {
    const input = JSON.parse(readFileSync(join(repositoryRoot, "packages/ontology/test/clone-classes-2026-12-25.json"), "utf8")) as { readonly atlas: Atlas; readonly records: readonly EntityRecord[] };
    const review = JSON.parse(readFileSync(join(repositoryRoot, "packages/gates/data/kind-reviews/clone-classes-2.json"), "utf8")) as { readonly set: { readonly sha256: string }; readonly population: readonly string[] };
    expect(input.atlas.classes).toHaveLength(38);
    const rows = cloneFacts(input.atlas, input.records);
    expect(rows.map((item) => item.key).sort()).toEqual(review.population);
    expect(factSetRecord({ name: "clone-classes", title: "T", sources: ["source.codeatlas"], rows }).attrs["sha256"]).toBe(review.set.sha256);
  });

  it("gives the 7 rows of round 3 of the review from the atlas of 2026-12-29", () => {
    const input = JSON.parse(readFileSync(join(repositoryRoot, "packages/ontology/test/clone-classes-2026-12-29.json"), "utf8")) as { readonly atlas: Atlas; readonly records: readonly EntityRecord[] };
    const review = JSON.parse(readFileSync(join(repositoryRoot, "packages/gates/data/kind-reviews/clone-classes-3.json"), "utf8")) as { readonly set: { readonly sha256: string }; readonly population: readonly string[] };
    const rows = cloneFacts(input.atlas, input.records);
    expect(rows.map((item) => item.key).sort()).toEqual(review.population);
    expect(factSetRecord({ name: "clone-classes", title: "T", sources: ["source.codeatlas"], rows }).attrs["sha256"]).toBe(review.set.sha256);
  });

  it("gives no row for the copies of one repository that a finding settles, and settles the full row of files that go together", () => {
    const two = classesOf([at("app", "src/a.ts", "walk"), at("app", "src/b.ts", "walk")], [at("app", "src/a.ts", "cut"), at("app", "src/b.ts", "cut")], [at("app", "src/c.ts", "row"), at("app", "src/d.ts", "row")]);
    const keys = cloneFacts(two, records).map((item) => item.key);
    expect(keys).toHaveLength(2);
    const settled = findingOf([`fact.clone-classes.${keys[0] ?? ""}`]);
    expect(cloneFacts(two, [...records, settled]).map((item) => item.key)).toEqual(keys.slice(1));
    expect(checkOntology(ontologyOf([...records, settled]))).toEqual([]);
  });

  it("has each function of a class with no home in one row only, in each order of the atlas", () => {
    const rng = random("clone-units");
    for (let index = 0; index < CASES; index += 1) {
      const classes = Array.from({ length: rng.int(1, 8) }, (_, place) =>
        ["app", "site", "rigor"].slice(rng.int(0, 1)).map((repo) => at(repo, `d${String(rng.int(0, 2))}/f${String(rng.int(0, 2))}.ts`, `fn${String(place)}`)),
      );
      const rows = cloneFacts(classesOf(...classes), records);
      const names = rows.flatMap((item) => String(item.facts["name"]).split(/, | and /u));
      const shown = rows.every((item) => !String(item.facts["name"]).includes(" more"));
      if (shown) expect([...names].sort()).toEqual(classes.map((_, place) => `fn${String(place)}`));
      expect(rows.reduce((sum, item) => sum + Number(item.facts["nodes"]), 0)).toBe(300 * classes.length);
      const byKey = (items: readonly FactRow[]): readonly FactRow[] => [...items].sort((x, y) => (x.key < y.key ? -1 : 1));
      expect(byKey(cloneFacts(classesOf(...[...classes].reverse()), records))).toEqual(byKey(rows));
    }
  });

  it("gives one row, with the repository as its home, for one function in two files of one repository", () => {
    const rows = cloneFacts(classesOf([at("app", "src/a.ts", "walk", 4), at("app", "test/b.ts", "walk", 9)]), records);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.key).toMatch(/^one-repository\.walk-[0-9a-f]{8}$/u);
    expect(rows[0]?.facts).toEqual({ name: "walk", nodes: 300, copies: 2, places: "`walk` at `src/a.ts:4` of acme/app and `walk` at `test/b.ts:9` of acme/app", homed: true, home: "acme/app", repository: "acme/app" });
    // A record that names each copy tells that the copies stay.
    expect(cloneFacts(classesOf([at("app", "src/a.ts", "walk"), at("app", "test/b.ts", "walk")]), [...records, copyRecord("walk", "walk of src/a.ts", "A copy in test/b.ts.")])).toEqual([]);
    // Two declarations with one shape have different names. They are not copies.
    expect(cloneFacts(classesOf([at("app", "src/a.ts", "users"), at("app", "src/b.ts", "orders")]), records)).toEqual([]);
    expect(cloneFacts(classesOf([at("app", "src/a.ts", "<anonymous>"), at("app", "src/b.ts", "<anonymous>")]), records)).toEqual([]);
    expect(cloneFacts(classesOf([at("app", "src/a.ts", "walk"), at("app", "src/b.ts", "walk")]), records, 301)).toEqual([]);
  });

  it("joins the classes of one repository that have the same two files or the same name, in each order of the atlas", () => {
    const rng = random("clone-units-of-one-repository");
    for (let index = 0; index < CASES; index += 1) {
      const classes = Array.from({ length: rng.int(1, 7) }, () => {
        const [repo, name, first] = [["app", "site"][rng.int(0, 1)] ?? "", `fn${String(rng.int(0, 3))}`, rng.int(0, 4)];
        return [at(repo, `src/f${String(first)}.ts`, name), at(repo, `src/f${String(first + 1)}.ts`, name)];
      });
      const rows = cloneFacts(classesOf(...classes), records);
      expect(rows.reduce((sum, item) => sum + Number(item.facts["nodes"]), 0)).toBe(300 * classes.length);
      // A name of a repository is in one row only, and a pair of files too.
      const places = rows.map((item) => String(item.facts["repository"]));
      const names = rows.flatMap((item, place) => String(item.facts["name"]).split(/, | and /u).map((name) => `${places[place] ?? ""} ${name}`));
      expect(new Set(names).size).toBe(names.length);
      const pairs = new Map(classes.map(([a, b]) => [`${a?.repo ?? ""} ${a?.file ?? ""} ${b?.file ?? ""}`, new Set<string>()]));
      for (const [a, b] of classes) pairs.get(`${a?.repo ?? ""} ${a?.file ?? ""} ${b?.file ?? ""}`)?.add(`acme/${a?.repo ?? ""} ${a?.name ?? ""}`);
      for (const together of pairs.values()) expect(rows.filter((item, place) => String(item.facts["name"]).split(/, | and /u).some((name) => together.has(`${places[place] ?? ""} ${name}`)))).toHaveLength(1);
      const sorted = (items: readonly FactRow[]): readonly string[] => items.map((item) => JSON.stringify(item)).sort();
      expect(sorted(cloneFacts(classesOf(...[...classes].reverse()), records))).toEqual(sorted(rows));
    }
  });

  it("reads an atlas of 32 MiB, the size limit, in a heap of 192 MB, and refuses one more character", () => {
    const run = (extra: string): unknown => {
      const child = spawnSync(process.execPath, ["--max-old-space-size=192", join(import.meta.dirname, "atlas-memory.fixture.ts"), extra], { encoding: "utf8" });
      expect(child.status, child.stderr).toBe(0);
      return JSON.parse(child.stdout);
    };
    expect(run("0")).toEqual({ characters: 32 * 1024 * 1024, classes: 104_670, read: 104_670, rows: 20 });
    expect(run("1")).toMatchObject({ read: "The atlas has more than 33554432 characters.", rows: 0 });
  });

  it("gives no row for a class with no home in which no function has a name", () => {
    expect(cloneFacts(classesOf([at("app", "src/a.tsx", "<anonymous>"), at("site", "src/b.tsx", "<anonymous>")]), records)).toEqual([]);
    expect(cloneFacts(classesOf([at("app", "src/a.tsx", "<anonymous>"), at("site", "src/b.tsx", "row")]), records)).toHaveLength(1);
  });

  it("removes a settled row from the written set with no read of the atlas, and keeps the time of the last read", () => {
    const old = factSetRecord({ ...cloneFactSet(atlas([], member("app"), member("site")), records, "2026-12-20T00:00:00Z") });
    const key = (readFactRows(old) as readonly FactRow[])[0]?.key ?? "";
    const next = unsettledCloneSet(old, [...records, findingOf([`fact.clone-classes.${key}`])]);
    expect(next).toMatchObject({ rows: [], observedAt: "2026-12-20T00:00:00Z" });
    expect(nextFactSet(old, unsettledCloneSet(old, records) as FactSetInput)).toBe(old);
    expect(unsettledCloneSet({ ...old, attrs: { ...old.attrs, sha256: "0".repeat(64) } }, records)).toContain("The rows have the hash");
  });
});

describe("the check of a record that settles a class", () => {
  const id = ["fact.clone-classes.no-home.median-12345678"];
  const messages = (...more: readonly EntityRecord[]): readonly string[] => checkOntology(ontologyOf([...records, ...more])).map((problem) => problem.message);

  it("passes a proposal with a home of the map, and a finding that refutes the claim one-home", () => {
    expect(messages(proposalOf(id), findingOf(id))).toEqual([]);
  });

  it("refuses the home canon, a row of another set, and a class with a home", () => {
    const canon = repository("metrograph-labs", "canon");
    expect(messages(canon, proposalOf(id, "metrograph-labs/canon")).join()).toContain("its home is the repository that gets the code");
    expect(messages(proposalOf(["fact.computation-ranges.a"])).join()).toContain("must match pattern");
    expect(messages(proposalOf(["fact.clone-classes.homed.median-12345678.acme.app"])).join()).toContain("must match pattern");
    expect(messages(proposalOf(["fact.clone-classes.one-repository.median-12345678"])).join()).toContain("must match pattern");
  });

  it("refuses a finding whose claim, result and settles do not agree", () => {
    for (const change of [{ result: "confirmed" }, { claim: "holds-copy" }]) {
      const finding = findingOf(id);
      expect(messages({ ...finding, attrs: { ...finding.attrs, ...change } }).join(), JSON.stringify(change)).toContain("the claim one-home has the result refuted");
    }
    const { settles: _settles, ...rest } = findingOf(id).attrs;
    expect(messages({ ...findingOf(id), attrs: rest }).join()).toContain("the claim one-home has the result refuted");
  });
});

const REPORT = `# The public API of @acme/stats
#
## . (build/index.d.ts): names

LIMIT: build/index.d.ts#LIMIT
median: build/index.d.ts#median
type Row: build/index.d.ts#Row

## ./rank (build/rank.d.ts): names

median: build/index.d.ts#median
rank: build/rank.d.ts#rank

## build/index.d.ts: declarations

### build/index.d.ts#LIMIT

export declare const LIMIT = 3;
### build/index.d.ts#median

export declare function median(values: readonly number[]): number;
### build/rank.d.ts#rank

declare function rank<T>(values: readonly T[]): number[];
`;

describe("exportFacts", () => {
  it("reads the functions of an API report with their first entry", () => {
    expect(exportedFunctions(REPORT)).toEqual([
      { name: "median", package: "@acme/stats", entry: "@acme/stats" },
      { name: "rank", package: "@acme/stats", entry: "@acme/stats/rank" },
    ]);
    expect(exportedFunctions("median: x")).toEqual([]);
    // A function and an interface with one name are one part of the report, in the order of the source
    const merged = "# The public API of @acme/plan\n\n## . (build/index.d.ts): names\n\nPlan: .#Plan\n\n### .#Plan\nexport interface Plan {\n  run(): void;\n}\nexport declare function Plan(name: string): Plan;\n";
    expect(exportedFunctions(merged).map((item) => item.name)).toEqual(["Plan"]);
  });

  it("finds a constant with a function type and a name of another declaration, and no value, type, default or outside name", () => {
    const names = ["cmp", "pairs", "pick", "split", "table", "either", "list", "LIMIT", "renamed", "default", "outside"];
    const declarations = {
      cmp: "export declare const cmp: (a: Rational, b: Rational) => -1 | 0 | 1;",
      pairs: "declare const pairs: <T extends Record<string, () => void>>(\n  values: readonly T[],\n) => T[];",
      pick: "export declare const pick: (key: (row: Row) => string) => (row: Row) => string;",
      split: 'export declare const split: (separator: "(" | \'}\' | "\\"<") => string[];',
      table: "export declare const table: {\n  readonly run: (a: number) => number;\n};",
      either: "export declare const either: string | ((a: number) => number);",
      list: "export declare const list: ((a: number) => number)[];",
      LIMIT: "export declare const LIMIT = 3;",
      inner: "declare function inner(a: number): number;",
      whole: "export default function whole(): void;",
    };
    const target: Readonly<Record<string, string>> = { renamed: "a.d.ts#inner", default: "a.d.ts#inner", outside: "(external) other#outside" };
    const report = ["# The public API of @acme/stats", "", "## . (a.d.ts): names", "", ...names.map((name) => `${name}: ${target[name] ?? `a.d.ts#${name}`}`), "", "## a.d.ts: declarations", "", ...Object.entries(declarations).flatMap(([name, text]) => [`### a.d.ts#${name}`, "", text])].join("\n");
    expect(exportedFunctions(report).map((item) => item.name)).toEqual(["cmp", "pairs", "pick", "split", "renamed"]);
  });

  it("reads the report of this package, with functions that the package exports", () => {
    const own = exportedFunctions(readFileSync(join(import.meta.dirname, "../test/api/public-api.txt"), "utf8"));
    expect(own.map((item) => item.name)).toEqual(expect.arrayContaining(["targetsOf", "checkOntology"]));
    expect(new Set(own.map((item) => item.entry))).toContain("@mark1russell7/canon-ontology");
  });

  it("gives a row for a function that only an example test names", () => {
    // The test file comes before the report, as in the order of the paths.
    const names = (test: string): readonly unknown[] => exportFacts("acme/rigor", ["src/a.test.ts", "test/api/public-api.txt"], (path) => (path === "src/a.test.ts" ? test : REPORT)).map((item) => item.facts["name"]);
    expect(names(`expect(median([1])).toBe(1)`)).toEqual(["median", "rank"]);
    expect(names(`import fc from "fast-check"; median(x)`)).toEqual(["rank"]);
    expect(names(`import { arrays } from "@mark1russell7/rigor-testkit/arrays"; rank(x); median(x)`)).toEqual([]);
  });

  it("reads files of 192 MB in a heap of 48 MB, because it holds one file at a time", () => {
    const script = join(import.meta.dirname, "export-memory.fixture.ts");
    const run = spawnSync(process.execPath, ["--max-old-space-size=48", script], { encoding: "utf8" });
    expect(run.status, run.stderr).toBe(0);
    expect(JSON.parse(run.stdout)).toEqual({ files: 193, rows: 48 });
  });

  it("keeps the rows of a home with no clone, and removes the rows of a home with a new read", () => {
    const old = [row("a.median", { name: "median", repository: "acme/rigor" }), row("b.sort", { name: "sort", repository: "acme/app" })];
    expect(exportFactSet(new Map([["acme/rigor", []]]), old).rows.map((item) => item.key)).toEqual(["b.sort"]);
  });
});

describe("computationFacts", () => {
  const scope = (more: Partial<Scope>): Scope => ({ variable: "n", from: 1n, to: undefined, modulus: 1, residues: [0], ...more });

  it("gives ranges with no gap and no overlap from the first value to the last value", () => {
    const rng = random("canon-ranges");
    for (let i = 0; i < CASES; i++) {
      const from = rng.int(1, 1000);
      const to = from + rng.int(0, 5000);
      const step = rng.int(1, 700);
      const ranges = rangesOf({ from, to, step });
      expect(ranges[0]?.from).toBe(from);
      expect(ranges.at(-1)?.to).toBe(to);
      expect(ranges.every((range) => range.to >= range.from && range.to - range.from < step)).toBe(true);
      expect(ranges.slice(1).every((range, index) => range.from === (ranges[index]?.to ?? 0) + 1)).toBe(true);
    }
  });

  it("joins the classes of the results, and does not cover a range that a result has in part", () => {
    const even = scope({ modulus: 2, residues: [0] });
    const odd = scope({ modulus: 4, residues: [1, 3], to: 100n });
    expect(isCovered([even, odd], "n", 1, 100)).toBe(true);
    expect(isCovered([even, odd], "n", 1, 101)).toBe(false);
    expect(isCovered([even], "n", 1, 100)).toBe(false);
    expect(isCovered([even, odd], "m", 1, 100)).toBe(false);
    expect(isCovered([], "n", 1, 1)).toBe(false);
  });

  it("agrees with the test of each value for seeded scopes", () => {
    const rng = random("canon-covered");
    const seen = new Set<boolean>();
    for (let i = 0; i < CASES; i++) {
      const parts = Array.from({ length: rng.int(0, 5) }, () => {
        const modulus = rng.int(1, 6);
        const residues = Array.from({ length: modulus }, (_, residue) => residue).filter(() => rng.int(0, 2) === 0);
        return { modulus, residues: residues.length === 0 ? [0] : residues };
      });
      const each = Array.from({ length: 60 }, (_, index) => index + 1).every((value) => parts.some((item) => item.residues.includes(value % item.modulus)));
      seen.add(each);
      expect(isCovered(parts.map((item) => scope(item)), "n", 1, 60)).toBe(each);
    }
    expect(seen.size).toBe(2);
  });

  // The kind started with these plans. The ranges of the test have no public check here, so each one is open at first.
  const unknown = { to: 0, source: "https://example.com" };
  const FIRST_PLANS: readonly ComputationPlan[] = [
    { problem: "problem.formal-conjectures.erdos-problems-242.erdos-242", variable: "n", from: 3, to: 500_000_000, step: 10_000_000, known: unknown },
    { problem: "problem.formal-conjectures.wikipedia-sierpinski-egyptian-fraction-conjecture.sierpinski-egyptian-fraction-conjecture", variable: "n", from: 2, to: 500_000_000, step: 10_000_000, known: unknown },
  ];

  // The test names its results, so a later result of a contributor does not change it
  it("has no range that a result settles, and a result removes only the ranges that it settles", () => {
    const planned = FIRST_PLANS.flatMap((plan) => rangesOf(plan).map(({ from, to }) => `${plan.problem.split(".").slice(2).join(".")}.${plan.variable}-${String(from)}-${String(to)}`));
    const statements = new Set(FIRST_PLANS.map(({ problem }) => problem));
    const problems = base.records.map(({ record }) => record).filter(({ id }) => statements.has(id)).map((record) => ({ ...record, attrs: { ...record.attrs, status: "open" } }));
    const settledBy = (names: readonly string[]): readonly string[] => {
      const results = base.records.map(({ record }) => record).filter(({ id }) => names.includes(id.replace("result.mark1russell7.algebra.", "")));
      expect(results).toHaveLength(names.length);
      const open = new Set(computationFacts([...problems, ...results], FIRST_PLANS).map((item) => item.key));
      return planned.filter((key) => !open.has(key));
    };
    expect(planned).toHaveLength(100);
    expect(settledBy([])).toEqual([]);
    // The kind started with the four results of this list.
    const start = ["erdos-straus-cover-840", "erdos-straus-ledger-840-10000000", "sierpinski-cover-840", "sierpinski-ledger-840-10000000"];
    const first = ["erdos-problems-242.erdos-242.n-3-10000000", "wikipedia-sierpinski-egyptian-fraction-conjecture.sierpinski-egyptian-fraction-conjecture.n-2-10000000"];
    expect(settledBy(start)).toEqual(first);
    // A ledger of the open classes settles no range without the cover of the other classes.
    expect(settledBy(["erdos-straus-ledger-840-20000000"])).toEqual([]);
    expect(settledBy([...start, "erdos-straus-ledger-840-20000000"])).toEqual([first[0], "erdos-problems-242.erdos-242.n-10000001-20000000", first[1]]);
  });

  it("gives no range with a value that a public check has, and each row names the check", () => {
    const [plan] = FIRST_PLANS;
    if (plan === undefined) throw new Error("There is no plan.");
    const problems = base.records.map(({ record }) => record).filter(({ id }) => id === plan.problem).map((record) => ({ ...record, attrs: { ...record.attrs, status: "open" } }));
    const known = (to: number): readonly FactRow[] => computationFacts(problems, [{ ...plan, from: 1, to: 100, step: 10, known: { to, source: "https://example.com/check" } }]);
    expect(known(0)).toHaveLength(10);
    // The range from 21 to 30 has some known values and some new ones. Its new part becomes the first range.
    expect(known(25).map((item) => [item.facts["from"], item.facts["to"]])).toEqual([["26", "30"], ["31", "40"], ["41", "50"], ["51", "60"], ["61", "70"], ["71", "80"], ["81", "90"], ["91", "100"]]);
    expect(known(25)[0]?.facts).toMatchObject({ known: "n to 25", knownSource: "https://example.com/check" });
    expect(known(100)).toEqual([]);
  });

  it("has 150 ranges of 3 statements, each one after the public check of its statement and with exact ends", () => {
    const problems = base.records.map(({ record }) => record).filter(({ kind }) => kind === "problem").map((record) => ({ ...record, attrs: { ...record.attrs, status: "open" } }));
    const rows = computationFacts(problems);
    expect(rows).toHaveLength(150);
    expect(new Set(rows.map((item) => item.facts["problem"])).size).toBe(3);
    // The largest values of the public checks that the review of the kind found on 2026-12-28. See docs/KIND-REVIEWS.md.
    const least = new Map([["oeis-34693", 1e9], ["wikipedia-pollocks-conjecture", 4e10], ["wikipedia-grimm", 1e15]]);
    for (const item of rows) {
      const [, , source = ""] = String(item.facts["problem"]).split(".");
      expect(Number(item.facts["from"]), item.key).toBeGreaterThan(least.get(source) ?? Infinity);
      expect(Number.isSafeInteger(Number(item.facts["to"]))).toBe(true);
    }
  });

  it("has no plan for oeis-157237, because one odd number makes the statement false", () => {
    const value = 667_623_212_539_751n;
    // A number that fails the test of Fermat for one base is not a prime. Thus each number with no factor here is proven composite.
    const canBePrime = (n: bigint): boolean => n > 1n && [2n, 3n, 5n, 7n].every((a) => n % a === 0n ? n === a : modPow(a, n - 1n, n) === 1n);
    const ways = (sum: bigint): number => {
      let count = 0;
      for (let a = 2n; a < sum; a *= 2n) for (let b = 22n; a + b < sum; b *= 2n) if ((sum - a - b) % 6n === 1n && canBePrime(sum - a - b)) count += 1;
      return count;
    };
    expect(value % 2n).toBe(1n);
    expect(ways(value)).toBe(0);
    expect(ways(value + 2n)).toBeGreaterThan(0);
    expect(COMPUTATION_PLANS.some(({ problem }) => problem.includes("oeis-157237"))).toBe(false);
  });

  it("gives the rows of the fact set of the repository", () => {
    const file = base.records.find(({ record }) => record.id === "fact-set.computation-ranges")?.record;
    const rows = [...computationFacts(base.records.map(({ record }) => record))].sort((a, b) => (a.key < b.key ? -1 : 1));
    expect(file?.attrs["rows"]).toEqual(rows);
  });
});

describe("cutFactSet", () => {
  const three = set(["a", "b", "c"].map((key) => row(key, { name: key })));

  it("keeps the first rows with their hash, so the set has no problem", () => {
    const cut = cutFactSet(three, 2);
    expect((cut.attrs["rows"] as readonly FactRow[]).map(({ key }) => key)).toEqual(["a", "b"]);
    expect(cut.attrs["sha256"]).not.toBe(three.attrs["sha256"]);
    expect(factSetProblems(cut)).toEqual([]);
    expect(cut.attrs["title"]).toBe("A thing");
  });

  it("gives a small set and a record of another kind as they are, and refuses a set with a bad row", () => {
    expect(cutFactSet(three, 3)).toBe(three);
    const other = { id: "area.a", kind: "area", attrs: { rows: [1, 2, 3] } };
    expect(cutFactSet(other, 1)).toBe(other);
    expect(() => cutFactSet({ ...three, attrs: { ...three.attrs, rows: [{ key: "A key" }] } }, 1)).toThrow("fact-set.things");
  });
});

describe("the drafts of the kinds", () => {
  const atlas: Atlas = {
    repositories: ["rigor", "app", "site"].map((repo) => ({ repo, owner: "acme", commit: "a".repeat(40) })),
    rows: [],
    classes: [
      { nodes: 300, areas: ["statistics"], members: [{ repo: "rigor", file: "a.ts", line: 1, name: "median" }, { repo: "app", file: "b.ts", line: 2, name: "median" }] },
      { nodes: 500, areas: [], members: [{ repo: "site", file: "a.ts", line: 1, name: "<anonymous>" }, { repo: "app", file: "b.ts", line: 9, name: "row" }] },
      { nodes: 400, areas: [], members: [{ repo: "site", file: "c.ts", line: 1, name: "walk" }, { repo: "site", file: "d.ts", line: 9, name: "walk" }] },
    ],
  };
  const inputs: Readonly<Record<string, readonly FactRow[]>> = {
    "clone-classes": cloneFacts(atlas, records),
    "property-tests": exportFacts("acme/rigor", ["public-api.txt"], () => REPORT),
    "computation-ranges": computationFacts(base.records.map(({ record }) => record)),
  };

  it.each(Object.keys(KIND_DRAFTS))("%s gives a valid target at each row, with one key of work each, and passes the check", (name) => {
    const kind = kindRecordOf(name, "Octocat");
    const rows = inputs[name] ?? [];
    expect(kind).toBeDefined();
    expect(rows.length).toBeGreaterThan(0);
    if (kind === undefined) return;
    const facts = factSetRecord({ name: String(kind.attrs["subject"]).slice("fact-set.".length), title: "Rows", sources: [ATLAS_SOURCE_ID], rows });
    const canon = repository("metrograph-labs", "canon");
    const { targets, failures } = kindTargetsOf(ontologyOf([...records, canon, facts, kind]), { ignoreTrials: true });
    expect(failures).toEqual([]);
    expect(targets).toHaveLength(rows.length);
    expect(targets.every((target) => target.attrs.claimable)).toBe(true);
    expect(new Set(targets.map((target) => JSON.stringify([target.attrs.home, target.attrs.acceptance]))).size).toBe(rows.length);
    expect(checkOntology(ontologyOf([...records, canon, facts, kind]))).toEqual([]);
    const live = trialRecord({ kind: kind.id, programHash: programHashOf(kind), started: "2026-12-01", state: "live", reason: "The test gives the state.", samples: [] });
    expect(targetsOf(ontologyOf([...records, canon, facts, kind, live])).filter((target) => target.attrs.gap === "kind")).toHaveLength(rows.length);
  });
});

describe("the kinds of the repository", () => {
  const kinds = base.records.map(({ record }) => record).filter((record) => record.kind === "target-kind" && String(record.attrs["subject"]).startsWith(`${FACT_SET_KIND}.`));

  it.each(Object.keys(KIND_DRAFTS))("the record of %s is its draft", (name) => {
    const record = kinds.find(({ id }) => id.endsWith(`.${name}`));
    expect(record).toEqual(kindRecordOf(name, String(record?.attrs["proposer"])));
  });

  it("gives one target for each row of each fact set, with the source and the hash of the rows", () => {
    const { targets, failures } = kindTargetsOf(base, { ignoreTrials: true });
    expect(failures).toEqual([]);
    for (const kind of kinds) {
      const facts = base.records.find(({ record }) => record.id === kind.attrs["subject"])?.record;
      if (facts === undefined) throw new Error(`${kind.id} has no fact set.`);
      expect(factSetProblems(facts)).toEqual([]);
      const rows = readFactRows(facts);
      const own = targets.filter((target) => target.id.startsWith(`target.kind.${kind.id.slice("target-kind.".length)}.`));
      expect(new Set(own.map((target) => target.id)).size).toBe(rows.length);
    }
  });
});

describe("the command facts", () => {
  /** A fetch of the import: one owner with the repositories `one` and `two`, an atlas with one class in the two, and no answer for each other URL. */
  const fetch: UrlFetch = (urls) => {
    const names = ["one", "two"];
    const copy = (repo: string): object => ({ repo, file: "src/a.ts", line: 1, name: "median", test: false });
    const texts = (url: string): string | undefined => {
      const page = /^https:\/\/api\.github\.com\/users\/([^/]+)\/repos.*page=1$/u.exec(url);
      if (page !== null) return JSON.stringify(page[1] === "mark1russell7" ? names.map((name) => ({ name, owner: { login: page[1] }, html_url: `https://github.com/mark1russell7/${name}`, private: false, default_branch: "main" })) : []);
      if (url !== ATLAS_URL) return undefined;
      return JSON.stringify({ schema: ATLAS_SCHEMA, repos: names.map((repo) => ({ repo, owner: "mark1russell7", commit: "a".repeat(40) })), homed: [], classes: [{ nodes: 300, homes: [], members: names.map(copy) }] });
    };
    return new Map(urls.map((url) => {
      const text = texts(url);
      return [url, text === undefined ? { error: "HTTP 404" } : { text }];
    }));
  };

  /** This function gives a folder with the schemas and the records, and a function that runs the command line there. */
  function workspace(own: readonly EntityRecord[]): { readonly root: string; readonly run: (...args: readonly string[]) => Promise<{ readonly code: number; readonly out: string }> } {
    const root = mkdtempSync(join(tmpdir(), "canon-facts-"));
    onTestFinished(() => {
      rmSync(root, { recursive: true, force: true });
    });
    cpSync(join(repositoryRoot, "schema"), join(root, "schema"), { recursive: true });
    for (const record of own) {
      const path = join(root, pathOfId(record.id));
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, JSON.stringify(record));
    }
    return {
      root,
      run: async (...args) => {
        let out = "";
        const sink = { write: (part: string) => (out += part) };
        const code = await runCli([...args, "--root", root], createPrinter({ out: sink, err: sink }), root, { now: () => Date.UTC(2026, 11, 22), fetch });
        return { code, out };
      },
    };
  }

  it("writes the exports of each clone, warns for a home with no clone, and shows the sets", async () => {
    const conjectures = base.records.find(({ record }) => record.id === "source.formal-conjectures")?.record;
    const { root, run } = workspace([...records, ...(conjectures === undefined ? [] : [conjectures]), repository("acme", "files", ["statistics"])]);
    expect((await run("facts", "--homes")).out).toBe("acme/files\nacme/rigor\n");
    const clones = join(root, "clones");
    mkdirSync(join(clones, "acme/rigor/test"), { recursive: true });
    writeFileSync(join(clones, "acme/rigor/test/public-api.txt"), REPORT);
    writeFileSync(join(clones, "acme/rigor/test/median.property.ts"), `import fc from "fast-check"; median([]);`);
    const write = await run("facts", "--write", "--exports", clones);
    expect(write.out).toContain("no clone of acme/files");
    expect(write.code).toBe(0);
    const file = JSON.parse(readFileSync(join(root, "ontology/fact-set/exports-without-property.json"), "utf8")) as EntityRecord;
    expect((file.attrs["rows"] as readonly FactRow[]).map((item) => item.key)).toEqual(["acme-stats.rank"]);
    expect((await run("facts")).out).toContain("fact-set.exports-without-property");
    // A second write with the same clones changes no file.
    expect((await run("facts", "--write", "--exports", clones)).out).not.toContain("write ontology");
  });

  it("refuses a folder with no clone, and a draft with no login or with an unknown name", async () => {
    const { root, run } = workspace(records);
    expect((await run("facts", "--write", "--exports", join(root, "nothing"))).code).toBe(1);
    expect((await run("facts", "--write", "--exports")).code).toBe(2);
    expect((await run("kinds", "--draft", "clone-classes")).code).toBe(2);
    expect((await run("kinds", "--draft", "nothing", "--proposer", "octocat")).out).toContain("clone-classes, property-tests, computation-ranges");
    const draft = await run("kinds", "--draft", "property-tests", "--proposer", "Octocat");
    expect((JSON.parse(draft.out) as EntityRecord).id).toBe("target-kind.octocat.property-tests");
  });

  it("gives a draft while its file is empty, as the redirect of a shell makes it", async () => {
    const { root, run } = workspace(records);
    mkdirSync(join(root, "ontology/target-kind"), { recursive: true });
    writeFileSync(join(root, "ontology/target-kind/octocat.property-tests.json"), "");
    expect((await run("check")).code).not.toBe(0);
    const draft = await run("kinds", "--draft", "property-tests", "--proposer", "octocat");
    expect((JSON.parse(draft.out) as EntityRecord).kind).toBe("target-kind");
  });

  it("keeps a settled class out of the set at the next import", async () => {
    const { root, run } = workspace([]);
    const keys = (): readonly string[] => {
      const file = JSON.parse(readFileSync(join(root, "ontology/fact-set/clone-classes.json"), "utf8")) as EntityRecord;
      return (file.attrs["rows"] as readonly FactRow[]).map((item) => item.key);
    };
    expect((await run("import")).code).toBe(0);
    const [key] = keys();
    expect(key).toMatch(/^no-home\.median-/u);
    const finding = findingOf([`fact.clone-classes.${key ?? ""}`]);
    mkdirSync(join(root, "ontology/finding"), { recursive: true });
    writeFileSync(join(root, pathOfId(finding.id)), JSON.stringify(finding));
    expect((await run("import")).code).toBe(0);
    expect(keys()).toEqual([]);
  });

  it("removes the row of a class when the pull request adds its proposal, so its target closes", async () => {
    const clones = factSetRecord({ name: "clone-classes", title: "Classes", sources: [ATLAS_SOURCE_ID], rows: [row("no-home.median-12345678", { name: "median" }), row("no-home.sum-12345678", { name: "sum" })] });
    const conjectures = base.records.find(({ record }) => record.id === "source.formal-conjectures")?.record;
    const { root, run } = workspace([...records, ...(conjectures === undefined ? [] : [conjectures]), clones, proposalOf(["fact.clone-classes.no-home.median-12345678"])]);
    const write = await run("facts", "--write");
    expect(write.out).toContain("fact-set.clone-classes has 1 rows.");
    const file = JSON.parse(readFileSync(join(root, "ontology/fact-set/clone-classes.json"), "utf8")) as EntityRecord;
    expect((file.attrs["rows"] as readonly FactRow[]).map((item) => item.key)).toEqual(["no-home.sum-12345678"]);
    expect((await run("facts", "--write")).out).not.toContain("write ontology");
  });
});
