// The measures of the command records (roadmap C53). Each run of the commands gate writes one line of JSON for each
// command: its state, its time and the memory peak of its container. The memory measure of 5 or more runs is the worst
// peak plus the spread, as in the gate limits of rigor-bench. The tool writes no limit. Limits from 5 runs of one commit
// stopped commands in later runs, so a memory limit needs a larger margin and runs under itself (roadmap C64). A runner
// of CI is faster than the smallest computer, so its times give no time limit (roadmap C63). The peak counts the page
// cache, and the working set does not. Thus a measure from the working sets can go up too (roadmap C62).
import { escapeMarkdown } from "@mark1russell7/text";
import { isRecord, numberOf, textOf } from "@mark1russell7/optional/read";
import { runLimit } from "@mark1russell7/rigor-bench";
import type { CommandRecord, CommandVerdict } from "./commands.ts";

/** The format of each line of the records of a run. A change of the fields changes this text. */
export const COMMAND_RUN_FORMAT = "canon-command-run/2";

/** The formats that `parseRunLine` reads. A line of the format `canon-command-run/1` has no working set. */
export const COMMAND_RUN_FORMATS: readonly string[] = ["canon-command-run/1", COMMAND_RUN_FORMAT];

/** The fewest passed runs of a command that give a limit, as in the rule of the gate limits. */
export const LIMIT_RUNS = 5;

/**
 * A peak or a working set gives a lower limit only from runs under a memory limit of at least this many times the
 * measure. The page cache fills the memory of a container, and Node keeps more heap under a larger limit. Thus a
 * smaller limit bounds the measure, and the runs give no lower limit.
 */
export const MEASURE_ROOM = 2;

/** The bytes of one MiB. */
const MIB = 1024 * 1024;

/** The range of the field `memoryMiB` of a command record, in MiB, as in `schema/grammar.json`. */
const MEMORY_RANGE = { min: 64, max: 16384 } as const;

/** The range of the field `limitSeconds` of a command record, as in `schema/grammar.json`. */
const TIME_RANGE = { min: 1, max: 3000 } as const;

/** One line of the records of a run: the end of one command in one run of the gate. */
export interface CommandRun {
  /** The label of the run. In CI, it is the id of the workflow run and the number of its cell. */
  readonly run: string;
  readonly id: string;
  readonly state: CommandVerdict["state"];
  /** The memory limit of the record in the run, in MiB. */
  readonly memoryMiB: number;
  /** The time limit of the record in the run, in seconds. */
  readonly limitSeconds: number;
  /** The time of the command, in seconds. A skip has no time. */
  readonly seconds?: number;
  /** The memory peak of the container of the command, in bytes. A skip has no peak. */
  readonly peakBytes?: number;
  /** The largest sample of the working set of the container, in bytes. A skip and a line of the format 1 have none. */
  readonly workingSetBytes?: number;
}

/** This function gives the line of the records of a run for one verdict, with no line end. */
export function runLineOf(verdict: CommandVerdict, run: string): string {
  return JSON.stringify({
    format: COMMAND_RUN_FORMAT,
    run,
    id: verdict.id,
    state: verdict.state,
    memoryMiB: verdict.memoryMiB,
    limitSeconds: verdict.limitSeconds,
    ...(verdict.seconds === undefined ? {} : { seconds: verdict.seconds }),
    ...(verdict.peakBytes === undefined ? {} : { peakBytes: verdict.peakBytes }),
    ...(verdict.workingSetBytes === undefined ? {} : { workingSetBytes: verdict.workingSetBytes }),
  });
}

/** The error of a line of the records of a run that the tool cannot read. */
export class CommandRunError extends Error {
  /** The file and the line number of the bad line, for example `runs/a.jsonl:3`. */
  readonly where: string;

  constructor(where: string, message: string) {
    super(`${where}: ${message}`);
    this.name = "CommandRunError";
    this.where = where;
  }
}

/** The states of a verdict. */
const STATES: ReadonlySet<string> = new Set<CommandVerdict["state"]>(["passed", "failed", "skipped"]);

/** This function gives the value of a field when it is a finite number of 0 or more. Each other value gives `undefined`. */
function amountOf(value: unknown, key: string): number | undefined {
  const amount = numberOf(value, key);
  return amount !== undefined && Number.isFinite(amount) && amount >= 0 ? amount : undefined;
}

/**
 * This function reads one line of the records of a run. It throws a `CommandRunError` for a line that is not JSON, a
 * line of a different format, or a field of the wrong type. A field that can be absent must have the right type. A line
 * of the format `canon-command-run/1` has no field `workingSetBytes`.
 */
export function parseRunLine(text: string, where: string): CommandRun {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new CommandRunError(where, `the line is not JSON (${error instanceof Error ? error.message : String(error)}).`);
  }
  const format = isRecord(value) ? textOf(value, "format") : undefined;
  if (!isRecord(value) || format === undefined || !COMMAND_RUN_FORMATS.includes(format)) {
    throw new CommandRunError(where, `the line is not an object of the format ${COMMAND_RUN_FORMATS.join(" or ")}.`);
  }
  const fail = (field: string, what: string): never => {
    throw new CommandRunError(where, `the field ${field} is not ${what}.`);
  };
  const run = textOf(value, "run") ?? fail("run", "a text");
  const id = textOf(value, "id") ?? fail("id", "a text");
  const state = textOf(value, "state");
  if (state === undefined || !STATES.has(state)) fail("state", "passed, failed or skipped");
  const memoryMiB = amountOf(value, "memoryMiB") ?? fail("memoryMiB", "a number of 0 or more");
  const limitSeconds = amountOf(value, "limitSeconds") ?? fail("limitSeconds", "a number of 0 or more");
  const seconds = amountOf(value, "seconds");
  if (seconds === undefined && value["seconds"] !== undefined) fail("seconds", "a number of 0 or more");
  const peakBytes = amountOf(value, "peakBytes");
  if (peakBytes === undefined && value["peakBytes"] !== undefined) fail("peakBytes", "a number of 0 or more");
  const workingSetBytes = amountOf(value, "workingSetBytes");
  if (value["workingSetBytes"] !== undefined && format !== COMMAND_RUN_FORMAT) fail("workingSetBytes", `in the format ${format}`);
  if (workingSetBytes === undefined && value["workingSetBytes"] !== undefined) fail("workingSetBytes", "a number of 0 or more");
  return {
    run,
    id,
    state: state as CommandVerdict["state"],
    memoryMiB,
    limitSeconds,
    ...(seconds === undefined ? {} : { seconds }),
    ...(peakBytes === undefined ? {} : { peakBytes }),
    ...(workingSetBytes === undefined ? {} : { workingSetBytes }),
  };
}

/** The measures of one command over the runs. */
export interface CommandMeasures {
  /** The label of each run of the command, in the order of the lines. */
  readonly runs: string[];
  /** The time of each passed run, in seconds. */
  readonly seconds: number[];
  /** The memory peak of each passed run that has a peak, in bytes. */
  readonly peaks: number[];
  /** The working set of each passed run that has a working set, in bytes. */
  readonly workingSets: number[];
  /** The label and the state of each run that did not pass. */
  readonly misses: { readonly run: string; readonly state: "failed" | "skipped" }[];
  /** Each memory limit of the record in the runs, in MiB. */
  readonly memoryLimits: Set<number>;
  /** Each time limit of the record in the runs, in seconds. */
  readonly timeLimits: Set<number>;
}

/** The measures of each command, by its id. */
export type RunMeasures = Map<string, CommandMeasures>;

/**
 * This function adds the lines of one file of records to `measures`, one line at a time. It skips an empty line. It
 * throws a `CommandRunError` for a bad line, and for a second line of one command in one run. It gives the count of
 * lines that it added.
 */
export async function addRunLines(measures: RunMeasures, lines: AsyncIterable<string>, source: string): Promise<number> {
  let number = 0;
  let added = 0;
  for await (const line of lines) {
    number += 1;
    if (line.trim() === "") continue;
    const where = `${source}:${number}`;
    const run = parseRunLine(line, where);
    let measure = measures.get(run.id);
    if (measure === undefined) {
      measure = { runs: [], seconds: [], peaks: [], workingSets: [], misses: [], memoryLimits: new Set(), timeLimits: new Set() };
      measures.set(run.id, measure);
    }
    if (measure.runs.includes(run.run)) throw new CommandRunError(where, `the run ${run.run} has a second line for ${run.id}.`);
    measure.runs.push(run.run);
    measure.memoryLimits.add(run.memoryMiB);
    measure.timeLimits.add(run.limitSeconds);
    if (run.state === "passed") {
      if (run.seconds !== undefined) measure.seconds.push(run.seconds);
      if (run.peakBytes !== undefined) measure.peaks.push(run.peakBytes);
      if (run.workingSetBytes !== undefined) measure.workingSets.push(run.workingSetBytes);
    } else {
      measure.misses.push({ run: run.run, state: run.state });
    }
    added += 1;
  }
  return added;
}

/** A limit of a command from its runs. */
export interface MeasuredLimit {
  /** The limit of the record in the runs. */
  readonly now: number;
  /** The limit from the runs, in the range of the record. */
  readonly proposed: number;
  /** The worst value of the runs: the highest time or peak. */
  readonly worst: number;
  /** The spread of the values: the highest value minus the lowest value. */
  readonly spread: number;
  /** The count of the values. */
  readonly count: number;
}

/** The limits of one command from its runs. */
export interface CommandLimit {
  readonly id: string;
  /** The count of the runs of the command. */
  readonly runs: number;
  /** The memory limit in MiB. A command with too few passed runs has no memory limit. */
  readonly memory?: MeasuredLimit;
  /** The values of the memory limit: the working sets of the runs, or their peaks when a run has no working set. */
  readonly memoryFrom?: "workingSet" | "peak";
  /**
   * The time measure of the runs, in seconds, with the worst time plus the spread in its field `proposed`. The record
   * keeps its time limit (roadmap C63). A command with too few passed runs has no time measure.
   */
  readonly time?: MeasuredLimit;
  /** The reasons that a limit stays as it is, each in one sentence. */
  readonly notes: readonly string[];
}

/** The options of `limitsOf`. */
export interface LimitOptions {
  /** The fewest passed runs that give a limit. The default is `LIMIT_RUNS`. */
  readonly minimum?: number;
}

/** This function gives the words for the count of runs that did not pass, for example `1 failure and 2 skips`. */
function missText(misses: CommandMeasures["misses"]): string {
  const failures = misses.filter((miss) => miss.state === "failed").length;
  const skips = misses.length - failures;
  const parts = [
    ...(failures === 0 ? [] : [`${failures} ${failures === 1 ? "failure" : "failures"}`]),
    ...(skips === 0 ? [] : [`${skips} ${skips === 1 ? "skip" : "skips"}`]),
  ];
  return parts.join(" and ");
}

/**
 * This function gives the time measure of a command from the times of its passed runs. Its field `proposed` is the worst
 * time plus the spread, rounded up to a whole second, in the range of the record. No record gets this value (roadmap C63).
 */
function timeLimitOf(record: CommandRecord, seconds: readonly number[], minimum: number, notes: string[]): MeasuredLimit {
  const { limit, worst, spread } = runLimit(seconds, { minimum });
  const measured = Math.max(TIME_RANGE.min, Math.ceil(limit));
  if (measured > TIME_RANGE.max) notes.push(`The time limit from the runs is ${measured} seconds, above the most of ${TIME_RANGE.max} seconds of a record.`);
  return { now: record.limitSeconds, proposed: Math.min(measured, TIME_RANGE.max), worst, spread, count: seconds.length };
}

/** This function gives the memory measure of runs in MiB: the worst value plus the spread, rounded up to a whole MiB. */
function memoryMeasureOf(record: CommandRecord, bytes: readonly number[], minimum: number): MeasuredLimit & { readonly measured: number } {
  const { limit, worst, spread } = runLimit(
    bytes.map((value) => value / MIB),
    { minimum },
  );
  return { now: record.memoryMiB, proposed: record.memoryMiB, worst, spread, count: bytes.length, measured: Math.max(MEMORY_RANGE.min, Math.ceil(limit)) };
}

/**
 * This function gives the memory measure of a command from the working sets of its passed runs. A working set has no
 * inactive page cache. Thus a measure above the limit of the runs is a need, and the limit goes up to it. A lower
 * measure needs a limit of `MEASURE_ROOM` times the measure, because Node keeps more heap under a larger limit.
 */
function workingSetLimitOf(record: CommandRecord, sets: readonly number[], minimum: number, notes: string[]): MeasuredLimit {
  const { measured, ...limit } = memoryMeasureOf(record, sets, minimum);
  if (measured > record.memoryMiB) {
    if (measured > MEMORY_RANGE.max) notes.push(`The memory limit from the runs is ${measured} MiB, above the most of ${MEMORY_RANGE.max} MiB of a record.`);
    return { ...limit, proposed: Math.min(measured, MEMORY_RANGE.max) };
  }
  if (record.memoryMiB < MEASURE_ROOM * measured) {
    notes.push(`The memory limit of the runs is under ${MEASURE_ROOM} times the worst working set with its spread. Node keeps more heap under a larger limit, so the runs give no lower limit.`);
    return limit;
  }
  return { ...limit, proposed: measured };
}

/**
 * This function gives the memory measure of a command from the peaks of its passed runs, for runs with no working set.
 * The peak of a cgroup counts the page cache, and Node keeps more heap when it has more memory. Thus the limit of the
 * runs bounds the peaks, and the measure does not go up. A measure is lower than the limit only when the limit has
 * `MEASURE_ROOM` times the measure.
 */
function peakLimitOf(record: CommandRecord, peaks: readonly number[], minimum: number, notes: string[]): MeasuredLimit {
  const { measured, ...limit } = memoryMeasureOf(record, peaks, minimum);
  if (record.memoryMiB < MEASURE_ROOM * measured) {
    notes.push(`The memory limit of the runs is under ${MEASURE_ROOM} times the worst peak with its spread. That limit bounds the peaks, so the runs give no lower limit.`);
    return limit;
  }
  return { ...limit, proposed: measured };
}

/**
 * This function gives the memory limit of a command and its values. The working sets give it when each passed run with
 * a peak has a working set too. Otherwise the peaks give it.
 */
function memoryOf(record: CommandRecord, measure: CommandMeasures, minimum: number, notes: string[]): Pick<CommandLimit, "memory" | "memoryFrom"> {
  const sets = measure.workingSets.length;
  const peaks = measure.peaks.length;
  if (sets >= minimum && sets >= peaks) return { memory: workingSetLimitOf(record, measure.workingSets, minimum, notes), memoryFrom: "workingSet" };
  if (peaks < minimum) {
    notes.push(`The command has ${peaks} runs with a memory peak. A memory limit needs ${minimum} runs or more.`);
    return {};
  }
  if (sets > 0) notes.push(`Only ${sets} of ${peaks} runs with a memory peak have a working set, so the peaks give the memory measure.`);
  return { memory: peakLimitOf(record, measure.peaks, minimum, notes), memoryFrom: "peak" };
}

/**
 * This function gives the limits of each command record from the measures of its runs, in the order of the records.
 * A command with a failure or a skip in a run gets no limit: the limit of that run stopped the measure. A command
 * whose runs had other limits than its record gets no limit. A measure of a command with no record comes last.
 */
export function limitsOf(records: readonly CommandRecord[], measures: RunMeasures, options: LimitOptions = {}): readonly CommandLimit[] {
  const minimum = options.minimum ?? LIMIT_RUNS;
  const limits = records.map((record): CommandLimit => {
    const measure = measures.get(record.id);
    if (measure === undefined) return { id: record.id, runs: 0, notes: ["No run has the command."] };
    const runs = measure.runs.length;
    if (measure.misses.length > 0) {
      return { id: record.id, runs, notes: [`The command did not pass in ${measure.misses.length} of ${runs} runs (${missText(measure.misses)}), so the runs give no limit.`] };
    }
    const others = [...measure.memoryLimits].some((value) => value !== record.memoryMiB) || [...measure.timeLimits].some((value) => value !== record.limitSeconds);
    if (others) return { id: record.id, runs, notes: ["The runs had other limits than the record, so the runs give no limit."] };
    const notes: string[] = [];
    const time = measure.seconds.length >= minimum ? timeLimitOf(record, measure.seconds, minimum, notes) : undefined;
    if (time === undefined) notes.push(`The command has ${measure.seconds.length} runs with a time. A time limit needs ${minimum} runs or more.`);
    const memory = memoryOf(record, measure, minimum, notes);
    return { id: record.id, runs, ...memory, ...(time === undefined ? {} : { time }), notes };
  });
  const known = new Set(records.map((record) => record.id));
  const strays = [...measures].filter(([id]) => !known.has(id)).map(([id, measure]): CommandLimit => ({ id, runs: measure.runs.length, notes: ["No command record has this id."] }));
  return [...limits, ...strays];
}

/** This function gives the cell of one limit: the limit of the record and, after a lower measure, that measure. */
function limitCell(limit: MeasuredLimit | undefined, unit: string): string {
  if (limit === undefined) return "";
  return limit.proposed === limit.now ? `${limit.now} ${unit}` : `${limit.now} ${unit} → ${limit.proposed} ${unit}`;
}

/** This function gives the cell of the worst value of a limit with its spread, and the name of its values. */
function worstCell(limit: MeasuredLimit | undefined, unit: string, from?: CommandLimit["memoryFrom"]): string {
  const name = from === undefined ? "" : from === "workingSet" ? " working set" : " peak";
  return limit === undefined ? "" : `${limit.worst.toFixed(1)} ${unit}${name} (spread ${limit.spread.toFixed(1)})`;
}

/**
 * This function gives the report of the measures as Markdown. The report has one row for each command, with its worst
 * values, its limit and a new measure. The first line counts the runs, the lower measures and the higher measures.
 */
export function reportOfLimits(limits: readonly CommandLimit[], measures: RunMeasures): string {
  const runs = new Set([...measures.values()].flatMap((measure) => measure.runs)).size;
  const lower = limits.filter((limit) => limit.memory !== undefined && limit.memory.proposed < limit.memory.now).length;
  const higher = limits.filter((limit) => limit.memory !== undefined && limit.memory.proposed > limit.memory.now).length;
  const rows = limits.map((limit) =>
    [limit.id, String(limit.runs), worstCell(limit.memory, "MiB", limit.memoryFrom), limitCell(limit.memory, "MiB"), worstCell(limit.time, "s"), limit.time === undefined ? "" : `${limit.time.now} s`, limit.notes.join(" ")]
      .map(escapeMarkdown)
      .join(" | "),
  );
  return [
    `${runs} runs of the commands gate give a lower memory measure for ${lower} and a higher memory measure for ${higher} of ${limits.length} commands.`,
    "Each memory measure is the worst working set plus the spread. Runs with no working set give the worst peak plus the spread, and no higher measure.",
    "The tool writes no limit. The measures of 5 runs of one commit give too small a margin for a memory limit (roadmap C64).",
    "A runner of CI is faster than the smallest computer, so its times give no time limit (roadmap C63).",
    "",
    "| Command | Runs | Worst memory | Memory limit → measure | Worst time | Time limit | Notes |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...rows.map((row) => `| ${row} |`),
    "",
  ].join("\n");
}
