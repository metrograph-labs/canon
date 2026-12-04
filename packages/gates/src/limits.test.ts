import { Readable } from "node:stream";
import { createInterface } from "node:readline";
import { recordText, type EntityRecord } from "@mark1russell7/canon-ontology";
import { describe, expect, it } from "vitest";
import type { CommandRecord, CommandVerdict } from "./commands.ts";
import { addRunLines, COMMAND_RUN_FORMAT, CommandRunError, limitsOf, parseRunLine, reportOfLimits, runLineOf, type RunMeasures, withLimits } from "./limits.ts";

const MIB = 1024 * 1024;

/** Five passed runs: the time in seconds and the peak in MiB of each run. The limits are 120 + 20 s and 320 + 20 MiB. */
const five = [[100, 300], [110, 310], [105, 305], [120, 320], [102, 302]] as const;

/** This function gives a command record with made-up values. */
function command(id: string, more: Partial<CommandRecord> = {}): CommandRecord {
  return { id, summary: "A made-up command.", argv: ["pnpm", id], memoryMiB: 2048, cpus: 2, limitSeconds: 600, network: false, after: [], ...more };
}

/** This function gives a verdict with made-up values. */
function verdict(id: string, more: Partial<CommandVerdict> = {}): CommandVerdict {
  return { id, argv: ["pnpm", id], memoryMiB: 2048, cpus: 2, limitSeconds: 600, network: false, state: "passed", seconds: 10, peakBytes: 300 * MIB, ...more };
}

/** This function gives the lines of a stream of byte chunks, as the limits tool reads a file. */
function linesOf(chunks: readonly Buffer[]): AsyncIterable<string> {
  return createInterface({ input: Readable.from(chunks), crlfDelay: Infinity });
}

/** This function gives the measures of lines of text, one chunk for each line. */
async function measuresOf(lines: readonly string[]): Promise<RunMeasures> {
  const measures: RunMeasures = new Map();
  await addRunLines(measures, linesOf(lines.map((line) => Buffer.from(`${line}\n`))), "runs.jsonl");
  return measures;
}

/** This function gives the lines of the passed runs of one command, with a time and a peak in MiB for each run. */
function passes(id: string, values: readonly (readonly [seconds: number, peakMiB: number])[], more: Partial<CommandVerdict> = {}): string[] {
  return values.map(([seconds, peak], index) => runLineOf(verdict(id, { seconds, peakBytes: peak * MIB, ...more }), `run-${index + 1}`));
}

describe("runLineOf and parseRunLine", () => {
  it("give the same run back, with no tail and no argv in the line", () => {
    const line = runLineOf(verdict("command.a", { tail: "secret output", seconds: 12.5, peakBytes: 123 }), "47-1");
    expect(JSON.parse(line)).toEqual({ format: COMMAND_RUN_FORMAT, run: "47-1", id: "command.a", state: "passed", memoryMiB: 2048, limitSeconds: 600, seconds: 12.5, peakBytes: 123 });
    expect(parseRunLine(line, "a:1")).toEqual({ run: "47-1", id: "command.a", state: "passed", memoryMiB: 2048, limitSeconds: 600, seconds: 12.5, peakBytes: 123 });
  });

  it("gives a skip with no time and no peak", () => {
    const { seconds: _seconds, peakBytes: _peak, ...skip } = verdict("command.b", { state: "skipped", reason: "The command did not start." });
    const run = parseRunLine(runLineOf(skip, "1"), "a:1");
    expect(run).toEqual({ run: "1", id: "command.b", state: "skipped", memoryMiB: 2048, limitSeconds: 600 });
  });

  it("refuses a bad line with its place", () => {
    const good = JSON.parse(runLineOf(verdict("command.a"), "1")) as Record<string, unknown>;
    const bad = (change: Record<string, unknown>): string => JSON.stringify({ ...good, ...change });
    expect(() => parseRunLine("{", "a.jsonl:3")).toThrow(/^a\.jsonl:3: the line is not JSON/);
    expect(() => parseRunLine(bad({ format: "canon-command-run/0" }), "a:1")).toThrow("the line is not an object of the format canon-command-run/1.");
    expect(() => parseRunLine(bad({ state: "lost" }), "a:1")).toThrow("the field state is not passed, failed or skipped.");
    expect(() => parseRunLine(bad({ seconds: -1 }), "a:1")).toThrow("the field seconds is not a number of 0 or more.");
    expect(() => parseRunLine(bad({ peakBytes: "300" }), "a:1")).toThrow("the field peakBytes is not a number of 0 or more.");
    expect(() => parseRunLine(bad({ seconds: null }), "a:1")).toThrow("the field seconds is not a number of 0 or more.");
    expect(() => parseRunLine(bad({ run: 7 }), "a:1")).toThrow("the field run is not a text.");
    expect(() => parseRunLine("[]", "a:1")).toThrow(CommandRunError);
  });
});

describe("addRunLines", () => {
  it("reads chunks that cut a line and a character, with CRLF and empty lines", async () => {
    const text = `${runLineOf(verdict("command.a", { peakBytes: 5 * MIB }), "run→1")}\r\n\r\n${runLineOf(verdict("command.a", { seconds: 11 }), "run→2")}\n`;
    const bytes = Buffer.from(text);
    const arrow = bytes.indexOf(Buffer.from("→"));
    // The first cut comes after the first of the 3 bytes of the arrow. The other cuts come inside a line.
    const cuts = [0, arrow + 1, arrow + 20, bytes.length - 30, bytes.length];
    const chunks = cuts.slice(1).map((end, index) => bytes.subarray(cuts[index], end));
    expect(Buffer.concat(chunks).equals(bytes)).toBe(true);
    const measures: RunMeasures = new Map();
    expect(await addRunLines(measures, linesOf(chunks), "a.jsonl")).toBe(2);
    expect(measures.get("command.a")).toMatchObject({ runs: ["run→1", "run→2"], seconds: [10, 11], peaks: [5 * MIB, 300 * MIB], misses: [] });
  });

  it("refuses a second line of one command in one run, with the file and the line", async () => {
    const line = runLineOf(verdict("command.a"), "1");
    await expect(measuresOf([line, "", line])).rejects.toThrow("runs.jsonl:3: the run 1 has a second line for command.a.");
  });

  it("adds the lines of more files to one set of measures", async () => {
    const measures = await measuresOf(passes("command.a", [[1, 100]]));
    await addRunLines(measures, linesOf([Buffer.from(runLineOf(verdict("command.a"), "other"))]), "b.jsonl");
    expect(measures.get("command.a")?.runs).toEqual(["run-1", "other"]);
  });
});

describe("limitsOf", () => {

  it("gives the worst value plus the spread, rounded up, for the time and the memory", async () => {
    const [limit] = limitsOf([command("command.a")], await measuresOf(passes("command.a", five)));
    expect(limit).toEqual({
      id: "command.a",
      runs: 5,
      time: { now: 600, proposed: 140, worst: 120, spread: 20, count: 5 },
      memory: { now: 2048, proposed: 340, worst: 320, spread: 20, count: 5 },
      notes: [],
    });
  });

  it("raises a time limit, but keeps a memory limit that the peaks reach, because the page cache can fill it", async () => {
    const values = [[500, 1900], [520, 2000], [580, 2040], [530, 1950], [560, 2010]] as const;
    const [limit] = limitsOf([command("command.a")], await measuresOf(passes("command.a", values)));
    expect(limit?.time?.proposed).toBe(660);
    expect(limit?.memory).toMatchObject({ now: 2048, proposed: 2048, worst: 2040 });
    expect(limit?.notes).toEqual(["The worst peak with its spread reaches the memory limit. The page cache can fill a limit, so the runs give no lower limit."]);
  });

  it("keeps each limit in the range of a record", async () => {
    const small = await measuresOf(passes("command.a", [[0.1, 10], [0.2, 11], [0.1, 12], [0.3, 10], [0.2, 10]]));
    expect(limitsOf([command("command.a")], small)[0]).toMatchObject({ time: { proposed: 1 }, memory: { proposed: 64 } });
    const slow = await measuresOf(passes("command.a", [[2000, 300], [2900, 300], [2100, 300], [2500, 300], [2400, 300]], { limitSeconds: 3000 }));
    const [limit] = limitsOf([command("command.a", { limitSeconds: 3000 })], slow);
    expect(limit?.time?.proposed).toBe(3000);
    expect(limit?.notes).toEqual(["The time limit from the runs is 3800 seconds, above the most of 3000 seconds of a record."]);
  });

  it("gives no limit for too few runs, a run that did not pass, or runs with other limits", async () => {
    const few = limitsOf([command("command.a")], await measuresOf(passes("command.a", five.slice(0, 4))))[0];
    expect(few).toEqual({
      id: "command.a",
      runs: 4,
      notes: ["The command has 4 runs with a time. A time limit needs 5 runs or more.", "The command has 4 runs with a memory peak. A memory limit needs 5 runs or more."],
    });
    const failed = [...passes("command.a", five.slice(0, 4)), runLineOf(verdict("command.a", { state: "failed", reason: "The memory limit of 2048 MiB stopped the command." }), "run-9")];
    expect(limitsOf([command("command.a")], await measuresOf(failed))[0]).toEqual({ id: "command.a", runs: 5, notes: ["The command did not pass in 1 of 5 runs (1 failure), so the runs give no limit."] });
    const other = [...passes("command.a", five.slice(0, 4)), runLineOf(verdict("command.a", { memoryMiB: 1024 }), "run-9")];
    expect(limitsOf([command("command.a")], await measuresOf(other))[0]?.notes).toEqual(["The runs had other limits than the record, so the runs give no limit."]);
    expect(limitsOf([command("command.a", { limitSeconds: 300 })], await measuresOf(passes("command.a", five)))[0]?.memory).toBeUndefined();
  });

  it("gives a time limit and no memory limit for runs with no peak", async () => {
    const lines = five.map(([seconds], index) => {
      const { peakBytes: _peak, ...noPeak } = verdict("command.a", { seconds });
      return runLineOf(noPeak, `run-${index}`);
    });
    const [limit] = limitsOf([command("command.a")], await measuresOf(lines));
    expect(limit?.time?.proposed).toBe(140);
    expect(limit?.memory).toBeUndefined();
    expect(limit?.notes).toEqual(["The command has 0 runs with a memory peak. A memory limit needs 5 runs or more."]);
  });

  it("gives a note for a record with no run and for a run with no record", async () => {
    const limits = limitsOf([command("command.a")], await measuresOf(passes("command.gone", five)));
    expect(limits).toEqual([
      { id: "command.a", runs: 0, notes: ["No run has the command."] },
      { id: "command.gone", runs: 5, notes: ["No command record has this id."] },
    ]);
  });
});

describe("withLimits", () => {
  it("changes only the memory limit, keeps the time limit, and keeps the order of the fields", () => {
    const record: EntityRecord = {
      id: "command.install",
      kind: "command",
      attrs: { summary: "A made-up command.", argv: ["pnpm", "install"], memoryMiB: 2048, cpus: 2, limitSeconds: 600, network: true },
      edges: [{ type: "depends-on", to: "command.corepack-enable" }],
    };
    const changed = withLimits(record, { id: "command.install", runs: 5, memory: { now: 2048, proposed: 340, worst: 320, spread: 20, count: 5 }, time: { now: 600, proposed: 140, worst: 120, spread: 20, count: 5 }, notes: [] });
    expect(recordText(changed)).toBe(recordText(record).replace('"memoryMiB": 2048', '"memoryMiB": 340'));
    expect(withLimits(record, { id: "command.install", runs: 2, notes: [] })).toEqual(record);
    // A runner of CI is not the smallest computer, so a time measure alone changes no record (roadmap C63)
    expect(withLimits(record, { id: "command.install", runs: 5, time: { now: 600, proposed: 140, worst: 120, spread: 20, count: 5 }, notes: [] })).toEqual(record);
  });
});

describe("reportOfLimits", () => {
  it("gives the count of runs and changes, one row for each command, and escaped cells", async () => {
    const measures = await measuresOf([...passes("command.a", five), ...passes("command.b|c", five.slice(0, 2))]);
    const report = reportOfLimits(limitsOf([command("command.a"), command("command.b|c")], measures), measures);
    const lines = report.split("\n");
    expect(lines[0]).toBe("5 runs of the commands gate give new memory limits for 1 of 2 commands. Each memory limit is the worst peak plus the spread.");
    expect(lines[1]).toContain("The time limits stay.");
    expect(lines[5]).toBe("| command\\.a | 5 | 320\\.0 MiB \\(spread 20\\.0\\) | 2048 MiB → 340 MiB | 120\\.0 s \\(spread 20\\.0\\) | 600 s |  |");
    expect(lines[6]?.startsWith("| command\\.b\\|c | 2 |")).toBe(true);
  });
});
