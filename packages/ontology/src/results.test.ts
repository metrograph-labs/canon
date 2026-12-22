import { createPrinter } from "@mark1russell7/text/print";
import { describe, expect, it } from "vitest";
import { findRoot, runCli } from "./cli.ts";
import { pathOfId } from "./ids.ts";
import { readOntology } from "./load.ts";
import { claimFails, problemResultsOf, resultClaimsOf } from "./results.ts";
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

/** The scope of a statement for each n ≥ 3, and the scope of a result up to 1000 only. */
const ALL = { variable: "n", from: "3" };
const UP_TO_1000 = { variable: "n", from: "3", to: "1000" };

function scoped(record: EntityRecord, scope: unknown): EntityRecord {
  return { ...record, attrs: { ...record.attrs, scope } };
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

describe("problemResultsOf", () => {
  const old: Envelope = { superseded_by: "problem.acme.b" };

  it("gives each problem in id order, with the results of an open problem too", () => {
    const records = [problem("b", "open"), problem("a", "open"), result("two", ["problem.acme.b"]), result("one", ["problem.acme.b", "function.acme.tools.f"])];
    expect(problemResultsOf(ontologyOf(records))).toEqual([
      { problem: "problem.acme.a", results: [] },
      { problem: "problem.acme.b", results: ["result.acme.one", "result.acme.two"] },
    ]);
  });

  it("gives no problem and no result that a newer record replaced", () => {
    expect(problemResultsOf(ontologyOf([problem("a", "open", old), problem("b", "open"), result("one", ["problem.acme.b"], old)]))).toEqual([{ problem: "problem.acme.b", results: [] }]);
  });

  it("gives the count of the records in the command", async () => {
    const lines: string[] = [];
    const stream = { write: (text: string) => lines.push(text) > 0 };
    expect(await runCli(["results", "--problems"], createPrinter({ out: stream, err: stream }), import.meta.dirname)).toBe(0);
    const held = problemResultsOf(base).filter((entry) => entry.results.length > 0);
    expect(lines.join("")).toContain(`${held.length} of ${problemResultsOf(base).length} problems have a result record.`);
  });
});

describe("resultClaimsOf", () => {
  it("gives no claim for an open problem", () => {
    expect(resultClaimsOf(ontologyOf([problem("a", "open")]))).toEqual([]);
  });

  it("marks a solved problem with no result as not checked", () => {
    expect(resultClaimsOf(ontologyOf([problem("a", "solved")]))).toEqual([
      { kind: "status", problem: "problem.acme.a", status: "solved", state: "not checked", results: [], full: [] },
    ]);
  });

  it("marks a disproved problem as checked with a result of the scope of the problem", () => {
    const records = [scoped(problem("a", "disproved"), ALL), scoped(result("r2", ["problem.acme.a"]), ALL), scoped(result("r1", ["problem.acme.a"]), UP_TO_1000)];
    expect(resultClaimsOf(ontologyOf(records))).toEqual([
      { kind: "status", problem: "problem.acme.a", status: "disproved", state: "checked", results: ["result.acme.r1", "result.acme.r2"], full: ["result.acme.r2"] },
    ]);
  });

  it("marks a solved problem as partial when each result has a smaller scope, and the claim fails", () => {
    const records = [scoped(problem("a", "solved"), ALL), scoped(result("r", ["problem.acme.a"]), UP_TO_1000)];
    const [claim] = resultClaimsOf(ontologyOf(records));
    expect([claim?.state, claim?.full]).toEqual(["partial", []]);
    expect(claim === undefined ? false : claimFails(claim)).toBe(true);
  });

  it("gives partial for a result or a problem with no scope, so such a result cannot close a problem", () => {
    const noResultScope = resultClaimsOf(ontologyOf([scoped(problem("a", "solved"), ALL), result("r", ["problem.acme.a"])]));
    const noProblemScope = resultClaimsOf(ontologyOf([problem("a", "solved"), scoped(result("r", ["problem.acme.a"]), ALL)]));
    const badScope = resultClaimsOf(ontologyOf([scoped(problem("a", "solved"), ALL), scoped(result("r", ["problem.acme.a"]), { variable: "n", from: "three" })]));
    expect([noResultScope[0]?.state, noProblemScope[0]?.state, badScope[0]?.state]).toEqual(["partial", "partial", "partial"]);
  });

  it("compares the sets of the scopes, not their texts", () => {
    // Each class modulo 4 is in these scopes, so the first is n ≥ 2 and the second is n ≥ 3, the scope of the problem.
    // Only an equal scope closes a problem: a larger scope is a different claim, and it can be false.
    const fromTwo = { variable: "n", from: "2", modulus: 4, residues: [3, 0, 1, 2] };
    const records = [scoped(problem("a", "solved"), ALL), scoped(result("r", ["problem.acme.a"]), fromTwo)];
    expect(resultClaimsOf(ontologyOf(records))[0]?.state).toBe("partial");
    const same = { variable: "n", from: "3", modulus: 4, residues: [3, 0, 1, 2] };
    expect(resultClaimsOf(ontologyOf([scoped(problem("a", "solved"), ALL), scoped(result("r", ["problem.acme.a"]), same)]))[0]?.state).toBe("checked");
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
    expect(onlyProblem).toEqual([{ kind: "solves", problem: "problem.acme.a", function: "function.acme.tools.search", state: "not checked", results: [], full: [] }]);
    const both = resultClaimsOf(ontologyOf([scoped(problem("a", "open"), ALL), solves, scoped(result("r", ["problem.acme.a", "function.acme.tools.search"]), ALL)]));
    expect(both[0]?.state).toBe("checked");
    expect(both[0]?.results).toEqual(["result.acme.r"]);
  });

  it("keeps a partial solves claim true: a function can solve a part of a problem", () => {
    const solves = fn("search", [{ type: "solves", to: "problem.acme.a" }]);
    const [claim] = resultClaimsOf(ontologyOf([scoped(problem("a", "open"), ALL), solves, scoped(result("r", ["problem.acme.a", "function.acme.tools.search"]), UP_TO_1000)]));
    expect(claim?.state).toBe("partial");
    expect(claim === undefined ? true : claimFails(claim)).toBe(false);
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
    for (const claim of resultClaimsOf(base)) {
      expect(claim.full.every((id) => claim.results.includes(id))).toBe(true);
      expect(claim.state).toBe(claim.full.length > 0 ? "checked" : claim.results.length > 0 ? "partial" : "not checked");
    }
  });
});
