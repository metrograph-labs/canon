import { Readable } from "node:stream";
import { createInterface } from "node:readline";
import { describe, expect, it } from "vitest";
import type { CommandRecord, CommandStop, CommandVerdict } from "./commands.ts";
import {
  addRunLines,
  CHECK_RUNS,
  COMMAND_RUN_FORMAT,
  COMMAND_RUN_FORMATS,
  CommandRunError,
  limitsOf,
  modelOf,
  LOWER_COMMITS,
  LOWER_DAYS,
  parseRunLine,
  proposalsOf,
  reportOfLimits,
  runLineOf,
  withLimits,
  writesOf,
  type CommandLimit,
  type RunLabel,
  type RunMeasures,
} from "./limits.ts";

const MIB = 1024 * 1024;

/** The label of one run with made-up values. */
const LABEL: RunLabel = { run: "47-1-1", commit: "0123abc", at: "2026-12-04T16:50:09.000Z" };

/** This function gives a command record with made-up values. */
function command(id: string, more: Partial<CommandRecord> = {}): CommandRecord {
  return { id, summary: "A made-up command.", argv: ["pnpm", id], memoryMiB: 512, cpus: 2, limitSeconds: 600, network: false, after: [], ...more };
}

/** This function gives a verdict with made-up values. */
function verdict(id: string, more: Partial<CommandVerdict> = {}): CommandVerdict {
  return { id, argv: ["pnpm", id], memoryMiB: 512, cpus: 2, limitSeconds: 600, network: false, state: "passed", seconds: 10, peakBytes: 100 * MIB, ...more };
}

/** One run of a command: its peak and working set in MiB, its time, its state and stop, and its memory limit. */
interface Spec {
  readonly peak?: number;
  readonly set?: number;
  readonly seconds?: number;
  readonly state?: CommandVerdict["state"];
  readonly stop?: CommandStop;
  readonly memoryMiB?: number;
  readonly limitSeconds?: number;
  readonly speed?: number;
}

/**
 * This function gives the lines of the runs of one command, one run for each spec. Each run has its own commit. The
 * runs go round `days` days of November 2026.
 */
function lines(id: string, specs: readonly Spec[], options: { readonly days?: number; readonly memoryMiB?: number; readonly prefix?: string } = {}): string[] {
  const days = options.days ?? LOWER_DAYS;
  return specs.map((spec, index) => {
    const state = spec.state ?? "passed";
    const day = String(1 + (index % days)).padStart(2, "0");
    const label: RunLabel = { run: `${options.prefix ?? "run-"}${index}`, commit: `commit-${index}`, at: `2026-11-${day}T06:52:00.000Z`, ...(spec.speed === undefined ? {} : { opsPerSecond: spec.speed }) };
    const { seconds: _seconds, peakBytes: _peak, ...skip } = verdict(id, { memoryMiB: spec.memoryMiB ?? options.memoryMiB ?? 512, state });
    if (state === "skipped") return runLineOf(skip, label);
    return runLineOf(
      verdict(id, {
        memoryMiB: spec.memoryMiB ?? options.memoryMiB ?? 512,
        state,
        limitSeconds: spec.limitSeconds ?? 600,
        seconds: spec.seconds ?? 12,
        peakBytes: (spec.peak ?? 100) * MIB,
        ...(spec.set === undefined ? {} : { workingSetBytes: spec.set * MIB }),
        ...(spec.stop === undefined ? {} : { stop: spec.stop }),
      }),
      label,
    );
  });
}

/** This function gives the one limit of a list, and throws for a list of a different length. */
function one(limits: readonly CommandLimit[]): CommandLimit {
  const [limit] = limits;
  if (limit === undefined || limits.length !== 1) throw new Error(`The list has ${limits.length} limits, not 1.`);
  return limit;
}

/** This function gives `count` passed runs: peaks from `peak` to `peak + 8` MiB, working sets 10 MiB lower, times from 10 to 14 s. */
function steady(count: number, peak = 100): Spec[] {
  return Array.from({ length: count }, (_, index) => ({ peak: peak + 2 * (index % 5), set: peak - 10 + 2 * (index % 5), seconds: 10 + (index % 5) }));
}

/** This function gives the lines of a stream of byte chunks, as the limits tool reads a file. */
function linesOf(chunks: readonly Buffer[]): AsyncIterable<string> {
  return createInterface({ input: Readable.from(chunks), crlfDelay: Infinity });
}

/** This function gives the measures of lines of text, one chunk for each line. */
async function measuresOf(text: readonly string[]): Promise<RunMeasures> {
  const measures: RunMeasures = new Map();
  await addRunLines(measures, linesOf(text.map((line) => Buffer.from(`${line}\n`))), "runs.jsonl");
  return measures;
}

/** This function gives a line of an older format from a line of the format of this tool, with no fields of the format 3. */
function older(line: string, format: "canon-command-run/1" | "canon-command-run/2"): string {
  const { commit: _commit, at: _at, stop: _stop, ...rest } = JSON.parse(line) as Record<string, unknown>;
  return JSON.stringify({ ...rest, format });
}

describe("runLineOf and parseRunLine", () => {
  it("give the same run back, with the commit, the time and the stop, and no tail and no argv in the line", () => {
    const line = runLineOf(verdict("command.a", { state: "failed", stop: "memory", tail: "secret output", seconds: 12.5, peakBytes: 123, workingSetBytes: 45 }), LABEL);
    expect(COMMAND_RUN_FORMAT).toBe("canon-command-run/4");
    const run = { run: "47-1-1", commit: "0123abc", at: "2026-12-04T16:50:09.000Z", id: "command.a", state: "failed", memoryMiB: 512, limitSeconds: 600, stop: "memory", seconds: 12.5, peakBytes: 123, workingSetBytes: 45 };
    expect(JSON.parse(line)).toEqual({ format: COMMAND_RUN_FORMAT, ...run });
    expect(parseRunLine(line, "a:1")).toEqual(run);
    // A stop goes only on a failed line.
    expect(JSON.parse(runLineOf(verdict("command.a", { stop: "time" }), LABEL))).not.toHaveProperty("stop");
  });

  it("reads the lines of the formats 1 and 2, which have no commit, no time and no stop", () => {
    expect(COMMAND_RUN_FORMATS).toEqual(["canon-command-run/1", "canon-command-run/2", "canon-command-run/3", "canon-command-run/4"]);
    const line = runLineOf(verdict("command.a", { seconds: 12.5, peakBytes: 123 }), LABEL);
    expect(parseRunLine(older(line, "canon-command-run/1"), "a:1")).toEqual({ run: "47-1-1", id: "command.a", state: "passed", memoryMiB: 512, limitSeconds: 600, seconds: 12.5, peakBytes: 123 });
    const set = runLineOf(verdict("command.a", { workingSetBytes: 45 }), LABEL);
    expect(parseRunLine(older(set, "canon-command-run/2"), "a:1")).toMatchObject({ workingSetBytes: 45 });
    expect(() => parseRunLine(older(set, "canon-command-run/1"), "a:1")).toThrow("the field workingSetBytes is not in the format canon-command-run/1.");
    expect(() => parseRunLine(JSON.stringify({ ...JSON.parse(line), format: "canon-command-run/2" }), "a:1")).toThrow("the field commit is not in the format canon-command-run/2.");
  });

  it("gives a skip with no time and no peak", () => {
    const { seconds: _seconds, peakBytes: _peak, ...skip } = verdict("command.b", { state: "skipped", reason: "The command did not start." });
    expect(parseRunLine(runLineOf(skip, LABEL), "a:1")).toEqual({ run: "47-1-1", commit: "0123abc", at: "2026-12-04T16:50:09.000Z", id: "command.b", state: "skipped", memoryMiB: 512, limitSeconds: 600 });
  });

  it("refuses a bad line with its place", () => {
    const good = JSON.parse(runLineOf(verdict("command.a"), LABEL)) as Record<string, unknown>;
    const bad = (change: Record<string, unknown>): string => JSON.stringify({ ...good, ...change });
    expect(() => parseRunLine("{", "a.jsonl:3")).toThrow(/^a\.jsonl:3: the line is not JSON/);
    expect(() => parseRunLine(bad({ format: "canon-command-run/0" }), "a:1")).toThrow("the line is not an object of the format canon-command-run/1 or canon-command-run/2 or canon-command-run/3 or canon-command-run/4.");
    expect(() => parseRunLine(bad({ state: "lost" }), "a:1")).toThrow("the field state is not passed, failed or skipped.");
    expect(() => parseRunLine(bad({ seconds: -1 }), "a:1")).toThrow("the field seconds is not a number of 0 or more.");
    expect(() => parseRunLine(bad({ peakBytes: "300" }), "a:1")).toThrow("the field peakBytes is not a number of 0 or more.");
    expect(() => parseRunLine(bad({ workingSetBytes: -1 }), "a:1")).toThrow("the field workingSetBytes is not a number of 0 or more.");
    expect(() => parseRunLine(bad({ seconds: null }), "a:1")).toThrow("the field seconds is not a number of 0 or more.");
    expect(() => parseRunLine(bad({ run: 7 }), "a:1")).toThrow("the field run is not a text.");
    expect(() => parseRunLine(bad({ commit: "" }), "a:1")).toThrow("the field commit is not a text that is not empty.");
    expect(() => parseRunLine(bad({ at: undefined }), "a:1")).toThrow("the field at is not a time in UTC");
    expect(() => parseRunLine(bad({ at: "2026-12-04 16:50:09" }), "a:1")).toThrow("the field at is not a time in UTC");
    expect(() => parseRunLine(bad({ at: "2026-13-40T16:50:09Z" }), "a:1")).toThrow("the field at is not a time in UTC");
    expect(() => parseRunLine(bad({ stop: "memory" }), "a:1")).toThrow("the field stop is not memory or time on a failed line.");
    expect(() => parseRunLine(bad({ state: "failed", stop: "heap" }), "a:1")).toThrow("the field stop is not memory or time on a failed line.");
    expect(() => parseRunLine(bad({ opsPerSecond: 0 }), "a:1")).toThrow("the field opsPerSecond is not a number above 0.");
    expect(() => parseRunLine(bad({ format: "canon-command-run/3", opsPerSecond: 1 }), "a:1")).toThrow("the field opsPerSecond is not in the format canon-command-run/3.");
    expect(() => parseRunLine("[]", "a:1")).toThrow(CommandRunError);
  });
});

describe("addRunLines", () => {
  it("reads chunks that cut a line and a character, with CRLF and empty lines", async () => {
    const text = `${runLineOf(verdict("command.a", { peakBytes: 5 * MIB, workingSetBytes: 3 * MIB }), { ...LABEL, run: "run→1" })}\r\n\r\n${runLineOf(verdict("command.a", { seconds: 11 }), { ...LABEL, run: "run→2" })}\n`;
    const bytes = Buffer.from(text);
    const arrow = bytes.indexOf(Buffer.from("→"));
    // The first cut comes after the first of the 3 bytes of the arrow. The other cuts come inside a line.
    const cuts = [0, arrow + 1, arrow + 20, bytes.length - 30, bytes.length];
    const chunks = cuts.slice(1).map((end, index) => bytes.subarray(cuts[index], end));
    expect(Buffer.concat(chunks).equals(bytes)).toBe(true);
    const measures: RunMeasures = new Map();
    expect(await addRunLines(measures, linesOf(chunks), "a.jsonl")).toBe(2);
    expect(measures.get("command.a")?.map((run) => [run.run, run.seconds, run.workingSetBytes])).toEqual([
      ["run→1", 10, 3 * MIB],
      ["run→2", 11, undefined],
    ]);
  });

  it("refuses a second line of one command in one run, with the file and the line", async () => {
    const line = runLineOf(verdict("command.a"), LABEL);
    await expect(measuresOf([line, "", line])).rejects.toThrow("runs.jsonl:3: the run 47-1-1 has a second line for command.a.");
  });
});

describe("limitsOf", () => {
  const record = command("command.a");

  it("proposes a lower limit of 3 quarters from passed runs on 20 commits over 14 days, under 2 times the worst peak", async () => {
    // The worst peak is 108 MiB with the spread 8 MiB: 116 MiB. The limit of 512 MiB is 2 times 116 MiB or more.
    const limit = one(limitsOf([record], await measuresOf(lines("command.a", steady(LOWER_COMMITS)))));
    expect(limit).toEqual({
      id: "command.a",
      memoryMiB: 512,
      limitSeconds: 600,
      runs: 20,
      others: 0,
      commits: 20,
      days: 14,
      peak: { worst: 108, spread: 8, measure: 116, median: 104, count: 20 },
      workingSet: { worst: 98, spread: 8, measure: 106, median: 94, count: 20 },
      time: { worst: 14, spread: 4, measure: 18, median: 12, count: 20 },
      change: { kind: "lower", to: 384 },
      notes: [],
    });
    expect(proposalsOf([limit])).toEqual({ "command.a": 384 });
    // A lower limit needs its check runs before a write.
    expect(writesOf([limit])).toEqual([]);
  });

  it("gives no lower limit from too few commits or days, or from a limit under 2 times the worst peak", async () => {
    const few = one(limitsOf([record], await measuresOf(lines("command.a", steady(LOWER_COMMITS - 1)))));
    expect(few.change).toBeUndefined();
    expect(few.notes).toEqual(["The passed runs are on 19 commits over 14 days. A lower limit needs 20 commits over 14 days."]);
    const short = one(limitsOf([record], await measuresOf(lines("command.a", steady(40), { days: LOWER_DAYS - 1 }))));
    expect(short.notes).toEqual(["The passed runs are on 40 commits over 13 days. A lower limit needs 20 commits over 14 days."]);
    // 231 MiB is under 2 times 116 MiB. 232 MiB is not.
    const tight = one(limitsOf([command("command.a", { memoryMiB: 231 })], await measuresOf(lines("command.a", steady(20), { memoryMiB: 231 }))));
    expect(tight).toMatchObject({ notes: ["The limit is under 2 times the worst peak with its spread, so the runs give no lower limit."] });
    expect(tight.change).toBeUndefined();
    const room = one(limitsOf([command("command.a", { memoryMiB: 232 })], await measuresOf(lines("command.a", steady(20), { memoryMiB: 232 }))));
    expect(room.change).toEqual({ kind: "lower", to: 174 });
  });

  it("gives no lower limit after a miss under the limits of the record, but reads no run under other limits", async () => {
    const miss = [...steady(25), { state: "failed" as const }, { state: "skipped" as const }];
    const limit = one(limitsOf([record], await measuresOf(lines("command.a", miss))));
    expect(limit.change).toBeUndefined();
    expect(limit.notes).toEqual(["The command did not pass in 2 of 27 runs (1 failure and 1 skip), so the runs give no lower limit."]);
    // The same miss under the old limit of 1024 MiB is a run of other limits.
    const old = [...steady(20), { state: "failed" as const, memoryMiB: 1024 }, { peak: 900, memoryMiB: 1024 }];
    const after = one(limitsOf([record], await measuresOf(lines("command.a", old))));
    expect(after).toMatchObject({ runs: 20, others: 2, change: { kind: "lower", to: 384 }, notes: ["2 runs had other limits than the record, so they give no measure."] });
  });

  it("raises the limit by a third after a memory stop, at once and from one run", async () => {
    const limit = one(limitsOf([record], await measuresOf(lines("command.a", [{ peak: 512, state: "failed", stop: "memory" }]))));
    expect(limit).toMatchObject({ runs: 1, change: { kind: "raise", to: 683 }, notes: ["The memory limit stopped the command in 1 of 1 runs, so the limit goes up to 683 MiB."] });
    expect(writesOf([limit])).toEqual([{ id: "command.a", memoryMiB: 683 }]);
    // A time stop and a failure with no stop raise no memory limit.
    const time = one(limitsOf([record], await measuresOf(lines("command.a", [...steady(20), { state: "failed", stop: "time" }]))));
    expect(time.change).toBeUndefined();
    // A memory stop under an old limit is a run of other limits.
    const old = one(limitsOf([record], await measuresOf(lines("command.a", [{ state: "failed", stop: "memory", memoryMiB: 384 }]))));
    expect(old).toMatchObject({ runs: 0, others: 1, notes: ["1 run had other limits than the record, so it gives no measure.", "No run has the limits of the record."] });
  });

  it("raises the limit to the worst working set with its spread when it is above the limit, and takes the higher raise", async () => {
    const sets = [480, 500, 505, 490, 510].map((set) => ({ peak: 512, set }));
    const limit = one(limitsOf([record], await measuresOf(lines("command.a", sets))));
    expect(limit).toMatchObject({ workingSet: { worst: 510, spread: 30, measure: 540 }, change: { kind: "raise", to: 540 }, notes: ["The worst working set with its spread is 540 MiB, above the limit."] });
    const both = one(limitsOf([record], await measuresOf(lines("command.a", [...sets, { state: "failed", stop: "memory" }]))));
    expect(both.change).toEqual({ kind: "raise", to: 683 });
  });

  it("keeps each limit in the range of a record", async () => {
    const top = command("command.a", { memoryMiB: 16384 });
    const limit = one(limitsOf([top], await measuresOf(lines("command.a", [{ state: "failed", stop: "memory" }], { memoryMiB: 16384 }))));
    expect(limit.change).toBeUndefined();
    // At the most of a record, the limit stays.
    expect(limit.notes).toEqual([
      "The memory limit stopped the command in 1 of 1 runs, so the limit goes up to 21846 MiB.", "The higher limit is above the most of 16384 MiB of a record.",
      "The command did not pass in 1 of 1 runs (1 failure), so the runs give no lower limit.",
    ]);
    const near = one(limitsOf([command("command.a", { memoryMiB: 16000 })], await measuresOf(lines("command.a", [{ state: "failed", stop: "memory" }], { memoryMiB: 16000 }))));
    expect(near.change).toEqual({ kind: "raise", to: 16384 });
    // The worst peak is 18 MiB with the spread 8 MiB, so 64 MiB is 2 times 26 MiB or more.
    const least = one(limitsOf([command("command.a", { memoryMiB: 64 })], await measuresOf(lines("command.a", steady(20, 10), { memoryMiB: 64 }))));
    expect(least.notes).toEqual(["The limit is the least of 64 MiB of a record."]);
    const floor = one(limitsOf([command("command.a", { memoryMiB: 80 })], await measuresOf(lines("command.a", steady(20, 10), { memoryMiB: 80 }))));
    expect(floor.change).toEqual({ kind: "lower", to: 64 });
  });

  it("passes the check of a lower limit only with 10 passed check runs under it, with a median time in the bound", async () => {
    const measures = await measuresOf(lines("command.a", steady(20)));
    const check = async (specs: readonly Spec[]) => one(limitsOf([record], measures, { checks: await measuresOf(lines("command.a", specs, { memoryMiB: 384, prefix: "check-" })) }));
    // The median time of the runs is 12 s, so the bound is 1.15 times 12 s plus 1 s: 14.8 s.
    const passed = await check(Array.from({ length: CHECK_RUNS }, () => ({ seconds: 14.7 })));
    expect(passed.check).toEqual({ runs: 10, passed: true, reason: "10 check runs passed under 384 MiB, with a median time of 14.7 s." });
    expect(writesOf([passed])).toEqual([{ id: "command.a", memoryMiB: 384 }]);
    const few = await check(Array.from({ length: CHECK_RUNS - 1 }, () => ({})));
    expect(few.check).toEqual({ runs: 9, passed: false, reason: "Only 9 of 10 check runs have the lower limit of 384 MiB." });
    expect(writesOf([few])).toEqual([]);
    const stopped = await check([...Array.from({ length: CHECK_RUNS - 1 }, () => ({})), { state: "failed", stop: "memory" }]);
    expect(stopped.check?.reason).toBe("The command did not pass in 1 of 10 check runs under 384 MiB (1 failure).");
    const slow = await check(Array.from({ length: CHECK_RUNS }, () => ({ seconds: 15 })));
    expect(slow.check).toMatchObject({ passed: false, reason: "The median time of the check runs is 15.0 s, above the bound of 14.8 s." });
    // A check run under a different limit is not a check run of the lower limit.
    const other = one(limitsOf([record], measures, { checks: await measuresOf(lines("command.a", steady(10), { memoryMiB: 256 })) }));
    expect(other.check?.runs).toBe(0);
  });

  it("gives a note for a record with no run and for a run with no record", async () => {
    const limits = limitsOf([record], await measuresOf(lines("command.gone", steady(5))));
    expect(limits).toEqual([
      { id: "command.a", memoryMiB: 512, limitSeconds: 600, runs: 0, others: 0, commits: 0, days: 0, notes: ["No run has the limits of the record."] },
      { id: "command.gone", memoryMiB: 0, limitSeconds: 0, runs: 0, others: 5, commits: 0, days: 0, notes: ["No command record has this id."] },
    ]);
  });

  it("counts no commit and no day for the lines of the format 2", async () => {
    const text = lines("command.a", steady(25)).map((line) => older(line, "canon-command-run/2"));
    const limit = one(limitsOf([record], await measuresOf(text)));
    expect(limit).toMatchObject({ runs: 25, commits: 0, days: 0, peak: { measure: 116 } });
    expect(limit.change).toBeUndefined();
  });
});

describe("the time limit of the smallest computer", () => {
  const record = command("command.a");
  /** This function gives `count` passed runs of 10 s of work on the median runner, each on a runner of a different speed. */
  const mixed = (count: number): Spec[] => Array.from({ length: count }, (_, index) => ({ speed: [1, 2, 4][index % 3]! * 1e9, seconds: [20, 10, 5][index % 3]! }));

  it("gives one time on the smallest computer from runners of different speeds", async () => {
    // Each run has the same work, so the times of 20, 10 and 5 s are one time: 11 times the time of the median runner.
    const limit = one(limitsOf([record], await measuresOf(lines("command.a", mixed(6)))));
    expect(limit.time).toMatchObject({ worst: 20, spread: 15 });
    expect(limit.smallest).toEqual({ worst: 110, spread: 0, measure: 110, median: 110, count: 6 });
    expect(limit.timeChange).toBeUndefined();
  });

  it("gives no time from runs with no speed, or from fewer than 5 speeds", async () => {
    expect(one(limitsOf([record], await measuresOf(lines("command.a", steady(20))))).smallest).toBeUndefined();
    const few = await measuresOf(lines("command.a", mixed(4)));
    expect(modelOf(few)).toBeUndefined();
    expect(one(limitsOf([record], few)).smallest).toBeUndefined();
  });

  it("raises the time limit to the worst time with its spread, also for a command that uses the network", async () => {
    const slow = command("command.a", { limitSeconds: 100, network: true });
    const limit = one(limitsOf([slow], await measuresOf(lines("command.a", mixed(6).map((spec) => ({ ...spec, limitSeconds: 100 }))))));
    expect(limit.timeChange).toEqual({ kind: "raise", to: 110 });
    expect(limit.notes).toContain("The command needs 110 s on the smallest computer, above the time limit.");
    expect(writesOf([limit])).toEqual([{ id: "command.a", limitSeconds: 110 }]);
  });

  it("raises the time limit by a third after a time stop, up to the most of a record", async () => {
    const stop: Spec = { state: "failed", stop: "time" };
    expect(one(limitsOf([record], await measuresOf(lines("command.a", [stop])))).timeChange).toEqual({ kind: "raise", to: 800 });
    const top = one(limitsOf([command("command.a", { limitSeconds: 3000 })], await measuresOf(lines("command.a", [{ ...stop, limitSeconds: 3000 }]))));
    expect(top.timeChange).toBeUndefined();
    expect(top.notes).toContain("The higher time limit is above the most of 3000 s of a record.");
  });

  it("lowers the time limit only with room, commits and days, with no miss and no network", async () => {
    const read = async (specs: readonly Spec[], more: Partial<CommandRecord> = {}) => one(limitsOf([command("command.a", more)], await measuresOf(lines("command.a", specs))));
    // The time on the smallest computer is 110 s, and 600 s is 2 times 110 s or more.
    const limit = await read(mixed(20));
    expect(limit.timeChange).toEqual({ kind: "lower", to: 450 });
    expect(writesOf([limit])).toEqual([{ id: "command.a", limitSeconds: 450 }]);
    expect((await read(mixed(19))).timeChange).toBeUndefined();
    expect((await read(mixed(20), { network: true })).timeChange).toBeUndefined();
    expect((await read(mixed(20), { limitSeconds: 219 })).timeChange).toBeUndefined();
    expect((await read(mixed(20), { limitSeconds: 220 })).timeChange).toEqual({ kind: "lower", to: 165 });
    expect((await read([...mixed(20), { state: "failed" }])).timeChange).toBeUndefined();
  });

  it("keeps the passed runs after a change of the time limit, but not the time stops", async () => {
    const old: Spec[] = [...mixed(20), { state: "failed", stop: "time" }];
    const limit = one(limitsOf([command("command.a", { limitSeconds: 450 })], await measuresOf(lines("command.a", old))));
    expect(limit).toMatchObject({ runs: 20, others: 1, timeChange: { kind: "lower", to: 338 } });
  });

  it("uses the measured speed of the smallest computer, and names the model in the report", async () => {
    const measures = await measuresOf(lines("command.a", mixed(6)));
    const model = modelOf(measures, 1e8);
    const limits = limitsOf([record], measures, model === undefined ? {} : { model });
    // The median runner of 2 G is 20 times faster than 0.1 G.
    expect(one(limits).smallest).toMatchObject({ worst: 200, measure: 200 });
    expect(reportOfLimits(limits, measures, model)).toContain("- The smallest computer has a measured speed of 0.10 G multiply-adds/s. The speed of each run gives its time on that computer.");
    expect(reportOfLimits(limitsOf([record], measures), measures)).toContain("- The smallest computer is 11 times slower than the median runner, which has a speed of 2.00 G multiply-adds/s.");
    const none = await measuresOf(lines("command.a", steady(6)));
    expect(reportOfLimits(limitsOf([record], none), none)).toContain("- A time on the smallest computer needs the speeds of 5 runs, so these runs give no time limit.");
  });
});

describe("withLimits", () => {
  it("gives the text of the record with the new limit, in the form of each record file", () => {
    const text = `${JSON.stringify({ id: "command.a", kind: "command", attrs: { summary: "A.", memoryMiB: 512, cpus: 2 } }, null, 2)}\n`;
    const next = withLimits(text.replace(/\n/g, "\r\n"), { memoryMiB: 384 }, "ontology/command/a.json");
    expect(next).toBe(text.replace('"memoryMiB": 512', '"memoryMiB": 384'));
    const timed = text.replace('"cpus": 2', '"cpus": 2,\n    "limitSeconds": 600');
    expect(withLimits(timed, { limitSeconds: 450 }, "ontology/command/a.json")).toBe(timed.replace("600", "450"));
    expect(() => withLimits("[]", { memoryMiB: 384 }, "ontology/command/a.json")).toThrow("ontology/command/a.json: the file is not a record with attrs.");
  });
});

describe("reportOfLimits", () => {
  const record = command("command.a");

  it("counts the runs, the commits, the days and the changes, and gives one escaped row for each command", async () => {
    const measures = await measuresOf([...lines("command.a", steady(20)), ...lines("command.b|c", [{ state: "failed", stop: "memory" }], { prefix: "b-" })]);
    const report = reportOfLimits(limitsOf([record, command("command.b|c")], measures), measures).split("\n");
    expect(report[0]).toBe("21 runs of the commands gate are on 20 commits over 14 days.");
    expect(report[1]).toBe("The memory limit goes up for 1, and a lower limit is proposed for 1 of 2 commands.");
    expect(report[3]).toBe("- A memory stop raises the limit by a third. The memory limit or the heap limit of V8 gives a memory stop.");
    expect(report.find((line) => line.startsWith("| command\\.a |"))).toBe(
      "| command\\.a | 20 | 20 | 14 | 108\\.0 MiB \\(spread 8\\.0\\) | 98\\.0 MiB \\(spread 8\\.0\\) | 14\\.0 s \\(spread 4\\.0\\) |  | 512 MiB → 384 MiB \\(waits for 10 check runs\\) | 600 s |  |",
    );
    expect(report.find((line) => line.startsWith("| command\\.b\\|c |"))).toContain("| 512 MiB → 683 MiB \\(raise\\) | 600 s | The memory limit stopped the command in 1 of 1 runs");
  });

  it("counts the lower limits that passed their check runs", async () => {
    const measures = await measuresOf(lines("command.a", steady(20)));
    const checks = await measuresOf(lines("command.a", steady(CHECK_RUNS), { memoryMiB: 384, prefix: "check-" }));
    const report = reportOfLimits(limitsOf([record], measures, { checks }), measures).split("\n");
    expect(report[1]).toBe("The memory limit goes up for 0, and a lower limit is proposed for 1 of 1 commands. 1 of 1 lower limits passed their check runs.");
    expect(report.find((line) => line.startsWith("| command\\.a |"))).toContain("| 512 MiB → 384 MiB \\(checked\\) | 600 s | 10 check runs passed under 384 MiB\\, with a median time of 12\\.0 s\\. |");
  });
});
