import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { random } from "@mark1russell7/rigor-generators";
import { describe, expect, it } from "vitest";
import { costLaws } from "./rung-laws.ts";
import { cutByBudget, faultReason, HEAP_ROOM, heapMiB, heapProblems, limitReads, limitText, memoryStop, memoryStopText, runnerLimits, skipReason, STANDARD_RUNNER, stepArgv, usableMemoryMiB } from "./rung-limits.ts";
import { HEAP_FLAG } from "./rung-report.ts";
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
    const stops = limitReads(laws, 1_000_000).filter((read) => read.verdict === "above");
    expect(stops.map((read) => `${read.step}: ${read.what}`)).toEqual(["site build: memory", "git clone --depth 1: disk", "site: size on GitHub Pages"]);
    const text = limitText(laws, 1_000_000);
    expect(text).toContain("The first stop at 1,000,000 targets is `site build`, because of its memory.");
    expect(text).toContain("A larger runner measures the steps");
    expect(text).toContain("| site build | memory |");
  });

  it("finds no stop at a count that the rungs measured", () => {
    expect(limitReads(laws, 10_000).filter((read) => read.verdict !== "within")).toEqual([]);
    expect(limitText(laws, 10_000)).toContain("The laws show no step that stops at 10,000 targets");
    expect(limitText([], 10_000)).toBe("No law tells the costs of 10,000 targets.");
  });

  it("shows a cost whose law has no known error, and does not call it a pass", () => {
    const open = laws.map((law) => (law.measure === "check: peak" ? { ...law, heldOut: Number.NaN } : law));
    expect(limitReads(open, 1_000_000).find((read) => read.step === "check" && read.what === "memory")?.verdict).toBe("cannot decide");
    expect(limitText(open, 1_000_000)).toMatch(/\| check \| memory \| [^|]+\(not known to not known\) \| [^|]+ \| cannot decide \|/);
  });

  it("says that the laws do not tell when only the high end is over the limit", () => {
    const peak = limitReads(laws, 1_000_000).find((read) => read.step === "check" && read.what === "time");
    const between = ((peak?.cost.value ?? 0) + (peak?.cost.high ?? 0)) / 2;
    const read = limitReads(laws, 1_000_000, { ...STANDARD_RUNNER, stepMs: between }).find((other) => other.step === "check" && other.what === "time");
    expect(read?.verdict).toBe("cannot decide");
  });
});

describe("the heap of a step", () => {
  it("is the limit of the memory reads, so a peak between the heap and the memory of the runner is a stop", () => {
    const { laws } = costLaws(lines(0.0135, 8000, 2000), [], RUNS);
    const read = limitReads(laws, 1_000_000).find((other) => other.step === "site build" && other.what === "memory");
    expect(read?.cost.value).toBeLessThan(STANDARD_RUNNER.memoryMiB);
    expect(read).toMatchObject({ limit: 12_288, verdict: "above" });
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

describe("the need of memory of a step", () => {
  /** This function gives the lines of a check with a peak and a live heap for each target, in MiB. One round starts no bootstrap. */
  const withHeap = (peak: number, live: number): readonly RungLine[] =>
    RUNGS.flatMap((rung) => [
      { format: RUNG_FORMAT, rung, step: "check", round: 1, exit: 0, wallMs: 101, peakMiB: 201 + peak * rung },
      { format: RUNG_FORMAT, rung, step: "heap: check", round: 1, exit: 0, wallMs: 900, peakMiB: 900, facts: { liveHeapBytes: (30 + live * rung) * 2 ** 20 } },
    ]);
  const verdict = (peak: number, live: number): string | undefined => limitReads(costLaws(withHeap(peak, live), [], RUNS).laws, 1_000_000).find((read) => read.what === "memory")?.verdict;

  it("comes from the live heap, so a memory peak over the heap limit is no stop on its own", () => {
    expect(verdict(0.02, 0.006)).toBe("within");
    expect(verdict(0.02, 0.01)).toBe("cannot decide");
    expect(verdict(0.03, 0.02)).toBe("above");
  });

  it("gives the count of targets at which the heap stops the step, with its two ends", () => {
    const { laws } = costLaws(withHeap(0.02, 0.02), [], RUNS);
    const stop = memoryStop(laws, "check");
    const heap = heapMiB(STANDARD_RUNNER.memoryMiB);
    // The live heap is 30 MiB and 0.02 MiB for each target, and the law has almost no error
    expect((stop?.stops ?? 0) / ((heap - 30) / 0.02)).toBeCloseTo(1, 2);
    expect((stop?.holds ?? 0) / ((heap / HEAP_ROOM - 30) / 0.02)).toBeCloseTo(1, 2);
    expect(stop?.over).toBeGreaterThanOrEqual(stop?.stops ?? Infinity);
    const verdictAt = (targets = 0): string | undefined => limitReads(laws, targets).find((read) => read.what === "memory")?.verdict;
    expect([verdictAt(stop?.holds), verdictAt((stop?.holds ?? 0) + 1), verdictAt(stop?.over)]).toEqual(["within", "cannot decide", "above"]);
    expect(memoryStopText(laws)).toContain(`| check | ${(stop?.holds ?? 0).toLocaleString("en-US")} | `);
  });

  it("gives no count for a step with no law of its live heap, because a peak is not a need", () => {
    const { laws } = costLaws(withHeap(0.02, 0.02).filter((line) => line.step === "check"), [], RUNS);
    expect(memoryStop(laws, "check")).toBeUndefined();
    expect(memoryStopText(laws)).toBe("No step has a law of its live heap.");
  });

  it("tells that a small step holds up to the end of the search", () => {
    const { laws } = costLaws(withHeap(0.0002, 0.0001), [], RUNS);
    expect(memoryStop(laws, "check")).toEqual({ step: "check", most: 3_000_000, holds: undefined, stops: undefined, over: undefined });
    expect(memoryStopText(laws)).toContain("| check | over 3,000,000 | over 3,000,000 | over 3,000,000 |");
  });

  it("is a problem of the gate for a rung that builds the site and does not measure its live heap", () => {
    const build = (rung: number, step: string): RungLine => ({ format: RUNG_FORMAT, rung, step, round: 1, exit: 0, wallMs: 1 });
    const plain = [build(1000, "site build"), build(1000, "heap: site build"), build(3000, "site build")];
    expect(heapProblems(plain)).toEqual(["The rung 3,000 has no measure of the live heap of `site build`: it has no line."]);
    const skipped: RungLine = { format: RUNG_FORMAT, rung: 3000, step: "heap: site build", round: 1, skipped: "the time budget of the rung is used" };
    expect(heapProblems([...plain, skipped])).toEqual(["The rung 3,000 has no measure of the live heap of `site build`: the time budget of the rung is used."]);
    expect(heapProblems([...plain, { ...build(3000, "heap: site build"), fault: "time limit" }])).toEqual(["The rung 3,000 has no measure of the live heap of `site build`: time limit."]);
    expect(heapProblems([build(1000, "check")])).toEqual([]);
  });

  it("has a law, and the time and the peak of the step that measures it have none", () => {
    expect(costLaws(withHeap(0.02, 0.006), [], RUNS).laws.map((law) => law.measure)).toEqual(["check", "check: peak", "heap: check: liveHeapBytes"]);
  });

  it("comes from the report of a real step: the live heap holds the kept memory, and not the freed memory", () => {
    const folder = mkdtempSync(join(tmpdir(), "rung-report-"));
    try {
      const file = join(folder, "report.json");
      // 20 MiB stay in use, and approximately 80 MiB are freed
      const program = "const list = (n) => Array.from({ length: n * 131072 }, (_, i) => i + 0.5); globalThis.kept = list(20); for (let i = 0; i < 8; i += 1) list(10);";
      const reporter = join(import.meta.dirname, "rung-report.ts");
      const factsWith = (...flags: string[]): { readonly liveHeapBytes?: number } => {
        const [command = "", ...args] = stepArgv(reporter, ["-e", program], 4096, flags);
        const run = spawnSync(command, args, { encoding: "utf8", env: { ...process.env, RUNG_REPORT: file } });
        expect(run.stderr).toBe("");
        return (JSON.parse(readFileSync(file, "utf8")) as { facts: { liveHeapBytes?: number } }).facts;
      };
      const live = factsWith(HEAP_FLAG).liveHeapBytes ?? 0;
      expect(live).toBeGreaterThan(20 * 2 ** 20);
      expect(live).toBeLessThan(100 * 2 ** 20);
      expect(factsWith().liveHeapBytes).toBeUndefined();
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("runnerLimits", () => {
  const grow = (rung: number, facts: Readonly<Record<string, number>>): RungLine => ({ format: RUNG_FORMAT, rung, step: "grow", round: 0, facts });

  it("gives the least memory, disk and count of files of the runners of the rungs", () => {
    const run = [grow(1000, { memoryMiB: 16_000, freeDiskBytes: 9e10, freeFiles: 5e6 }), grow(10_000, { memoryMiB: 15_990, freeDiskBytes: 9.1e10, freeFiles: 4e6 })];
    expect(runnerLimits(run)).toEqual({ ...STANDARD_RUNNER, memoryMiB: 15_990, diskBytes: 9e10, diskFiles: 4e6 });
    expect(runnerLimits([])).toEqual(STANDARD_RUNNER);
    // A file system that makes its inodes on demand tells 0 free ones
    expect(runnerLimits([grow(1000, { freeFiles: 0 })]).diskFiles).toBeUndefined();
  });

  it("takes the free disk of the step `sizes` for the lines of an older run", () => {
    expect(runnerLimits([grow(1000, {}), { format: RUNG_FORMAT, rung: 1000, step: "sizes", round: 0, facts: { freeDiskBytes: 8e10 } }]).diskBytes).toBe(8e10);
  });

  it("changes the answer of the disk, and adds the count of files", () => {
    const { laws } = costLaws(RUNGS.flatMap((rung) => lines(0.001, 8000, 100).filter((line) => line.rung === rung && line.round <= 1).map((line): RungLine => (line.step === "sizes" ? { ...line, facts: { ...line.facts, records: 3 * rung } } : line))), [], RUNS);
    const clone = (limits: Parameters<typeof limitReads>[2]): readonly string[] => limitReads(laws, 1_000_000, limits).filter((read) => read.step.startsWith("git clone") && read.what !== "time").map((read) => `${read.what}: ${read.verdict}`);
    expect(clone(STANDARD_RUNNER)).toEqual(["disk: above"]);
    expect(clone({ ...STANDARD_RUNNER, diskBytes: 9e10, diskFiles: 5e6 })).toEqual(["disk: within", "count of files: above"]);
  });
});

describe("faultReason", () => {
  it("gives the fatal error of a real step with no memory left, and not its last stack frame", () => {
    const program = "const kept = []; for (;;) kept.push(new Array(1000).fill(0.5));";
    const { stderr, status } = spawnSync(process.execPath, ["--max-old-space-size=20", "-e", program], { encoding: "utf8" });
    expect(status).not.toBe(0);
    expect(faultReason(stderr)).toMatch(/^FATAL ERROR: .*JavaScript heap out of memory/);
  }, 30_000);

  it("gives the last line of another fault, with 300 characters at most", () => {
    expect(faultReason("a warning\nrung-step: the ontology has no function\n")).toBe("rung-step: the ontology has no function");
    expect(faultReason("x".repeat(400))).toHaveLength(300);
    expect(faultReason("")).toBe("");
  });
});

describe("cutByBudget", () => {
  it("takes the stop of a step that measures again for a skip only when the budget made its time shorter", () => {
    const cut = { timedOut: true, measuresAgain: true, leftMs: 5000, stepMs: 60_000 };
    expect(cutByBudget(cut)).toBe(true);
    expect(cutByBudget({ ...cut, leftMs: 70_000 })).toBe(false);
    expect(cutByBudget({ ...cut, measuresAgain: false })).toBe(false);
    expect(cutByBudget({ ...cut, timedOut: false })).toBe(false);
  });
});

describe("skipReason", () => {
  const free = { round: 1, elapsedMs: 0, budgetMs: 100_000 };

  it("starts a step that has time and disk, and skips each other step with its reason", () => {
    expect(skipReason(free)).toBeUndefined();
    expect(skipReason({ ...free, round: 2, lastMs: 5000, lastFault: false })).toBeUndefined();
    expect(skipReason({ ...free, round: 2, lastMs: 5000, lastFault: true })).toBe("the round before had a fault");
    expect(skipReason({ ...free, plainFault: false, lastMs: 5000 })).toBeUndefined();
    expect(skipReason({ ...free, plainFault: true })).toBe("the step that it measures has no value");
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
