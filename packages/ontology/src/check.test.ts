import { describe, expect, it } from "vitest";
import { checkOntology } from "./check.ts";
import { findRoot } from "./cli.ts";
import { pathOfId } from "./ids.ts";
import { readOntology } from "./load.ts";
import type { EdgeRecord, EntityRecord, Ontology } from "./types.ts";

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

  it("refuses a planned function with no size and no acceptance", () => {
    const planned: EntityRecord = { id: "function.acme.rigor.median", kind: "function", attrs: { name: "median", summary: "The median.", state: "planned" } };
    expect(problemsOf([planned]).join("\n")).toMatch(/size|acceptance/);
  });

  it("refuses an id that does not start with its kind", () => {
    expect(problemsOf([{ ...source, id: "area.map" }]).length).toBeGreaterThan(0);
  });
});
