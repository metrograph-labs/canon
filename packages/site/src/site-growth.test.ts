/**
 * The growth of the build of the site and of its files (roadmap C115), on the synthetic ontology of the rungs. The tests
 * count steps and characters, and not a time, so each computer gives the same numbers.
 */
import { fileURLToPath } from "node:url";
import { rungOntology, rungParts } from "@canon/gates";
import { readOntology } from "@mark1russell7/canon-ontology";
import { describe, expect, it } from "vitest";
import { type KindData, kindDataOf, siteRecordsOf } from "../scripts/kind-data.ts";
import { canonOf, graphInput } from "./model.ts";

/** The records of the site of the rung of `goal` targets, with its target kinds. */
interface Rung {
  readonly records: ReturnType<typeof siteRecordsOf>;
  readonly kinds: KindData;
}

const whole = readOntology(fileURLToPath(new URL("../../../", import.meta.url)), { derivedTargets: false });

/** This function gives the records of the rung of `goal` targets. The seed is the seed of the workflow `rungs.yml`. */
function rungOf(goal: number): Rung {
  const ontology = rungOntology(rungParts(whole, goal, "rungs-1"), "rungs-1");
  const kinds = kindDataOf(ontology);
  return { records: siteRecordsOf(ontology, kinds), kinds };
}

/** The two rungs of the tests. The second one has ten times the targets, which is the step of the workflow. */
const small = rungOf(1_000);
const large = rungOf(10_000);

/** This function counts the values that `work` takes from the iterators of arrays. A spread, a `for` loop and `new Map` use them. */
function valuesRead(work: () => unknown): number {
  const iterate = Array.prototype[Symbol.iterator];
  let count = 0;
  Array.prototype[Symbol.iterator] = function* counted(this: unknown[]) {
    for (let at = 0; at < this.length; at += 1) {
      count += 1;
      yield this[at];
    }
  } as typeof iterate;
  try {
    work();
  } finally {
    Array.prototype[Symbol.iterator] = iterate;
  }
  return count;
}

describe("the build of the site", () => {
  it("reads each record and each relation a fixed count of times, so its indexes grow in step with the records", () => {
    const costOf = ({ records }: Rung): number => valuesRead(() => graphInput(canonOf(records)));
    const sizeOf = ({ records }: Rung): number => records.reduce((sum, record) => sum + 1 + (record.edges ?? []).length, 0);
    const [before, after] = [costOf(small) / sizeOf(small), costOf(large) / sizeOf(large)];
    // With a copy of the list at each value, the small rung read 78 values for one record or relation, and the large rung 829
    expect(after, `${after.toFixed(2)} values for one record or relation, against ${before.toFixed(2)} at the small rung`).toBeLessThan(before * 1.3);
  });
});
