import { random } from "@mark1russell7/rigor-generators";
import { createPrinter } from "@mark1russell7/text/print";
import { describe, expect, it } from "vitest";
import { writeJsonList } from "./json-list.ts";

/** This function gives the text of each write of a list. */
function writesOf(list: readonly unknown[], group: number): readonly string[] {
  const writes: string[] = [];
  writeJsonList(createPrinter({ out: { write: (text: string) => writes.push(text) } }), list, group);
  return writes;
}

describe("writeJsonList", () => {
  it("writes the bytes of one JSON text, for 200 seeded lists and sizes of a group", () => {
    const r = random("json-list");
    for (let draw = 0; draw < 200; draw += 1) {
      const list = Array.from({ length: r.below(12) }, () => r.pick([1, "a\n]", null, [], {}, { a: { b: [r.below(9), "],\n["] } }]));
      expect(writesOf(list, 1 + r.below(5)).join("")).toBe(`${JSON.stringify(list, null, 2)}\n`);
    }
  });

  it("keeps the largest write at one group, for a list of each length", () => {
    const largest = (count: number): number => Math.max(...writesOf(Array.from({ length: count }, () => ({ id: "target" })), 10).map((text) => text.length));
    expect(largest(1000)).toBe(largest(20));
  });
});
