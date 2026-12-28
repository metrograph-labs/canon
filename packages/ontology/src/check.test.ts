import { describe, expect, it } from "vitest";
import { checkGrammar, checkOntology } from "./check.ts";
import { findRoot } from "./cli.ts";
import { closedRecord } from "./closed.ts";
import { pathOfId } from "./ids.ts";
import { readOntology } from "./load.ts";
import type { EdgeRecord, EntityRecord, Envelope, Ontology } from "./types.ts";

const base = readOntology(findRoot(import.meta.dirname) ?? ".");

/** This function gives an ontology with the grammar of the repository and the records `records` only. */
function ontologyOf(records: readonly EntityRecord[], paths: Readonly<Record<string, string>> = {}): Ontology {
  return { ...base, records: records.map((record) => ({ path: paths[record.id] ?? pathOfId(record.id), record })) };
}

const source: EntityRecord = { id: "source.map", kind: "source", attrs: { title: "The map", url: "https://example.org/map" } };
const area: EntityRecord = { id: "area.statistics", kind: "area", attrs: { title: "Statistics", covers: "quantiles" }, envelope: { source_ids: ["source.map"] } };

function repository(name: string, edges: readonly EdgeRecord[] = []): EntityRecord {
  return { id: `repository.acme.${name}`, kind: "repository", attrs: { owner: "acme", name, url: `https://github.com/acme/${name}`, exists: true }, edges };
}

const homeOf = (state = "published"): EdgeRecord => ({ type: "home-of", to: "area.statistics", qualifiers: { state } });

/** A result record about `about`, with the fields that the grammar needs and the scope `scope`. */
function resultAbout(name: string, about: readonly string[], scope?: unknown, envelope?: Envelope, attrs: Readonly<Record<string, unknown>> = {}): EntityRecord {
  return {
    id: `result.acme.${name}`,
    kind: "result",
    attrs: {
      summary: `The result ${name}.`,
      ...(scope === undefined ? {} : { scope }),
      repository: "acme/rigor",
      commit: "0".repeat(40),
      runtime: "node-26",
      run: ["node", "main.js"],
      limitSeconds: 60,
      output: { sha256: "0".repeat(64), bytes: 1 },
      check: ["node", "check.js", JSON.stringify(scope ?? {})],
      ...attrs,
    },
    ...(envelope === undefined ? {} : { envelope }),
    edges: about.map((to) => ({ type: "about", to })),
  };
}

function problemWith(scope?: unknown): EntityRecord {
  return { id: "problem.acme.cover", kind: "problem", attrs: { title: "a cover", statement: "Cover each n.", status: "open", ...(scope === undefined ? {} : { scope }) } };
}

/** This function gives the paths and the texts of the problems of a set of records. */
function problemsOf(records: readonly EntityRecord[], paths?: Readonly<Record<string, string>>): readonly string[] {
  return checkOntology(ontologyOf(records, paths)).map((problem) => `${problem.path}: ${problem.message}`);
}

describe("checkOntology", () => {
  it("finds no problem in a valid set of records", () => {
    expect(problemsOf([source, area, repository("rigor", [homeOf()])])).toEqual([]);
  });

  it("finds no problem in the grammar of the repository", () => {
    expect(checkOntology({ ...base, records: [] })).toEqual([]);
  });

  // The compile of the schemas is the largest part of a check, so a second check of one grammar does not repeat it
  it("compiles the validators of one grammar one time, and gives its problems to each check", () => {
    expect(checkGrammar({ ...base, records: [] }, [])).toBe(checkGrammar(base, []));
    expect(checkGrammar({ ...base, recordSchema: { ...base.recordSchema } }, [])).not.toBe(checkGrammar(base, []));
    const [kind] = base.grammar.kinds;
    if (kind === undefined) throw new Error("The grammar has no kind.");
    const twice: Ontology = { ...base, grammar: { ...base.grammar, kinds: [...base.grammar.kinds, kind] }, records: [] };
    const problem = { path: "schema/grammar.json", message: `The kind ${kind.name} comes more than one time.` };
    expect(checkOntology(twice)).toEqual([problem]);
    expect(checkOntology(twice)).toEqual([problem]);
  });

  it("refuses a kind that the grammar does not have", () => {
    expect(problemsOf([{ id: "widget.one", kind: "widget", attrs: {} }]).join("\n")).toMatch(/widget/);
  });

  it("refuses an attribute that the kind does not have", () => {
    const problems = problemsOf([source, { ...area, attrs: { ...area.attrs, colour: "red" } }]);
    expect(problems.join("\n")).toMatch(/colour/);
  });

  it("refuses a relation to a record that does not exist", () => {
    expect(problemsOf([repository("rigor", [{ type: "home-of", to: "area.nothing", qualifiers: { state: "published" } }])]).length).toBeGreaterThan(0);
  });

  it("refuses a relation from a kind that the relation does not allow", () => {
    const problems = problemsOf([source, { ...area, edges: [{ type: "home-of", to: "area.statistics", qualifiers: { state: "published" } }] }]);
    expect(problems.join("\n")).toMatch(/home-of/);
  });

  it("refuses a qualifier value that the relation does not allow", () => {
    expect(problemsOf([source, area, repository("rigor", [homeOf("lost")])]).length).toBeGreaterThan(0);
  });

  it("refuses two homes of one area, because the key of home-of is its area", () => {
    const problems = problemsOf([source, area, repository("rigor", [homeOf()]), repository("math", [homeOf()])]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/same to/);
  });

  it("accepts two homes of one area when one of them is superseded", () => {
    const old = repository("math", [{ ...homeOf(), envelope: { superseded_by: "repository.acme.rigor" } }]);
    expect(problemsOf([source, area, repository("rigor", [homeOf()]), old])).toEqual([]);
  });

  it("refuses a record in a file whose path is not the path of its id", () => {
    const problems = problemsOf([source, area], { "area.statistics": "ontology/area/other.json" });
    expect(problems.join("\n")).toMatch(/ontology\/area\/other\.json/);
  });

  it("refuses a source id that is not a record of kind source", () => {
    expect(problemsOf([{ ...area, envelope: { source_ids: ["area.statistics"] } }]).length).toBeGreaterThan(0);
  });

  it("refuses a record that is both superseded and retired", () => {
    const both = { ...area, envelope: { source_ids: ["source.map"], superseded_by: "source.map", retired_from: "source.map" } };
    expect(problemsOf([source, both]).length).toBeGreaterThan(0);
  });

  it("refuses a valid_from after the valid_to, and compares the instants of two offsets", () => {
    const at = (valid_from: string, valid_to: string): EntityRecord => ({ ...area, envelope: { source_ids: ["source.map"], valid_from, valid_to } });
    expect(problemsOf([source, at("2026-02-01T00:00:00Z", "2026-01-01T00:00:00Z")]).join("\n")).toMatch(/valid_from .* is after valid_to/);
    expect(problemsOf([source, at("2026-01-01T00:00:00Z", "2026-01-01T00:00:00Z")])).toEqual([]);
    // 01:00 at the offset +02:00 is 23:00 of the day before: the time comes before the valid_to
    expect(problemsOf([source, at("2026-01-01T01:00:00+02:00", "2026-01-01T00:00:00Z")])).toEqual([]);
    const edge = { ...homeOf(), envelope: { valid_from: "2026-02-01T00:00:00Z", valid_to: "2026-01-01T00:00:00Z" } };
    expect(problemsOf([source, area, repository("rigor", [edge])]).join("\n")).toMatch(/envelope: valid_from/);
  });

  it("refuses a planned function with no size and no acceptance", () => {
    const planned: EntityRecord = { id: "function.acme.rigor.median", kind: "function", attrs: { name: "median", summary: "The median.", state: "planned" } };
    expect(problemsOf([planned]).join("\n")).toMatch(/size|acceptance/);
  });

  it("refuses an id that does not start with its kind", () => {
    expect(problemsOf([{ ...source, id: "area.map" }]).length).toBeGreaterThan(0);
  });
});

describe("checkOntology and the scopes of the results", () => {
  const all = { variable: "n", from: "3" };

  it("accepts a result and a problem with scopes of the same variable", () => {
    expect(problemsOf([problemWith(all), resultAbout("part", ["problem.acme.cover"], { ...all, to: "1000" })])).toEqual([]);
  });

  // A scope wider than its check removes the row of a range that no program examined
  const finite = { ...all, to: "2000" };
  const refused = (attrs: Readonly<Record<string, unknown>>, scope: unknown = finite): readonly string[] => problemsOf([problemWith(all), resultAbout("r", ["problem.acme.cover"], scope, undefined, attrs)]);
  const message = (ends: string): string => `ontology/result/acme.r.json: The check of the result does not name ${ends}, an end of its scope. So nothing shows that the check examines the full range.`;

  it("refuses a finite scope with an end that the check does not name", () => {
    expect(refused({ check: ["node", "check.js", '{"least":"3","last":"1000"}'] })).toEqual([message("2000")]);
    expect(refused({ check: ["node", "check.js", "12000", "33"] })).toEqual([message("3 and 2000")]);
    expect(refused({ check: ["node", "check.js", "--from=3", "--to=2000"] })).toEqual([]);
  });

  it("reads the ends of a result with no check in its run and its input", () => {
    expect(refused({ check: undefined, run: ["node", "main.js", "3"], input: { last: "2000" } })).toEqual([]);
    expect(refused({ check: undefined, run: ["node", "main.js", "3"], input: { last: "1000" } })).toEqual([message("2000")]);
  });

  it("tells the hyphen of a range from the minus sign of a negative end", () => {
    expect(refused({ check: ["node", "check.js", "--range=3-2000"] })).toEqual([]);
    expect(refused({ check: ["node", "check.js", "-5", "2000"] }, { ...finite, from: "-5" })).toEqual([]);
    expect(refused({ check: ["node", "check.js", "5", "2000"] }, { ...finite, from: "-5" })).toEqual([message("-5")]);
  });

  // A finite ledger with no last value in its scope would settle each range of its plan
  it("refuses a scope with no last value when the check names one", () => {
    const check = (last: string): readonly string[] => problemsOf([problemWith(all), resultAbout("r", ["problem.acme.cover"], { ...all, modulus: 840, residues: [1, 121] }, undefined, { check: ["node", "check.js", `{"least":"3","modulus":"840","open":["1","121"]${last}}`] })]);
    expect(check("")).toEqual([]);
    expect(check(',"hash":"ab99999"')).toEqual([]);
    expect(check(',"last":"20000000"')).toEqual([
      "ontology/result/acme.r.json: The scope of the result has no last value, but its check names 20000000. Give the last value that the check examines as the field to of the scope.",
    ]);
  });

  it("needs a scope on a result about a problem, and once on the problem", () => {
    expect(problemsOf([problemWith(all), resultAbout("r", ["problem.acme.cover"])])).toEqual([
      "ontology/result/acme.r.json: The result is about problem.acme.cover, so it has a scope.",
    ]);
    const twice = problemsOf([problemWith(), resultAbout("r1", ["problem.acme.cover"], all), resultAbout("r2", ["problem.acme.cover"], all)]);
    expect(twice).toEqual(["ontology/problem/acme.cover.json: The result result.acme.r1 is about the problem, so the problem has a scope."]);
  });

  it("needs no scope on a superseded result", () => {
    const old = resultAbout("old", ["problem.acme.cover"], undefined, { superseded_by: "result.acme.new" });
    expect(problemsOf([problemWith(all), old, resultAbout("new", ["problem.acme.cover"], all)])).toEqual([]);
  });

  it("refuses another variable, a residue that is too large and an empty scope", () => {
    expect(problemsOf([problemWith(all), resultAbout("r", ["problem.acme.cover"], { variable: "m", from: "3" })])).toEqual([
      "ontology/result/acme.r.json: The scope of the result has the variable m, and the scope of problem.acme.cover has n.",
    ]);
    expect(problemsOf([problemWith({ ...all, modulus: 4, residues: [4] })]).join(" ")).toMatch(/not a residue from 0 to 3/);
    expect(problemsOf([problemWith({ variable: "n", from: "2", to: "2", modulus: 2, residues: [1] })])).toEqual([
      "ontology/problem/acme.cover.json: The scope has no value: no value from from to to is in its classes.",
    ]);
  });

  it("refuses a scope with a modulus and no classes in the grammar", () => {
    expect(problemsOf([problemWith({ ...all, modulus: 4 })]).join(" ")).toMatch(/oneOf|one of residues and except/);
  });

  // Four records had the short name `conjecture`, and a tool cannot find a problem by such a name (roadmap C12)
  it("refuses two live problems with one formal name, also when one name has the quotes of Lean", () => {
    const named = (name: string, formal: string, envelope?: Envelope): EntityRecord => ({
      id: `problem.acme.${name}`,
      kind: "problem",
      attrs: { title: name, statement: "A statement.", status: "open", formal },
      ...(envelope === undefined ? {} : { envelope }),
    });
    expect(problemsOf([named("a", "OeisA4290.conjecture"), named("b", "OeisA2426.conjecture")])).toEqual([]);
    expect(problemsOf([named("a", "Kourovka.«20.51».k"), named("b", "Kourovka.20.51.k")])).toEqual([
      `${pathOfId("problem.acme.b")}: The formal name Kourovka.20.51.k is also the formal name of problem.acme.a. Give the full name, with its namespaces.`,
    ]);
    expect(problemsOf([named("a", "conjecture", { superseded_by: "problem.acme.b" }), named("b", "conjecture")])).toEqual([]);
  });

  type Row = { gap: string; total: number; claimable: number };
  const count = (id: string, byGap: readonly Row[]): EntityRecord => ({
    id,
    kind: "count",
    attrs: { date: "2026-12-04", total: 5, claimable: 3, by_gap: byGap, by_size: [{ size: "XS", total: 2, claimable: 1 }, { size: "S", total: 3, claimable: 2 }] },
  });
  const row = (gap: string, total: number, claimable: number): Row => ({ gap, total, claimable });
  const good = [row("find-copy", 2, 2), row("test-gate", 3, 1)];
  const path = pathOfId("count.2026-12-04");

  it("accepts a count whose groups add up to its totals, and refuses a wrong sum and a group with too many claimable targets", () => {
    expect(problemsOf([count("count.2026-12-04", good)])).toEqual([]);
    expect(problemsOf([count("count.2026-12-04", [row("find-copy", 2, 2), row("test-gate", 2, 1)])])).toEqual([
      `${path}: The groups of by_gap add up to 3 of 4, not to the totals 3 of 5.`,
    ]);
    expect(problemsOf([count("count.2026-12-04", [row("find-copy", 2, 3), row("test-gate", 3, 0)])])).toEqual([
      `${path}: The group find-copy of by_gap has 3 claimable targets, more than its 2 targets.`,
    ]);
  });

  it("refuses a count with a wrong id, a group with two rows and a gap that is not a name", () => {
    expect(problemsOf([count("count.2026-12-05", good)], { "count.2026-12-05": pathOfId("count.2026-12-05") })).toEqual([
      `${pathOfId("count.2026-12-05")}: The id of the count of 2026-12-04 is count.2026-12-04, not count.2026-12-05.`,
    ]);
    expect(problemsOf([count("count.2026-12-04", [row("find-copy", 2, 2), row("find-copy", 3, 1)])])).toEqual([
      `${path}: The group find-copy has more than one row in by_gap.`,
    ]);
    expect(problemsOf([count("count.2026-12-04", [row("Find copy", 5, 3)])]).join(" ")).toMatch(/pattern/);
  });
});

describe("checkOntology and the proposals", () => {
  const map = [source, area, repository("rigor", [homeOf()]), repository("app")];
  /** A proposal of Octocat with the attributes `attrs` and the relations `edges`. */
  const proposal = (attrs: Readonly<Record<string, unknown>> = {}, edges: readonly EdgeRecord[] = [{ type: "about", to: "area.statistics" }], id = "proposal.octocat.weights"): EntityRecord => ({
    id,
    kind: "proposal",
    attrs: { title: "Weighted quantiles", home: "acme/rigor", size: "S", acceptance: { text: "A weighted quantile exists.", checks: ["A test calls it."] }, why: "Two apps need it.", proposer: "Octocat", ...attrs },
    edges,
  });
  const at = pathOfId("proposal.octocat.weights");

  it("accepts a proposal to the home of its area, and a proposal to canon with no area", () => {
    expect(problemsOf([...map, proposal()])).toEqual([]);
    expect(problemsOf([...map, proposal({ home: "metrograph-labs/canon" }, [])])).toEqual([]);
  });

  it("refuses an id that does not name the proposer", () => {
    expect(problemsOf([...map, proposal({}, undefined, "proposal.someone.weights")])).toEqual([
      `${pathOfId("proposal.someone.weights")}: The id of the proposal starts with proposal.octocat, the proposer in lower case, so that two contributors do not use one id.`,
    ]);
  });

  it("refuses a home that is not the home of the area, and a home that is not a home of the map", () => {
    expect(problemsOf([...map, proposal({ home: "acme/app" })])).toEqual([`${at}: The home of area.statistics is acme/rigor, so the work of the proposal goes to acme/rigor, not to acme/app.`]);
    expect(problemsOf([...map, proposal({ home: "acme/app" }, [])])).toEqual([`${at}: acme/app is not a home of the map of homes. The work of a proposal goes to a home of the map, or to metrograph-labs/canon.`]);
  });

  it("refuses a pull request of another repository", () => {
    expect(problemsOf([...map, proposal({ closed_by: "https://github.com/acme/rigor/pull/7" })])).toEqual([]);
    expect(problemsOf([...map, proposal({ closed_by: "https://github.com/acme/app/pull/7" })])).toEqual([
      `${at}: The pull request https://github.com/acme/app/pull/7 is not a pull request of the home acme/rigor.`,
    ]);
  });

  it("refuses a proposal with the work of another target, with no regard to case, spaces and the order of the checks", () => {
    const work = { text: "A weighted quantile exists.", checks: ["A test calls it.", "The docs tell it."] };
    const copy = proposal({ acceptance: { text: "a  weighted quantile EXISTS", checks: ["The docs tell it", "A test calls it."] } }, undefined, "proposal.octocat.again");
    expect(problemsOf([...map, proposal({ acceptance: work }), copy])).toEqual([
      `${pathOfId("proposal.octocat.again")}: The proposal asks for the work of target.proposed.octocat.weights. Choose that target, or change the acceptance of the proposal.`,
      `${at}: The proposal asks for the work of target.proposed.octocat.again. Choose that target, or change the acceptance of the proposal.`,
    ]);
    expect(problemsOf([...map, proposal({ acceptance: work }), { ...copy, attrs: { ...copy.attrs, home: "metrograph-labs/canon" }, edges: [] }])).toEqual([]);
  });

  describe("with the split of a large target", () => {
    const large = "target.proposed.octocat.weights";
    const whole = proposal({ size: "L", acceptance: { text: "All of it exists.", checks: ["Check one.", "Check two."] } });
    const part = (name: string, checks: readonly string[], attrs: Readonly<Record<string, unknown>> = {}): EntityRecord =>
      proposal({ splits: large, acceptance: { text: `The part ${name} exists.`, checks }, ...attrs }, undefined, `proposal.${typeof attrs["proposer"] === "string" ? attrs["proposer"].toLowerCase() : "octocat"}.${name}`);
    const first = pathOfId("proposal.octocat.one");
    const one = part("one", ["check ONE", "A test of the part."]);

    it("accepts small parts that together have each check, in any order", () => {
      expect(problemsOf([...map, whole, one, part("two", ["Check two."], { after: ["target.proposed.octocat.one"] })])).toEqual([]);
    });

    it("refuses a split that loses a check of the large target", () => {
      expect(problemsOf([...map, whole, one, part("two", ["Another check."])])).toEqual([`${first}: No part of the split of ${large} has its check: Check two.`]);
    });

    it("refuses one part only, and a part that is not small", () => {
      expect(problemsOf([...map, whole, part("one", ["Check one.", "Check two."])])).toEqual([`${first}: The split of ${large} has one part. A split has 2 parts or more.`]);
      expect(problemsOf([...map, whole, one, part("two", ["Check two."], { size: "M" })])).toEqual([`${first}: The split of ${large} has parts that are not of the size XS or S: proposal.octocat.two.`]);
    });

    it("refuses the parts of two contributors", () => {
      expect(problemsOf([...map, whole, one, part("two", ["Check two."], { proposer: "Amy" })])).toEqual([
        `${pathOfId("proposal.amy.two")}: The parts of the split of ${large} have the proposers amy and octocat. One contributor makes the full split.`,
      ]);
    });

    it("refuses parts that wait for each other, and a part that waits for the large target", () => {
      const loop = [part("one", ["Check one."], { after: ["target.proposed.octocat.two"] }), part("two", ["Check two."], { after: ["target.proposed.octocat.one"] })];
      expect(problemsOf([...map, whole, ...loop])).toEqual([`${first}: Each of the targets target.proposed.octocat.one and target.proposed.octocat.two waits for the others, so none of them becomes claimable. Correct a list after.`]);
      expect(problemsOf([...map, whole, one, part("two", ["Check two."], { after: [large] })])).toEqual([
        `${pathOfId("proposal.octocat.two")}: Each of the targets target.proposed.octocat.two and ${large} waits for the others, so none of them becomes claimable. Correct a list after.`,
      ]);
    });

    it("has no problem with a split of a target that is not open", () => {
      const done = { ...whole, attrs: { ...whole.attrs, closed_by: "https://github.com/acme/rigor/pull/9" } };
      expect(problemsOf([...map, done, one])).toEqual([]);
    });
  });
});

describe("the ledger of the closed targets", () => {
  const closed = closedRecord({
    target: "target.find-copy.acme.rigor.median",
    title: "A copy of median",
    size: "S",
    gap: "find-copy",
    home: "acme/rigor",
    pr: "https://github.com/acme/rigor/pull/9",
    author: "octocat",
    association: "NONE",
    mergedAt: "2026-12-09T10:00:00Z",
    left: { commit: "a".repeat(40), at: "2026-12-10T10:00:00Z" },
  });

  it("accepts a record of the import, and refuses one whose id is of another target", () => {
    expect(checkOntology(ontologyOf([closed]))).toEqual([]);
    const other = { ...closed, id: `${closed.id}-2` };
    expect(checkOntology(ontologyOf([other])).map((problem) => problem.message)).toEqual([`The id of the closed target target.find-copy.acme.rigor.median is ${closed.id}, not ${other.id}.`]);
  });
});
