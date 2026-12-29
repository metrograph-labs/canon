import { describe, expect, it } from "vitest";
import { edgesOf } from "./grammar.ts";
import { pathOfId } from "./ids.ts";
import type { EntityRecord, LoadedRecord } from "./types.ts";

const loaded = (record: EntityRecord): LoadedRecord => ({ path: pathOfId(record.id), record });

describe("edgesOf", () => {
  const edges = edgesOf({
    records: [
      loaded({ id: "function.a", kind: "function", attrs: {}, edges: [{ type: "in-area", to: "area.x" }, { type: "part-of", to: "package.p", qualifiers: { path: "a.ts" }, envelope: { status: "retired" } }] }),
      loaded({ id: "function.b", kind: "function", attrs: {}, edges: [{ type: "in-area", to: "area.y" }] }),
      loaded({ id: "area.x", kind: "area", attrs: {} }),
    ],
  });

  it("gives each relation with its two ends and its fields, in the order of the records", () => {
    expect(edges).toEqual([
      { from: "function.a", type: "in-area", to: "area.x", qualifiers: {}, envelope: {} },
      { from: "function.a", type: "part-of", to: "package.p", qualifiers: { path: "a.ts" }, envelope: { status: "retired" } },
      { from: "function.b", type: "in-area", to: "area.y", qualifiers: {}, envelope: {} },
    ]);
  });

  it("makes no object for a relation with no fields: one million targets have millions of such relations", () => {
    const plain = edges.filter((edge) => edge.type === "in-area");
    expect(plain).toHaveLength(2);
    expect(new Set(plain.flatMap((edge) => [edge.qualifiers, edge.envelope])).size).toBe(1);
  });
});
