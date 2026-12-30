import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { busyMs, GC_TRACE, gcParts, gcProblems, gcRounds, LEAST_GC_ROUNDS } from "./rung-gc.ts";
import { costLaws, growthVerdict } from "./rung-laws.ts";
import { RUNG_FORMAT, type RungLine } from "./rungs.ts";

const RUNGS = [1000, 10_000, 30_000, 100_000];

/** The rounds of `git gc` at each rung, in seconds. One round at 100,000 targets is on a slow disk. */
const SECONDS: Readonly<Record<number, readonly number[]>> = { 1000: [0.29, 0.28, 0.34], 10_000: [2.4, 2.5, 3.1], 30_000: [6.8, 7.9, 7.4], 100_000: [24, 26, 59] };

/** This function gives the lines of the first `rounds` rounds of each rung. */
function gcLines(rounds: number): readonly RungLine[] {
  return RUNGS.flatMap((rung) => (SECONDS[rung] ?? []).slice(0, rounds).map((seconds, index): RungLine => ({ format: RUNG_FORMAT, rung, step: "git gc", round: index + 1, exit: 0, wallMs: seconds * 1000, facts: { prepareMs: seconds * 700, writeMs: 1, removeMs: 1, cpuMs: 1 } })));
}

/** This function gives the lines of `git add` of the first `rounds` rounds of each rung. */
function addLines(rounds: number): readonly RungLine[] {
  return gcLines(rounds).map((line) => ({ ...line, step: "git add", facts: {} }));
}

/** This function gives the lines of the first `count` full rounds of git of each rung. */
function rounds(count: number): readonly RungLine[] {
  return [...addLines(count), ...gcLines(count)];
}

describe("the rounds of git gc", () => {
  it("are three or more at each rung, also when the reads have one round", () => {
    expect([1, 2, 3, 5].map(gcRounds)).toEqual([3, 3, 3, 5]);
  });

  it("are a problem of the gate when a rung has fewer than three", () => {
    expect(gcProblems(rounds(1))).toHaveLength(2 * RUNGS.length);
    expect(gcProblems(rounds(2)).slice(0, 2)).toEqual(["The rung 1,000 has too few measured rounds of `git add`: 2 of 3.", "The rung 1,000 has too few measured rounds of `git gc`: 2 of 3."]);
    expect(gcProblems(rounds(3))).toEqual([]);
    expect(gcProblems([])).toEqual([]);
  });

  it("are a problem of the gate when a round did not start or had a fault", () => {
    const adds = addLines(3).filter(({ rung }) => rung === 1000);
    const [first, second, third] = gcLines(3).filter(({ rung }) => rung === 1000) as [RungLine, RungLine, RungLine];
    const skipped: RungLine = { format: RUNG_FORMAT, rung: 1000, step: "git gc", round: 2, skipped: "the step needs more disk" };
    expect(gcProblems([...adds, first, skipped, { ...skipped, round: 3 }])).toEqual(["The rung 1,000 has too few measured rounds of `git gc`: 1 of 3."]);
    expect(gcProblems([...adds, first, second, { ...third, fault: "time limit" }])).toEqual(["The rung 1,000 has too few measured rounds of `git gc`: 2 of 3."]);
    // A rung with no measure gives the law no point
    expect(gcProblems([...adds, { ...first, fault: "time limit" }, skipped])).toEqual([]);
  });

  it("are a problem of the gate when a round packs a copy of the objects of another round", () => {
    expect(gcProblems([...addLines(1), ...gcLines(3)])).toEqual(RUNGS.map((rung) => `The rung ${rung.toLocaleString("en-US")} has too few measured rounds of \`git add\`: 1 of 3.`));
  });

  it("give the law of git gc an interval, and one round gives none", () => {
    const law = (rounds: number): ReturnType<typeof costLaws>["laws"][number] | undefined => costLaws(gcLines(rounds)).laws.find(({ measure }) => measure === "git gc");
    expect(law(1)?.growth.high).toBeUndefined();
    const { growth } = law(LEAST_GC_ROUNDS) ?? {};
    expect(growth?.low).toBeLessThan(growth?.value ?? 0);
    expect(growth?.high).toBeGreaterThan(growth?.value ?? Infinity);
  });

  it("leave the parts of git gc without a law, because they are inside its time", () => {
    const { laws } = costLaws(gcLines(LEAST_GC_ROUNDS));
    expect(laws.map(({ measure }) => measure)).toEqual(["git gc"]);
    expect(laws.map(growthVerdict)).not.toContain("above");
  });
});

describe("gcParts", () => {
  const events = (...rows: readonly object[]): string => rows.map((row) => JSON.stringify(row)).join("\n");

  it("adds the parts over the packs, and takes the child processes out of the time of git repack", () => {
    const trace = events(
      { event: "cmd_name", sid: "a", name: "gc" },
      { event: "cmd_name", sid: "a/b", name: "repack" },
      { event: "region_leave", sid: "a/b/c", category: "pack-objects", label: "prepare-pack", t_rel: 4 },
      { event: "region_leave", sid: "a/b/c", category: "pack-objects", label: "write-pack-file", t_rel: 1 },
      { event: "region_leave", sid: "a/b/d", category: "pack-objects", label: "write-pack-file", t_rel: 0.5 },
      { event: "region_leave", sid: "a/b/c", category: "progress", label: "Compressing objects", t_rel: 3 },
      { event: "child_exit", sid: "a/b", t_rel: 5 },
      { event: "child_exit", sid: "a/b", t_rel: 0.5 },
      { event: "exit", sid: "a/b", t_abs: 7 },
      { event: "child_exit", sid: "a", t_rel: 7 },
      { event: "exit", sid: "a", t_abs: 7.5 },
    );
    expect(gcParts(trace)).toEqual({ prepareMs: 4000, writeMs: 1500, removeMs: 1500 });
  });

  it("gives no part for a trace with no event of a pack, and reads past a broken line", () => {
    expect(gcParts("")).toEqual({});
    expect(gcParts('null\n{"event":"region_le')).toEqual({});
    expect(gcParts(`{"event":\n${events({ event: "region_leave", category: "pack-objects", label: "prepare-pack", t_rel: 1 })}`)).toEqual({ prepareMs: 1000 });
  });

  it("reads the trace that the git of this computer writes", () => {
    const folder = mkdtempSync(join(tmpdir(), "rung-gc-"));
    try {
      const trace = join(folder, "trace.json");
      // The settings of the person who runs the test, for example a signature of each commit, do not change it
      const env = { ...process.env, GIT_CONFIG_GLOBAL: join(folder, "no-config"), GIT_CONFIG_NOSYSTEM: "1" };
      const git = (...args: readonly string[]): string => execFileSync("git", ["-c", "user.name=rungs", "-c", "user.email=rungs@example.invalid", "-c", "gc.auto=0", "-c", "maintenance.auto=false", ...args], { cwd: folder, encoding: "utf8", env: { ...env, ...(args[0] === "gc" ? { [GC_TRACE]: trace } : {}) } });
      git("init", "-q");
      for (let index = 0; index < 20; index += 1) writeFileSync(join(folder, `${String(index)}.txt`), `the text ${String(index)}\n`.repeat(50));
      git("add", "-A");
      git("commit", "-q", "-m", "files");
      const start = performance.now();
      git("gc", "-q");
      const wall = performance.now() - start;
      const { prepareMs = 0, writeMs = 0, removeMs = 0 } = gcParts(readFileSync(trace, "utf8"));
      expect(Math.min(prepareMs, writeMs, removeMs)).toBeGreaterThan(0);
      expect(prepareMs + writeMs + removeMs).toBeLessThan(wall);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});

describe("busyMs", () => {
  it("adds the work of each processor and leaves the idle time out", () => {
    const processor = { model: "", speed: 0, times: { user: 1, nice: 2, sys: 3, irq: 4, idle: 1000 } };
    expect(busyMs([processor, processor])).toBe(20);
    expect(busyMs()).toBeGreaterThan(0);
  });
});
