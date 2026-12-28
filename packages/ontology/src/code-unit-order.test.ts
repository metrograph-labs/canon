// The first run of the kind property-tests: a fast-check property for the exported function `compareCodeUnits` of the
// home of plain text. The order of the rows of each fact set, and so the hash of each set, depends on this function.
import { compareCodeUnits } from "@mark1russell7/text/order";
import fc from "fast-check";
import { describe, expect, it } from "vitest";

type Compare = (a: string, b: string) => number;

/** Any text, also one with a lone surrogate. Short texts of few characters give many equal texts and shared starts. */
const anyText = fc.oneof(fc.string({ unit: "binary" }), fc.string({ unit: fc.constantFrom("a", "B", "-", "é", "e\u0301", "\u{1f600}", "\ud83d", "\uffff"), maxLength: 4 }));

/** The compare gives the order of the operators `<` and `>`, which compare code units. */
const operators = (compare: Compare): fc.IProperty<[string, string]> => fc.property(anyText, anyText, (a, b) => Math.sign(compare(a, b)) === (a < b ? -1 : a > b ? 1 : 0));

/** A sort with the compare gives the default sort of JavaScript, for each order of the list. */
const defaultSort = (compare: Compare): fc.IProperty<[string[]]> => fc.property(fc.array(anyText), (texts) => JSON.stringify([...texts].sort(compare)) === JSON.stringify([...texts].sort()));

/** The order of code points. It differs from the order of code units for a character above U+FFFF. */
function byCodePoints(a: string, b: string): number {
  const left = [...a];
  const right = [...b];
  const at = left.findIndex((char, index) => char !== right[index]);
  if (at === -1) return left.length - right.length;
  return (left[at]?.codePointAt(0) ?? -1) - (right[at]?.codePointAt(0) ?? -1);
}

describe("compareCodeUnits", () => {
  it("gives the order of the code units for any two texts", () => {
    fc.assert(operators(compareCodeUnits), { seed: 97, numRuns: 1000 });
  });

  it("sorts any list as the default sort", () => {
    fc.assert(defaultSort(compareCodeUnits), { seed: 97, numRuns: 500 });
  });

  it.each<[string, Compare]>([
    ["the order of a locale", (a, b) => a.localeCompare(b, "en")],
    ["the order of code points", byCodePoints],
    ["a compare with no equal texts", (a, b) => (a < b ? -1 : 1)],
  ])("fails for a function with a fault: %s", (_, faulty) => {
    expect(fc.check(operators(faulty), { seed: 97, numRuns: 1000 }).failed).toBe(true);
  });
});
