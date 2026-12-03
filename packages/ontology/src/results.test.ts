import { describe, expect, it } from "vitest";
import { findRoot } from "./cli.ts";
import { pathOfId } from "./ids.ts";
import { readOntology } from "./load.ts";
import { resultClaimsOf } from "./results.ts";
import type { EdgeRecord, EntityRecord, Envelope, Ontology } from "./types.ts";

const base = readOntology(findRoot(import.meta.dirname) ?? ".");

function ontologyOf(records: readonly EntityRecord[]): Ontology {
  return { ...base, records: records.map((record) => ({ path: pathOfId(record.id), record })) };
}

function problem(name: string, status: string, envelope?: Envelope): EntityRecord {
  return { id: `problem.acme.${name}`, kind: "problem", attrs: { title: name, statement: `The statement of ${name}.`, status }, ...(envelope === undefined ? {} : { envelope }) };
}

function fn(name: string, edges: readonly EdgeRecord[]): EntityRecord {
  return { id: `function.acme.tools.${name}`, kind: "function", attrs: { name, summary: `The function ${name}.` }, edges };
}

function result(name: string, about: readonly string[], envelope?: Envelope): EntityRecord {
  return {
    id: `result.acme.${name}`,
    kind: "result",
    attrs: { summary: `The result ${name}.` },
    ...(envelope === undefined ? {} : { envelope }),
    edges: about.map((to) => ({ type: "about", to })),
  };
}

describe("resultClaimsOf", () => {
  it("gives no claim for an open problem", () => {
    expect(resultClaimsOf(ontologyOf([problem("a", "open")]))).toEqual([]);
  });

  it("marks a solved problem with no result as not checked", () => {
    expect(resultClaimsOf(ontologyOf([problem("a", "solved")]))).toEqual([
      { kind: "status", problem: "problem.acme.a", status: "solved", state: "not checked", results: [] },
    ]);
  });

  it("marks a disproved problem with a result about it as checked", () => {
    const claims = resultClaimsOf(ontologyOf([problem("a", "disproved"), result("r2", ["problem.acme.a"]), result("r1", ["problem.acme.a"])]));
    expect(claims).toEqual([{ kind: "status", problem: "problem.acme.a", status: "disproved", state: "checked", results: ["result.acme.r1", "result.acme.r2"] }]);
  });

  it("counts only live results and live problems", () => {
    const retired = { retired_from: "2026-12-01" };
    const claims = resultClaimsOf(ontologyOf([problem("a", "solved"), problem("b", "solved", retired), result("r", ["problem.acme.a"], { superseded_by: "result.acme.s" })]));
    expect(claims.map((claim) => [claim.problem, claim.state])).toEqual([["problem.acme.a", "not checked"]]);
  });

  it("does not count an about relation from a record that is not a result", () => {
    const finding: EntityRecord = { id: "finding.acme.a", kind: "finding", attrs: {}, edges: [{ type: "about", to: "problem.acme.a" }] };
    expect(resultClaimsOf(ontologyOf([problem("a", "solved"), finding]))[0]?.state).toBe("not checked");
  });

  it("checks a solves claim only with a result about the function and the problem", () => {
    const solves = fn("search", [{ type: "solves", to: "problem.acme.a" }]);
    const onlyProblem = resultClaimsOf(ontologyOf([problem("a", "open"), solves, result("r", ["problem.acme.a"])]));
    expect(onlyProblem).toEqual([{ kind: "solves", problem: "problem.acme.a", function: "function.acme.tools.search", state: "not checked", results: [] }]);
    const both = resultClaimsOf(ontologyOf([problem("a", "open"), solves, result("r", ["problem.acme.a", "function.acme.tools.search"])]));
    expect(both[0]?.state).toBe("checked");
    expect(both[0]?.results).toEqual(["result.acme.r"]);
  });

  it("orders the claims by problem, then kind, then function", () => {
    const claims = resultClaimsOf(
      ontologyOf([problem("b", "solved"), problem("a", "solved"), fn("y", [{ type: "solves", to: "problem.acme.a" }]), fn("x", [{ type: "solves", to: "problem.acme.a" }])]),
    );
    expect(claims.map((claim) => `${claim.problem} ${claim.kind} ${claim.function ?? ""}`.trim())).toEqual([
      "problem.acme.a solves function.acme.tools.x",
      "problem.acme.a solves function.acme.tools.y",
      "problem.acme.a status",
      "problem.acme.b status",
    ]);
  });

  it("gives a list for the records of the repository", () => {
    for (const claim of resultClaimsOf(base)) expect(claim.state === "checked").toBe(claim.results.length > 0);
  });
});
