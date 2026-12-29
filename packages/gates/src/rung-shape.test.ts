import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type EntityRecord, type Ontology, pathOfId, readOntology, type TargetRecord, targetsOf } from "@mark1russell7/canon-ontology";
import { beforeAll, describe, expect, it } from "vitest";
import { type OntologyShape, shapeOf, shapeProblems, targetProblems, targetShapeOf } from "./rung-shape.ts";
import { rungOntology, type RungParts, rungParts } from "./rungs.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..");
/** The most that the average of a record can go from the data file before the command `shape` writes the file again. */
const MOST_OFF_FILE = 1.5;
const loaded = (records: readonly EntityRecord[]): Pick<Ontology, "records"> => ({ records: records.map((record) => ({ path: pathOfId(record.id), record })) });

describe("the shape of the ontology", () => {
  let parts: RungParts;
  let rung: Ontology;
  let real: OntologyShape;
  let realTargets: OntologyShape;
  let [baseTargets, rungTargets]: (readonly TargetRecord[])[] = [];
  beforeAll(() => {
    const whole = readOntology(ROOT, { derivedTargets: false });
    real = shapeOf(whole);
    realTargets = targetShapeOf(targetsOf(whole));
    parts = rungParts(whole, 2000, "shape");
    // The target kind of the rung and its trial are new records, so they are not a part of the shape
    rung = rungOntology({ ...parts, extra: [] }, "shape");
    baseTargets = parts.baseTargets;
    rungTargets = targetsOf(rungOntology(parts, "shape"));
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
    expect(shape["function"]).toMatchObject({ records: 2, attrs: 3, relations: { "in-area": 2 }, sourced: 1, prose: { texts: 0, characters: 0 } });
  });

  it("gives the count, the sum, the median and the 90% length of the prose", () => {
    const summary = (length: number): string => "a ".repeat(length).slice(0, length);
    const records = Array.from({ length: 11 }, (_, index): EntityRecord => ({ id: `function.f${String(index)}`, kind: "function", attrs: { name: "a", summary: summary(30 + 10 * index) } }));
    expect(shapeOf(loaded(records))["function"]?.prose).toEqual({ texts: 11, characters: 880, median: 80, p90: 120 });
  });

  it("groups the targets by the kind that gives them, or else by their gap", () => {
    const target = (id: string, attrs: object): TargetRecord => ({ id, kind: "target", attrs, edges: [{ type: "about", to: "function.a" }] }) as unknown as TargetRecord;
    const shape = targetShapeOf([target("target.a", { gap: "find-copy" }), target("target.b", { gap: "kind", target_kind: "target-kind.x" }), target("target.c", { gap: "find-copy", why: "w" })]);
    expect(Object.keys(shape)).toEqual(["find-copy", "target-kind.x"]);
    expect(shape["find-copy"]).toMatchObject({ records: 2, attrs: 3, relations: { about: 2 } });
  });

  it("gives a target of a rung the claims and the size of a real target of the same rule", () => {
    expect(targetProblems(baseTargets ?? [], rungTargets ?? [])).toEqual([]);
    expect(rungTargets?.length).toBeGreaterThan(1000);
    const bare = (rungTargets ?? []).map((target) => (target.attrs.gap === "find-copy" ? { ...target, edges: [], attrs: { ...target.attrs, why: "" } } : target));
    expect(targetProblems(baseTargets ?? [], bare).filter((problem) => problem.startsWith("find-copy: a target of the rung has"))).not.toEqual([]);
    const none = (rungTargets ?? []).filter((target) => target.attrs.gap !== "find-copy");
    expect(targetProblems(baseTargets ?? [], none)).toContainEqual(expect.stringMatching(/^find-copy: the base has \d+ targets of this rule, and the rung has none\.$/));
  });

  it("finds a rung with shorter texts", () => {
    const short = { records: rung.records.map((item) => (item.record.kind === "repository" ? { ...item, record: { ...item.record, attrs: Object.fromEntries(Object.entries(item.record.attrs).map(([name, value]) => [name, typeof value === "string" && value.length > 60 ? value.slice(0, 45) : value])) } } : item)) };
    expect(shapeProblems(parts.base, short, parts.plan.copies, parts.keyedTo).some((problem) => problem.startsWith("repository: the prose of the rung has"))).toBe(true);
  });

  it("finds a rung whose texts have the same sum and other lengths", () => {
    const texts = (lengths: readonly number[]): Pick<Ontology, "records"> => loaded(lengths.map((length, index): EntityRecord => ({ id: `function.f${String(index)}`, kind: "function", attrs: { name: "a", summary: "a ".repeat(length).slice(0, length) } })));
    const equal = texts([100, 100, 100, 100]);
    expect(shapeProblems(equal, equal, 1)).toEqual([]);
    expect(shapeProblems(equal, texts([40, 40, 160, 160]), 1).some((problem) => problem.startsWith("function: the p90 length of the prose"))).toBe(true);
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
    const { kinds, targets } = JSON.parse(readFileSync(join(ROOT, "packages", "gates", "data", "ontology-shape.json"), "utf8")) as { kinds: OntologyShape; targets: OntologyShape };
    // The records change each day, so the test compares the averages of a record and not the counts
    const offOf = (file: OntologyShape, now: OntologyShape): readonly string[] =>
      Object.entries(now).filter(([, shape]) => shape.records > 10).flatMap(([kind, shape]) =>
        (["attrs", "bytes"] as const).filter((field) => {
          const ratio = (file[kind]?.[field] ?? 0) / (file[kind]?.records ?? 0) / (shape[field] / shape.records);
          return !(ratio > 1 / MOST_OFF_FILE && ratio < MOST_OFF_FILE);
        }).map((field) => `${kind}: ${field}`),
      );
    expect(Object.values(real).filter((shape) => shape.records > 10).length).toBeGreaterThan(5);
    expect(offOf(kinds, real)).toEqual([]);
    expect(offOf(targets, realTargets)).toEqual([]);
  });
});
