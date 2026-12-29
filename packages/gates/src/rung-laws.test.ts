import { random } from "@mark1russell7/rigor-generators";
import { describe, expect, it } from "vitest";
import { costAt, costBeyond, costLaw, type CostLaw, costLaws, costMeasures, growthVerdict, lawTable, MOST_GROWTH, mostGrowth, verdictOf } from "./rung-laws.ts";
import { RUNG_FORMAT, type RungLine } from "./rungs.ts";

/** This function gives the lines of a step at each rung, with the time of a cost function and a seeded noise. */
function linesOf(step: string, rungs: readonly number[], rounds: number, cost: (targets: number) => number, noise = 0.03): readonly RungLine[] {
  const rng = random(`rung-laws ${step}`);
  return rungs.flatMap((rung) =>
    Array.from({ length: rounds }, (_, round): RungLine => ({ format: RUNG_FORMAT, rung, step, round: round + 1, exit: 0, wallMs: cost(rung) * (1 + noise * (rng.next() * 2 - 1)) })),
  );
}

const RUNGS = [1000, 3000, 10_000];
const law = (lines: readonly RungLine[], runs?: number): ReturnType<typeof costLaw> => costLaw(costMeasures(lines)[0] ?? { id: "", unit: "ms", points: [], faults: [] }, runs);

describe("costMeasures", () => {
  it("gives the time, the memory peak and the sizes, and it reads the measured count of targets", () => {
    const lines: readonly RungLine[] = [
      { format: RUNG_FORMAT, rung: 1000, step: "grow", round: 0, wallMs: 9, facts: { copies: 3, writtenBytes: 4 } },
      { format: RUNG_FORMAT, rung: 1000, step: "check", round: 1, exit: 0, wallMs: 500, peakMiB: 90, facts: { workMs: 400 } },
      { format: RUNG_FORMAT, rung: 1000, step: "heap: check", round: 1, exit: 0, wallMs: 900, peakMiB: 95, facts: { workMs: 800, outBytes: 7, liveHeapBytes: 70 } },
      { format: RUNG_FORMAT, rung: 1000, step: "sizes", round: 0, facts: { targets: 1012, records: 700, packBytes: 2048, freeDiskBytes: 9 } },
    ];
    expect(costMeasures(lines)).toEqual([
      { id: "check", unit: "ms", points: [{ targets: 1012, value: 500 }], faults: [] },
      { id: "check: peak", unit: "MiB", points: [{ targets: 1012, value: 90 }], faults: [] },
      { id: "heap: check: liveHeapBytes", unit: "bytes", points: [{ targets: 1012, value: 70 }], faults: [] },
      { id: "sizes: records", unit: "count", points: [{ targets: 1012, value: 700 }], faults: [] },
      { id: "sizes: packBytes", unit: "bytes", points: [{ targets: 1012, value: 2048 }], faults: [] },
    ]);
  });

  it("fits no law to the counts of the reads of the index: the last page has the rest of a division", () => {
    const lines = RUNGS.map((rung, index): RungLine => ({ format: RUNG_FORMAT, rung, step: "reads", round: 0, facts: { "last-pageRows": [3, 40, 440][index] ?? 0, "last-pageBytes": 9 * rung ** 2, "last-pageMs": rung ** 2, searchFiles: rung, claimMs: rung } }));
    expect(costMeasures(lines).map((measure) => measure.id)).toEqual(["reads: claimMs"]);
    expect(costLaws(lines).problems).toEqual([]);
  });

  it("fits no law to the time and the memory of a step that only measures, and keeps its fault", () => {
    const line = (step: string): RungLine => ({ format: RUNG_FORMAT, rung: 1000, step, round: 1, exit: 0, wallMs: 500, peakMiB: 9000 });
    expect(costMeasures([line("reads"), line("calls"), line("profile: site build")])).toEqual([]);
    expect(costMeasures([line("check")]).map((measure) => measure.id)).toEqual(["check", "check: peak"]);
    expect(costMeasures([{ ...line("calls"), exit: 1 }])[0]?.faults).toEqual([{ targets: 1000, reason: "exit 1" }]);
  });

  it("gives no point for a round with a fault", () => {
    const lines: readonly RungLine[] = [
      { format: RUNG_FORMAT, rung: 1000, step: "check", round: 1, exit: null, wallMs: 1_800_000, fault: "time limit" },
      { format: RUNG_FORMAT, rung: 1000, step: "check", round: 2, exit: 1, wallMs: 5 },
    ];
    expect(costMeasures(lines)).toEqual([{ id: "check", unit: "ms", points: [], faults: [{ targets: 1000, reason: "time limit" }, { targets: 1000, reason: "exit 1" }] }]);
  });
});

describe("costLaw", () => {
  it("finds the form of a line with a base, and its interval holds the true cost at an unseen count", () => {
    const cost = (targets: number): number => 400 + 0.05 * targets;
    const found = law(linesOf("read", RUNGS, 3, cost));
    if (found.tag === "err") throw new Error(found.error);
    expect(found.value.form).toBe("linear");
    expect(found.value.growth.high).toBeLessThan(MOST_GROWTH);
    const at = costAt(found.value, 100_000);
    expect(at?.low).toBeLessThan(cost(100_000));
    expect(at?.high).toBeGreaterThan(cost(100_000));
  });

  // Each case is a test of its own, so each case has its own share of the CPU time.
  it.each([0, 1, 2, 3, 4, 5])("finds the exponent of a power at the seeded case %i", (index) => {
    const exponent = 0.6 + random(`rung-laws exponent ${String(index)}`).next() * 1.6;
    const found = law(linesOf(`power ${String(index)}`, [1000, 3000, 10_000, 30_000], 3, (targets) => 0.01 * targets ** exponent, 0.01), 40);
    if (found.tag === "err") throw new Error(found.error);
    expect(Math.abs(found.value.growth.value - exponent)).toBeLessThan(0.1);
  });

  it("gives a law with no interval for a size, which has one value at each rung", () => {
    const lines = RUNGS.map((rung): RungLine => ({ format: RUNG_FORMAT, rung, step: "sizes", round: 0, facts: { packBytes: 5000 + 500 * rung } }));
    const found = law(lines);
    if (found.tag === "err") throw new Error(found.error);
    expect(found.value).toMatchObject({ form: "linear", unit: "bytes", replicates: [] });
    expect(found.value.growth.low).toBeUndefined();
    expect(costAt(found.value, 1_000_000)?.value).toBeCloseTo(500_005_000, -3);
  });

  it("refuses two rungs, and a value of 0", () => {
    expect(law(linesOf("read", [1000, 10_000], 5, (targets) => targets))).toEqual({ tag: "err", error: "2 rungs have a value, and a law needs 3" });
    expect(law(linesOf("read", RUNGS, 3, () => 0))).toEqual({ tag: "err", error: "a value is not more than 0" });
  });
});

const base: CostLaw = { measure: "check", unit: "MiB", form: "linear", constants: { base: 0, slope: 1 }, replicates: [], from: 1000, to: 10_000, heldOut: 0.1, growth: { value: 1 } };

describe("the answers of the gates", () => {
  it("compares the interval of a cost with its limit", () => {
    expect(verdictOf({ value: 8, low: 7, high: 9 }, 10)).toBe("within");
    expect(verdictOf({ value: 8, low: 7, high: 11 }, 10)).toBe("cannot decide");
    expect(verdictOf({ value: 12, low: 9, high: 13 }, 10)).toBe("cannot decide");
    expect(verdictOf({ value: 12, low: 11, high: 13 }, 10)).toBe("above");
    expect(verdictOf({ value: 10 }, 10)).toBe("within");
  });

  it("gives no pass for a cost of a law with no known error, and still compares its growth", () => {
    expect(growthVerdict({ ...base, heldOut: Number.NaN, growth: { value: 2 } })).toBe("above");
    expect(verdictOf(costBeyond({ ...base, heldOut: Number.NaN }, 1_000_000) ?? { value: 0 }, 1000)).toBe("cannot decide");
  });

  it("gives the growth of a live heap an interval from the error of one measure, in place of a firm answer", () => {
    const heap: CostLaw = { ...base, measure: "heap: check: liveHeapBytes", unit: "bytes" };
    const limit = mostGrowth("bytes", heap.from, heap.to);
    expect(growthVerdict(heap)).toBe("within");
    // A live heap that is 10% too large at the last rung adds 0.041 to the growth over a factor of 10
    expect(growthVerdict({ ...heap, growth: { value: limit + 0.04 } })).toBe("cannot decide");
    expect(growthVerdict({ ...heap, growth: { value: limit + 0.05 } })).toBe("above");
    expect(growthVerdict({ ...base, unit: "bytes", growth: { value: limit + 0.04 } })).toBe("above");
  });

  it("gives no answer for the growth of a time or a memory peak with no interval, and one for a size", () => {
    expect(growthVerdict(base)).toBe("cannot decide");
    expect(growthVerdict({ ...base, unit: "bytes" })).toBe("within");
    expect(growthVerdict({ ...base, growth: { value: 2 } })).toBe("above");
    expect(growthVerdict({ ...base, growth: { value: 1, low: 0.9, high: 1.1 } })).toBe("within");
    expect(growthVerdict({ ...base, growth: { value: 1.2, low: 0.9, high: 1.6 } })).toBe("cannot decide");
  });

  it("adds the error of a law to a cost outside its rungs, so a cost 2% over a limit with an error of 10% is no stop", () => {
    const found = law(linesOf("read", RUNGS, 3, (targets) => 400 + 0.05 * targets));
    if (found.tag === "err") throw new Error(found.error);
    const wide = { ...found.value, heldOut: 0.1 };
    expect(costBeyond(wide, 10_000)).toEqual(costAt(wide, 10_000));
    const [near, far] = [costAt(wide, 1_000_000), costBeyond(wide, 1_000_000)];
    expect(far?.low).toBeCloseTo((near?.low ?? 0) * 0.9, 6);
    expect(far?.high).toBeCloseTo((near?.high ?? 0) * 1.1, 6);
    const size = { ...wide, replicates: [] };
    expect(verdictOf(costAt(size, 1_000_000) ?? { value: 0 }, (near?.value ?? 0) / 1.02)).toBe("above");
    expect(verdictOf(costBeyond(size, 1_000_000) ?? { value: 0 }, (near?.value ?? 0) / 1.02)).toBe("cannot decide");
  });
});

describe("costLaws", () => {
  // The times of the target query of 1,012, 3,047 and 10,077 targets on one computer, before and after its index.
  const before = new Map([[1000, 155], [3000, 1203], [10_000, 24_050]]);
  const after = new Map([[1000, 27], [3000, 89], [10_000, 339]]);

  it("fails for the target query before its index, and passes for the query after it", () => {
    const fails = costLaws(linesOf("targets", RUNGS, 2, (rung) => before.get(rung) ?? 0), [], 40);
    expect(fails.problems).toHaveLength(1);
    expect(fails.problems[0]).toContain("targets: the cost grows with the power");
    expect(costLaws(linesOf("targets", RUNGS, 2, (rung) => after.get(rung) ?? 0), [], 40).problems).toEqual([]);
  });

  it("accepts the times of rungs on computers of different speed, and refuses the same growth of a size", () => {
    // Two CI runs of the same `git add`. The computer of the last rung was two times slower in the second run.
    const runs = [[137.3, 482.4, 1117.4], [111.8, 550.4, 2340.8]];
    for (const values of runs) {
      const lines = RUNGS.map((rung, index): RungLine => ({ format: RUNG_FORMAT, rung, step: "git add", round: 1, exit: 0, wallMs: values[index] ?? 0 }));
      expect(costLaws(lines).problems).toEqual([]);
    }
    const sizes = RUNGS.map((rung, index): RungLine => ({ format: RUNG_FORMAT, rung, step: "sizes", round: 0, facts: { packBytes: runs[1]?.[index] ?? 0 } }));
    expect(costLaws(sizes).problems).toHaveLength(1);
  });

  it("allows less for the speed of a computer over a longer span of the rungs", () => {
    expect(mostGrowth("ms", 1000, 10_000)).toBeCloseTo(1.6, 2);
    expect(mostGrowth("ms", 1000, 100_000)).toBeCloseTo(1.45, 2);
    expect(mostGrowth("MiB", 1000, 10_000)).toBe(MOST_GROWTH);
  });

  it("fails for a step with a fault and for a goal rung with no line", () => {
    const lines: readonly RungLine[] = [...linesOf("read", RUNGS, 2, (targets) => targets), { format: RUNG_FORMAT, rung: 10_000, step: "page", round: 1, fault: "the site has no build" }];
    expect(costLaws(lines, [...RUNGS, 30_000], 40).problems).toEqual(["The rung 30,000 has no line.", "page: a fault at 10,000 targets: the site has no build."]);
  });

  it("fails for a rung that is not near its goal, and for goals with no law", () => {
    // The three goals of a pull request on 2026-12-24. The real records had 5,975 targets, so the first two rungs had one size.
    const counts = new Map([[1000, 5975], [3000, 5975], [10_000, 10_001]]);
    const lines = RUNGS.flatMap((rung): readonly RungLine[] => {
      const targets = counts.get(rung) ?? 0;
      return [{ format: RUNG_FORMAT, rung, step: "sizes", round: 0, facts: { targets } }, { format: RUNG_FORMAT, rung, step: "check", round: 1, exit: 0, wallMs: targets / 10 }];
    });
    expect(costLaws(lines, RUNGS).problems).toEqual([
      "The rung 1,000 has 5,975 targets. The most difference is 25%.",
      "The rung 3,000 has 5,975 targets. The most difference is 25%.",
      "No measure has a law, so the gate compared nothing. 2 rungs have a value, and a law needs 3.",
    ]);
    // A run of one or two rungs has no law by its plan, so it is no problem.
    expect(costLaws(lines, [10_000]).problems).toEqual([]);
  });

  it("reads a fault of a rung over the gated counts as a measure", () => {
    const lines: readonly RungLine[] = [...linesOf("read", RUNGS, 2, (targets) => targets), { format: RUNG_FORMAT, rung: 1_000_000, step: "site build", round: 1, fault: "exit 134" }];
    expect(costLaws(lines, [], 40).problems).toEqual([]);
  });

  it("gives a table with the mark of a count outside the rungs and the measures with no law", () => {
    const text = lawTable(costLaws([...linesOf("read", RUNGS, 3, (targets) => 100 + targets), ...linesOf("short", [1000], 3, () => 5)]), [10_000, 1_000_000]);
    expect(text).toContain("| read | linear |");
    expect(text).toMatch(/\| read \| linear \| [^|]+ \| within \|/);
    expect(text).toContain("The gate of the growth: 1 within, 0 above, 0 cannot decide.");
    expect(text).toMatch(/\) \| [0-9.]+ s \([0-9.]+ s to [0-9.]+ s\) \* \|/);
    // The table and the limits of a large rung give one interval for one cost
    const wide = { ...(costLaws(linesOf("read", RUNGS, 1, (targets) => 100 + targets, 0)).laws[0] ?? base), heldOut: 0.5 };
    expect(lawTable({ laws: [wide], without: [], problems: [] }, [1_000_000])).toContain("| 1000.10 s (500.05 s to 1500.15 s) * |");
    expect(text).toContain("- short: 1 rungs have a value, and a law needs 3.");
    expect(lawTable(costLaws([]), [1])).toBe("No measure has a law. No rung has a line.");
  });
});
