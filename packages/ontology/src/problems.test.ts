// The tests of the read of one problem by the name that an outside catalog gives it, over the records of the clone.
import { describe, expect, it } from "vitest";
import { findRoot } from "./cli.ts";
import { readOntology } from "./load.ts";
import { findProblem, formalKeyOf, leanKey } from "./problems.ts";

const ontology = readOntology(findRoot(import.meta.dirname) ?? ".");
const erdos = "problem.formal-conjectures.erdos-problems-242.erdos-242";

describe("leanKey", () => {
  it("removes the quotes of Lean and the spaces at the ends", () => {
    expect(leanKey(" Kourovka.«20.51».kourovka_20_51 ")).toBe("Kourovka.20.51.kourovka_20_51");
    expect(leanKey("Erdos242.erdos_242")).toBe("Erdos242.erdos_242");
  });
});

describe("findProblem", () => {
  it("finds a problem by the name of the board, by the id of canon and by the Lean name with quotes", () => {
    const read = findProblem(ontology, "Erdos242.erdos_242");
    expect(read?.problem.id).toBe(erdos);
    expect(read?.path).toBe(`ontology/problem/${erdos.slice("problem.".length)}.json`);
    expect(findProblem(ontology, erdos)?.problem.id).toBe(erdos);
    expect(findProblem(ontology, "Kourovka.20.51.kourovka_20_51")?.problem.attrs["formal"]).toBe("Kourovka.«20.51».kourovka_20_51");
    expect(findProblem(ontology, "Hadamard.HadamardConjecture.variants.167")).toBeDefined();
  });

  it("gives the live results about the problem, each with its scope and the records that it is also about", () => {
    const results = findProblem(ontology, "Erdos242.erdos_242")?.results ?? [];
    // A later range of the statement adds a result, so the test names two of them
    expect(results.map((result) => result.id)).toEqual(expect.arrayContaining([
      "result.mark1russell7.algebra.erdos-straus-cover-840",
      "result.mark1russell7.algebra.erdos-straus-ledger-840-10000000",
    ]));
    expect(results.every((result) => !result.full && result.scope !== "" && result.path.startsWith("ontology/result/"))).toBe(true);
    expect(results[0]?.about).toEqual(["function.mark1russell7.algebra.unit-fractions"]);
  });

  it("finds no problem by a short name, a part of a name or a name that canon does not have", () => {
    expect(findProblem(ontology, "conjecture")).toBeUndefined();
    expect(findProblem(ontology, "erdos_242")).toBeUndefined();
    expect(findProblem(ontology, "Erdos1.erdos_1")).toBeUndefined();
  });

  it("finds each problem of formal-conjectures by its own formal name, with a namespace", () => {
    const problems = ontology.records.filter(({ record }) => record.kind === "problem" && record.envelope?.source_ids?.includes("source.formal-conjectures"));
    expect(problems.length).toBeGreaterThan(0);
    for (const { record } of problems) {
      const key = formalKeyOf(record) ?? "";
      expect(key, record.id).toContain(".");
      expect(findProblem(ontology, key)?.problem.id, record.id).toBe(record.id);
    }
  });
});
