import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type EntityRecord, type Ontology, pathOfId, readOntology } from "@mark1russell7/canon-ontology";
import { beforeAll, describe, expect, it } from "vitest";
import { type OntologyShape, shapeOf, shapeProblems } from "./rung-shape.ts";
import { rungOntology, type RungParts, rungParts } from "./rungs.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..");
/** The most that the average of a record can go from the data file before the command `shape` writes the file again. */
const MOST_OFF_FILE = 1.5;
const loaded = (records: readonly EntityRecord[]): Pick<Ontology, "records"> => ({ records: records.map((record) => ({ path: pathOfId(record.id), record })) });

describe("the shape of the ontology", () => {
  let parts: RungParts;
  let rung: Ontology;
  let real: OntologyShape;
  beforeAll(() => {
    const whole = readOntology(ROOT, { derivedTargets: false });
    real = shapeOf(whole);
    parts = rungParts(whole, 2000, "shape");
    // The target kind of the rung and its trial are new records, so they are not a part of the shape
    rung = rungOntology({ ...parts, extra: [] }, "shape");
  });

  it("counts the records, the attributes, the relations and the sources of each kind", () => {
    const shape = shapeOf(
      loaded([
        { id: "function.a", kind: "function", attrs: { name: "a", summary: "b" }, edges: [{ type: "in-area", to: "area.x" }, { type: "in-area", to: "area.y" }], envelope: { source_ids: ["source.s"] } },
        { id: "function.b", kind: "function", attrs: { name: "b" } },
        { id: "area.x", kind: "area", attrs: {} },
      ]),
    );
    expect(Object.keys(shape)).toEqual(["area", "function"]);
    expect(shape["function"]).toMatchObject({ records: 2, attrs: 3, relations: { "in-area": 2 }, sourced: 1 });
  });

  it("gives a rung the shape of the real records, with a count of each repeated kind for each copy", () => {
    expect(parts.plan.copies).toBeGreaterThan(2);
    expect(shapeProblems(parts.base, rung, parts.plan.copies, parts.keyedTo)).toEqual([]);
  });

  it("finds a rung with a relation that is absent, and a rung with other records", () => {
    const bare = { records: rung.records.map((item) => (item.record.kind === "function" ? { ...item, record: { ...item.record, edges: [] } } : item)) };
    expect(shapeProblems(parts.base, bare, parts.plan.copies, parts.keyedTo).some((problem) => problem.startsWith("function: the rung has 0 relations"))).toBe(true);
    const short = { records: rung.records.filter((item) => item.record.kind !== "package") };
    expect(shapeProblems(parts.base, short, parts.plan.copies, parts.keyedTo)).toContain("package: only one of the two has records of this kind.");
    expect(shapeProblems(parts.base, rung, parts.plan.copies + 1, parts.keyedTo).length).toBeGreaterThan(0);
  });

  it("has the kinds of the data file, so the file is the shape of these records", () => {
    const { kinds } = JSON.parse(readFileSync(join(ROOT, "packages", "gates", "data", "ontology-shape.json"), "utf8")) as { kinds: OntologyShape };
    // The records change each day, so the test compares the averages of a record and not the counts
    const large = Object.entries(real).filter(([, shape]) => shape.records > 10);
    const off = large.flatMap(([kind, shape]) =>
      (["attrs", "bytes"] as const).filter((field) => {
        const ratio = (kinds[kind]?.[field] ?? 0) / (kinds[kind]?.records ?? 0) / (shape[field] / shape.records);
        return !(ratio > 1 / MOST_OFF_FILE && ratio < MOST_OFF_FILE);
      }).map((field) => `${kind}: ${field}`),
    );
    expect(large.length).toBeGreaterThan(5);
    expect(off).toEqual([]);
  });
});
