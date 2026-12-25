import { spawnSync } from "node:child_process";
import { random } from "@mark1russell7/rigor-generators";
import { describe, expect, it } from "vitest";
import { costLaws } from "./rung-laws.ts";
import { heapMiB, limitReads, limitText, skipReason, STANDARD_RUNNER, stepArgv, usableMemoryMiB } from "./rung-limits.ts";
import { RUNG_FORMAT, type RungLine } from "./rungs.ts";

const RUNGS = [1000, 3000, 10_000, 30_000];

/** The runs of each bootstrap: an interval of 95% needs 40 values, and more runs only cost CPU time in a test. */
const RUNS = 40;

/** This function gives the lines of a rung set: a check of 0.03 ms a target, a build with `peak` MiB a target, and the sizes. */
function lines(peak: number, diskBytes: number, distBytes: number): readonly RungLine[] {
  return RUNGS.flatMap((rung): readonly RungLine[] => [
    ...[1, 2].map((round): RungLine => ({ format: RUNG_FORMAT, rung, step: "check", round, exit: 0, wallMs: 400 + 0.03 * rung + round, peakMiB: 100 })),
    ...[1, 2].map((round): RungLine => ({ format: RUNG_FORMAT, rung, step: "site build", round, exit: 0, wallMs: 9000 + rung + round, peakMiB: 200 + peak * rung })),
    { format: RUNG_FORMAT, rung, step: "sizes", round: 0, facts: { targets: rung, diskBytes: diskBytes * rung, packBytes: 500 * rung } },
    { format: RUNG_FORMAT, rung, step: "payload", round: 0, facts: { distBytes: distBytes * rung } },
  ]);
}

describe("limitReads", () => {
  // The tests read the same laws, so the fit starts one time.
  const { laws } = costLaws(lines(0.1, 8000, 2000), [], RUNS);

  it("gives the memory of the build as the first stop, before the disk and the size of the site", () => {
    const stops = limitReads(laws, 1_000_000).filter((read) => read.read === "stops");
    expect(stops.map((read) => `${read.step}: ${read.what}`)).toEqual(["site build: memory", "git clone --depth 1: disk", "site: size on GitHub Pages"]);
    const text = limitText(laws, 1_000_000);
    expect(text).toContain("The first stop at 1,000,000 targets on a standard runner is `site build`, because of its memory.");
    expect(text).toContain("A larger runner measures the steps");
    expect(text).toContain("| site build | memory |");
  });

  it("finds no stop at a count that the rungs measured", () => {
    expect(limitReads(laws, 10_000).filter((read) => read.read !== "passes")).toEqual([]);
    expect(limitText(laws, 10_000)).toContain("The laws show no step that stops at 10,000 targets");
    expect(limitText([], 10_000)).toBe("No law tells the costs of 10,000 targets.");
  });

  it("says that the laws do not tell when only the high end is over the limit", () => {
    const peak = limitReads(laws, 1_000_000).find((read) => read.step === "check" && read.what === "time");
    const between = ((peak?.cost.value ?? 0) + (peak?.cost.high ?? 0)) / 2;
    const read = limitReads(laws, 1_000_000, { ...STANDARD_RUNNER, stepMs: between }).find((other) => other.step === "check" && other.what === "time");
    expect(read?.read).toBe("open");
  });
});

describe("the heap of a step", () => {
  it("is the limit of the memory reads, so a peak between the heap and the memory of the runner is a stop", () => {
    const { laws } = costLaws(lines(0.0135, 8000, 2000), [], RUNS);
    const read = limitReads(laws, 1_000_000).find((other) => other.step === "site build" && other.what === "memory");
    expect(read?.cost.value).toBeLessThan(STANDARD_RUNNER.memoryMiB);
    expect(read).toMatchObject({ limit: 12_288, read: "stops" });
  });

  it("starts the step with this heap, and not with the default of V8", () => {
    const [command = "", ...args] = stepArgv("node:v8", ["-p", "require('node:v8').getHeapStatistics().heap_size_limit / 2 ** 20"], 16 * 1024);
    const { stdout } = spawnSync(command, args, { encoding: "utf8" });
    expect(Number(stdout)).toBeGreaterThanOrEqual(heapMiB(16 * 1024));
  });

  it("comes from no more than the memory that this process can use", () => {
    expect(usableMemoryMiB()).toBeGreaterThan(0);
    expect(heapMiB(usableMemoryMiB())).toBeLessThan(usableMemoryMiB());
  });
});

describe("skipReason", () => {
  const free = { round: 1, elapsedMs: 0, budgetMs: 100_000 };

  it("starts a step that has time and disk, and skips each other step with its reason", () => {
    expect(skipReason(free)).toBeUndefined();
    expect(skipReason({ ...free, round: 2, lastMs: 5000, lastFault: false })).toBeUndefined();
    expect(skipReason({ ...free, round: 2, lastMs: 5000, lastFault: true })).toBe("the round before had a fault");
    expect(skipReason({ ...free, elapsedMs: 100_000 })).toBe("the time budget of the rung is used");
    expect(skipReason({ ...free, round: 2, elapsedMs: 60_000, lastMs: 50_000 })).toBe("the round before took 50.00 s, and the budget has 40.00 s");
    expect(skipReason({ ...free, freeBytes: 2 ** 20, needBytes: 2 ** 21 })).toBe("the step needs 2.0 MiB of disk, and 1.0 MiB is free");
  });

  it("starts no step after the end of the budget, for each seeded set of step times", () => {
    const rng = random("rung-limits budget");
    for (let index = 0; index < 50; index += 1) {
      const budgetMs = rng.int(1000, 100_000);
      let elapsedMs = 0;
      for (let round = 1; round <= 9; round += 1) {
        const lastMs = round === 1 ? undefined : rng.int(1, 40_000);
        if (skipReason({ round, elapsedMs, budgetMs, lastMs }) !== undefined) continue;
        expect(elapsedMs).toBeLessThan(budgetMs);
        if (lastMs !== undefined) expect(elapsedMs + lastMs).toBeLessThanOrEqual(budgetMs);
        elapsedMs += lastMs ?? rng.int(1, 40_000);
      }
    }
  });
});
