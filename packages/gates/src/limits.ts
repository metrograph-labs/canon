// The memory and time limits of the command records from the runs of the commands gate (roadmaps C53, C64 and C63). Each
// run of the gate writes one line of JSON for each command: its state, its stop, its time, the memory peak and the
// working set of its container, the commit, the time and the speed of the run. A memory stop raises the memory limit at
// once. A lower limit needs the runs of many commits and days, room of 2 times the worst peak, and check runs under the
// lower limit. A runner of CI is faster than the smallest computer, so the speed of the run turns each time into the
// time on the smallest computer. The time limit comes from these times.
import { median } from "@mark1russell7/rigor-statistics";
import { escapeMarkdown } from "@mark1russell7/text";
import { isRecord, numberOf, textOf } from "@mark1russell7/optional/read";
import { runLimit } from "@mark1russell7/rigor-bench";
import { recordText, type EntityRecord } from "@mark1russell7/canon-ontology";
import type { CommandRecord, CommandStop, CommandVerdict } from "./commands.ts";
import { speedModel, type SpeedModel } from "./speed.ts";

/** The format of each line of the records of a run. A change of the fields changes this text. */
export const COMMAND_RUN_FORMAT = "canon-command-run/4";

/**
 * The formats that `parseRunLine` reads. A line of the format 1 has no working set. A line of the formats 1 and 2 has
 * no commit, no time and no stop. A line of the formats 1 to 3 has no speed.
 */
export const COMMAND_RUN_FORMATS: readonly string[] = ["canon-command-run/1", "canon-command-run/2", "canon-command-run/3", COMMAND_RUN_FORMAT];

/** The fewest passed runs of a command that give a measure, as in the rule of the gate limits. */
export const LIMIT_RUNS = 5;

/**
 * A lower limit needs a limit of at least this many times the worst peak with its spread. The page cache fills the
 * memory of a container, and Node keeps more heap under a larger limit. Thus a smaller limit bounds the peaks.
 */
export const MEASURE_ROOM = 2;

/** A lower limit needs passed runs on at least this many commits. */
export const LOWER_COMMITS = 20;

/** A lower limit needs passed runs on at least this many days, in UTC. */
export const LOWER_DAYS = 14;

/** A lower limit is this part of the limit. A memory stop divides the limit by it. */
export const LOWER_STEP = 0.75;

/** A lower limit needs this many check runs under it, and each check run must pass. */
export const CHECK_RUNS = 10;

/** The median time of the check runs must be at most this many times the median time of the runs, plus `CHECK_SECONDS`. */
export const CHECK_SLOWER = 1.15;

/** The seconds that the median time of the check runs can add to the bound of `CHECK_SLOWER`. */
export const CHECK_SECONDS = 1;

/** The bytes of one MiB. */
const MIB = 1024 * 1024;

/** The range of the field `memoryMiB` of a command record, in MiB, as in `schema/grammar.json`. */
const MEMORY_RANGE = { min: 64, max: 16384 } as const;

/** The range of the field `limitSeconds` of a command record, in seconds, as in `schema/grammar.json`. */
const TIME_RANGE = { min: 1, max: 3000 } as const;

/** The label of one run of the gate: the run, the commit of its clone and the time of its start. */
export interface RunLabel {
  /** The label of the run. In CI, it has the id of the workflow run, the count of its tries and the number of its cell. */
  readonly run: string;
  /** The commit of the clone of the run. */
  readonly commit: string;
  /** The time of the start of the run, as an ISO text in UTC, for example `2026-12-04T16:50:09.000Z`. */
  readonly at: string;
  /** The speed of one thread of the runner, in multiply-adds per second. A run whose probe failed has none. */
  readonly opsPerSecond?: number;
}

/** One line of the records of a run: the end of one command in one run of the gate. */
export interface CommandRun {
  readonly run: string;
  readonly id: string;
  readonly state: CommandVerdict["state"];
  /** The memory limit of the command in the run, in MiB. */
  readonly memoryMiB: number;
  /** The time limit of the command in the run, in seconds. */
  readonly limitSeconds: number;
  /** The commit of the run. A line of the formats 1 and 2 has none. */
  readonly commit?: string;
  /** The time of the start of the run. A line of the formats 1 and 2 has none. */
  readonly at?: string;
  /** The speed of one thread of the runner, in multiply-adds per second. A line of the formats 1 to 3 has none. */
  readonly opsPerSecond?: number;
  /** The limit that stopped a failed command. A failure for a different reason has none. */
  readonly stop?: CommandStop;
  /** The time of the command, in seconds. A skip has no time. */
  readonly seconds?: number;
  /** The memory peak of the container of the command, in bytes. A skip has no peak. */
  readonly peakBytes?: number;
  /** The largest sample of the working set of the container, in bytes. A skip and a line of the format 1 have none. */
  readonly workingSetBytes?: number;
}

/** This function gives the line of the records of a run for one verdict, with no line end. */
export function runLineOf(verdict: CommandVerdict, label: RunLabel): string {
  return JSON.stringify({
    format: COMMAND_RUN_FORMAT,
    run: label.run,
    commit: label.commit,
    at: label.at,
    ...(label.opsPerSecond === undefined ? {} : { opsPerSecond: label.opsPerSecond }),
    id: verdict.id,
    state: verdict.state,
    memoryMiB: verdict.memoryMiB,
    limitSeconds: verdict.limitSeconds,
    ...(verdict.stop === undefined || verdict.state !== "failed" ? {} : { stop: verdict.stop }),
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

/** The stops of a failed command. */
const STOPS: ReadonlySet<string> = new Set<CommandStop>(["memory", "time"]);

/** The form of the field `at`: a time in UTC to the second, with milliseconds or not. */
const AT_FORM = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

/** This function gives the value of a field when it is a finite number of 0 or more. Each other value gives `undefined`. */
function amountOf(value: unknown, key: string): number | undefined {
  const amount = numberOf(value, key);
  return amount !== undefined && Number.isFinite(amount) && amount >= 0 ? amount : undefined;
}

/**
 * This function reads one line of the records of a run. It throws a `CommandRunError` for a line that is not JSON, a
 * line of a different format, or a field of the wrong type. A field that can be absent must have the right type. A
 * field that a format does not have must be absent.
 */
export function parseRunLine(text: string, where: string): CommandRun {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new CommandRunError(where, `the line is not JSON (${error instanceof Error ? error.message : String(error)}).`);
  }
  const format = isRecord(value) ? textOf(value, "format") : undefined;
  const version = format === undefined ? -1 : COMMAND_RUN_FORMATS.indexOf(format) + 1;
  if (!isRecord(value) || version < 1) {
    throw new CommandRunError(where, `the line is not an object of the format ${COMMAND_RUN_FORMATS.join(" or ")}.`);
  }
  const fail = (field: string, what: string): never => {
    throw new CommandRunError(where, `the field ${field} is not ${what}.`);
  };
  const absent = (field: string, since: number): void => {
    if (version < since && value[field] !== undefined) fail(field, `in the format ${format}`);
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
  absent("workingSetBytes", 2);
  const workingSetBytes = amountOf(value, "workingSetBytes");
  if (workingSetBytes === undefined && value["workingSetBytes"] !== undefined) fail("workingSetBytes", "a number of 0 or more");
  for (const field of ["commit", "at", "stop"]) absent(field, 3);
  const commit = textOf(value, "commit");
  if (version >= 3 && (commit === undefined || commit === "")) fail("commit", "a text that is not empty");
  const at = textOf(value, "at");
  if (version >= 3 && (at === undefined || !AT_FORM.test(at) || !Number.isFinite(Date.parse(at)))) fail("at", "a time in UTC, for example 2026-12-04T16:50:09.000Z");
  absent("opsPerSecond", 4);
  const opsPerSecond = amountOf(value, "opsPerSecond");
  if (value["opsPerSecond"] !== undefined && (opsPerSecond === undefined || opsPerSecond === 0)) fail("opsPerSecond", "a number above 0");
  const stop = textOf(value, "stop");
  if (value["stop"] !== undefined && (stop === undefined || !STOPS.has(stop) || state !== "failed")) fail("stop", "memory or time on a failed line");
  return {
    run,
    id,
    state: state as CommandVerdict["state"],
    memoryMiB,
    limitSeconds,
    ...(commit === undefined ? {} : { commit }),
    ...(at === undefined ? {} : { at }),
    ...(opsPerSecond === undefined ? {} : { opsPerSecond }),
    ...(stop === undefined ? {} : { stop: stop as CommandStop }),
    ...(seconds === undefined ? {} : { seconds }),
    ...(peakBytes === undefined ? {} : { peakBytes }),
    ...(workingSetBytes === undefined ? {} : { workingSetBytes }),
  };
}

/** The lines of the runs of each command, by its id, in the order of the lines. */
export type RunMeasures = Map<string, CommandRun[]>;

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
    let runs = measures.get(run.id);
    if (runs === undefined) {
      runs = [];
      measures.set(run.id, runs);
    }
    if (runs.some((other) => other.run === run.run)) throw new CommandRunError(where, `the run ${run.run} has a second line for ${run.id}.`);
    runs.push(run);
    added += 1;
  }
  return added;
}

/** The measure of one value over the passed runs of a command. */
export interface RunMeasure {
  /** The worst value of the runs: the highest time, peak or working set. */
  readonly worst: number;
  /** The spread of the values: the highest value minus the lowest value. */
  readonly spread: number;
  /** The worst value plus the spread, rounded up to a whole MiB or second. */
  readonly measure: number;
  /** The median of the values. */
  readonly median: number;
  /** The count of the values. */
  readonly count: number;
}

/** A change of the memory limit of a command record. */
export interface MemoryChange {
  /** `raise`: the tool writes it at once. `lower`: the tool writes it only after its check runs pass. */
  readonly kind: "raise" | "lower";
  /** The new memory limit, in MiB. */
  readonly to: number;
}

/** A change of the time limit of a command record. The tool writes each change. */
export interface TimeChange {
  readonly kind: "raise" | "lower";
  /** The new time limit, in seconds. */
  readonly to: number;
}

/** The result of the check runs of a lower limit. */
export interface CheckResult {
  /** The count of the check runs under the lower limit. */
  readonly runs: number;
  readonly passed: boolean;
  /** The reason of the result, in one sentence. */
  readonly reason: string;
}

/** The memory limit and the time limit of one command from its runs. */
export interface CommandLimit {
  readonly id: string;
  /** The memory limit of the record, in MiB. */
  readonly memoryMiB: number;
  /** The time limit of the record, in seconds. */
  readonly limitSeconds: number;
  /**
   * The count of the runs under the limits of the record. Only these runs give the measures. A run that passed under a
   * different time limit counts too, because a time limit does not change a run that passes.
   */
  readonly runs: number;
  /** The count of the other runs, for example runs before a change of the memory limit. */
  readonly others: number;
  /** The count of the commits of the passed runs. */
  readonly commits: number;
  /** The count of the days, in UTC, of the passed runs. */
  readonly days: number;
  /** The memory peaks of the passed runs, in MiB. */
  readonly peak?: RunMeasure;
  /** The working sets of the passed runs, in MiB. */
  readonly workingSet?: RunMeasure;
  /** The times of the passed runs on the runners of CI, in seconds. */
  readonly time?: RunMeasure;
  /** The times of the passed runs on the smallest computer, in seconds, from the speed of each run. */
  readonly smallest?: RunMeasure;
  /** The change of the memory limit. A limit that stays has none. */
  readonly change?: MemoryChange;
  /** The change of the time limit. A limit that stays has none. */
  readonly timeChange?: TimeChange;
  /** The result of the check runs of a lower limit, when the tool has the lines of check runs. */
  readonly check?: CheckResult;
  /** The reasons of the change, or of no change, each in one sentence. */
  readonly notes: readonly string[];
}

/** The options of `limitsOf`. */
export interface LimitOptions {
  /** The fewest passed runs that give a measure. The default is `LIMIT_RUNS`. */
  readonly minimum?: number;
  /** The lines of the check runs. Without them, a lower limit has no check result. */
  readonly checks?: RunMeasures;
  /** The model of the smallest computer. The default is `modelOf` of the runs. */
  readonly model?: SpeedModel;
}

/**
 * This function gives the model of the smallest computer from the speed of each run. Without the measured speed of the
 * smallest computer, the median runner needs the speeds of `minimum` runs. Fewer runs give `undefined`.
 */
export function modelOf(measures: RunMeasures, smallest?: number, minimum: number = LIMIT_RUNS): SpeedModel | undefined {
  const speeds = new Map([...measures.values()].flat().flatMap((run) => (run.opsPerSecond === undefined ? [] : [[run.run, run.opsPerSecond] as const])));
  return speedModel(speeds.size < minimum ? [] : [...speeds.values()], smallest);
}

/** This function gives the words for the count of runs that did not pass, for example `1 failure and 2 skips`. */
function missText(misses: readonly CommandRun[]): string {
  const failures = misses.filter((miss) => miss.state === "failed").length;
  const skips = misses.length - failures;
  const parts = [
    ...(failures === 0 ? [] : [`${failures} ${failures === 1 ? "failure" : "failures"}`]),
    ...(skips === 0 ? [] : [`${skips} ${skips === 1 ? "skip" : "skips"}`]),
  ];
  return parts.join(" and ");
}

/** This function gives the measure of the values of the passed runs, or `undefined` for fewer than `minimum` values. */
function measureOf(values: readonly number[], minimum: number): RunMeasure | undefined {
  if (values.length < minimum) return undefined;
  const { limit, worst, spread } = runLimit(values, { minimum });
  return { worst, spread, measure: Math.ceil(limit), median: median(values), count: values.length };
}

/** This function gives the values of one field of the runs that have it. */
function valuesOf(runs: readonly CommandRun[], field: "seconds" | "peakBytes" | "workingSetBytes", unit: number): number[] {
  return runs.flatMap((run) => (run[field] === undefined ? [] : [run[field] / unit]));
}

/** This function gives the higher memory limit of a command, or `undefined` when no rule raises it. */
function raiseOf(memoryMiB: number, window: readonly CommandRun[], workingSet: RunMeasure | undefined, notes: string[]): number | undefined {
  let raise: number | undefined;
  const stops = window.filter((run) => run.stop === "memory").length;
  if (stops > 0) {
    raise = Math.ceil(memoryMiB / LOWER_STEP);
    notes.push(`The memory limit stopped the command in ${stops} of ${window.length} runs, so the limit goes up to ${raise} MiB.`);
  }
  if (workingSet !== undefined && workingSet.measure > memoryMiB) {
    raise = Math.max(raise ?? 0, workingSet.measure);
    notes.push(`The worst working set with its spread is ${workingSet.measure} MiB, above the limit.`);
  }
  if (raise === undefined) return undefined;
  if (raise > MEMORY_RANGE.max) notes.push(`The higher limit is above the most of ${MEMORY_RANGE.max} MiB of a record.`);
  const to = Math.min(raise, MEMORY_RANGE.max);
  return to > memoryMiB ? to : undefined;
}

/** This function gives the lower memory limit of a command, or `undefined` when a rule keeps the limit. */
function lowerOf(limit: Omit<CommandLimit, "notes">, misses: readonly CommandRun[], minimum: number, notes: string[]): number | undefined {
  if (misses.length > 0) {
    notes.push(`The command did not pass in ${misses.length} of ${limit.runs} runs (${missText(misses)}), so the runs give no lower limit.`);
    return undefined;
  }
  if (limit.commits < LOWER_COMMITS || limit.days < LOWER_DAYS) {
    notes.push(`The passed runs are on ${limit.commits} commits over ${limit.days} days. A lower limit needs ${LOWER_COMMITS} commits over ${LOWER_DAYS} days.`);
    return undefined;
  }
  if (limit.peak === undefined) {
    notes.push(`The command has fewer than ${minimum} runs with a memory peak, so the runs give no lower limit.`);
    return undefined;
  }
  if (limit.memoryMiB < MEASURE_ROOM * limit.peak.measure) {
    notes.push(`The limit is under ${MEASURE_ROOM} times the worst peak with its spread, so the runs give no lower limit.`);
    return undefined;
  }
  const to = Math.max(MEMORY_RANGE.min, Math.ceil(LOWER_STEP * limit.memoryMiB));
  if (to < limit.memoryMiB) return to;
  notes.push(`The limit is the least of ${MEMORY_RANGE.min} MiB of a record.`);
  return undefined;
}

/**
 * This function gives the change of the time limit of a command, or `undefined` when a rule keeps the limit. A command
 * that uses the network gets no lower limit, because a network does not follow the speed of a computer. A lower time
 * limit needs no check run, because a runner of CI is much faster than the smallest computer.
 */
function timeChangeOf(record: CommandRecord, limit: Omit<CommandLimit, "notes">, window: readonly CommandRun[], notes: string[]): TimeChange | undefined {
  const { limitSeconds } = record;
  const need = limit.smallest?.measure;
  const stops = window.filter((run) => run.stop === "time").length;
  const raise = Math.max(stops > 0 ? Math.ceil(limitSeconds / LOWER_STEP) : 0, need !== undefined && need > limitSeconds ? need : 0);
  if (raise > 0) {
    if (stops > 0) notes.push(`The time limit stopped the command in ${stops} of ${window.length} runs, and a runner is faster than the smallest computer.`);
    if (need !== undefined && need > limitSeconds) notes.push(`The command needs ${need} s on the smallest computer, above the time limit.`);
    if (raise > TIME_RANGE.max) notes.push(`The higher time limit is above the most of ${TIME_RANGE.max} s of a record.`);
    const to = Math.min(raise, TIME_RANGE.max);
    return to > limitSeconds ? { kind: "raise", to } : undefined;
  }
  if (need === undefined || record.network || window.some((run) => run.state !== "passed")) return undefined;
  if (limit.commits < LOWER_COMMITS || limit.days < LOWER_DAYS || limitSeconds < MEASURE_ROOM * need) return undefined;
  const to = Math.max(TIME_RANGE.min, Math.ceil(LOWER_STEP * limitSeconds));
  return to < limitSeconds ? { kind: "lower", to } : undefined;
}

/**
 * This function gives the result of the check runs of a lower limit. The check runs are the lines under the lower limit
 * and the time limit of the record. Each must pass, and their median time must be in the bound of `CHECK_SLOWER`.
 */
function checkOf(record: CommandRecord, to: number, time: RunMeasure | undefined, checks: RunMeasures): CheckResult {
  const runs = (checks.get(record.id) ?? []).filter((run) => run.memoryMiB === to && run.limitSeconds === record.limitSeconds);
  if (runs.length < CHECK_RUNS) return { runs: runs.length, passed: false, reason: `Only ${runs.length} of ${CHECK_RUNS} check runs have the lower limit of ${to} MiB.` };
  const misses = runs.filter((run) => run.state !== "passed");
  if (misses.length > 0) return { runs: runs.length, passed: false, reason: `The command did not pass in ${misses.length} of ${runs.length} check runs under ${to} MiB (${missText(misses)}).` };
  const seconds = valuesOf(runs, "seconds", 1);
  if (time === undefined || seconds.length < runs.length) return { runs: runs.length, passed: false, reason: "A run has no time, so the tool cannot compare the times." };
  const bound = CHECK_SLOWER * time.median + CHECK_SECONDS;
  const checked = median(seconds);
  if (checked > bound) {
    return { runs: runs.length, passed: false, reason: `The median time of the check runs is ${checked.toFixed(1)} s, above the bound of ${bound.toFixed(1)} s.` };
  }
  return { runs: runs.length, passed: true, reason: `${runs.length} check runs passed under ${to} MiB, with a median time of ${checked.toFixed(1)} s.` };
}

/** This function gives the limits of one command record from the lines of its runs. */
function limitOf(record: CommandRecord, lines: readonly CommandRun[], options: LimitOptions, model: SpeedModel | undefined): CommandLimit {
  const minimum = options.minimum ?? LIMIT_RUNS;
  const notes: string[] = [];
  const window = lines.filter((run) => run.memoryMiB === record.memoryMiB && (run.limitSeconds === record.limitSeconds || run.state === "passed"));
  const others = lines.length - window.length;
  if (others > 0) notes.push(`${others} ${others === 1 ? "run" : "runs"} had other limits than the record, so ${others === 1 ? "it gives" : "they give"} no measure.`);
  const passed = window.filter((run) => run.state === "passed");
  const misses = window.filter((run) => run.state !== "passed");
  const peak = measureOf(valuesOf(passed, "peakBytes", MIB), minimum);
  const workingSet = measureOf(valuesOf(passed, "workingSetBytes", MIB), minimum);
  const time = measureOf(valuesOf(passed, "seconds", 1), minimum);
  const smallest = model === undefined ? undefined : measureOf(passed.flatMap((run) => (run.seconds === undefined || run.opsPerSecond === undefined ? [] : [run.seconds * model.factorOf(run.opsPerSecond)])), minimum);
  const measured = {
    id: record.id,
    memoryMiB: record.memoryMiB,
    limitSeconds: record.limitSeconds,
    runs: window.length,
    others,
    commits: new Set(passed.flatMap((run) => (run.commit === undefined ? [] : [run.commit]))).size,
    days: new Set(passed.flatMap((run) => (run.at === undefined ? [] : [run.at.slice(0, 10)]))).size,
    ...(peak === undefined ? {} : { peak }),
    ...(workingSet === undefined ? {} : { workingSet }),
    ...(time === undefined ? {} : { time }),
    ...(smallest === undefined ? {} : { smallest }),
  };
  if (window.length === 0) return { ...measured, notes: [...notes, "No run has the limits of the record."] };
  const timeChange = timeChangeOf(record, measured, window, notes);
  const base = { ...measured, ...(timeChange === undefined ? {} : { timeChange }) };
  const raise = raiseOf(record.memoryMiB, window, workingSet, notes);
  if (raise !== undefined) return { ...base, change: { kind: "raise", to: raise }, notes };
  const lower = lowerOf(base, misses, minimum, notes);
  if (lower === undefined) return { ...base, notes };
  const check = options.checks === undefined ? undefined : checkOf(record, lower, time, options.checks);
  return { ...base, change: { kind: "lower", to: lower }, ...(check === undefined ? {} : { check }), notes };
}

/**
 * This function gives the limits of each command record from the lines of its runs, in the order of the records. Only
 * the runs under the limits of a record give its measures. Thus a change of a memory limit starts its measures again. A
 * measure of a command with no record comes last.
 */
export function limitsOf(records: readonly CommandRecord[], measures: RunMeasures, options: LimitOptions = {}): readonly CommandLimit[] {
  const model = options.model ?? modelOf(measures, undefined, options.minimum);
  const limits = records.map((record) => limitOf(record, measures.get(record.id) ?? [], options, model));
  const known = new Set(records.map((record) => record.id));
  const strays = [...measures]
    .filter(([id]) => !known.has(id))
    .map(([id, runs]): CommandLimit => ({ id, memoryMiB: 0, limitSeconds: 0, runs: 0, others: runs.length, commits: 0, days: 0, notes: ["No command record has this id."] }));
  return [...limits, ...strays];
}

/** This function gives the lower limits that wait for their check runs, by the id of the command, in MiB. */
export function proposalsOf(limits: readonly CommandLimit[]): Readonly<Record<string, number>> {
  return Object.fromEntries(limits.flatMap((limit) => (limit.change?.kind === "lower" ? [[limit.id, limit.change.to] as const] : [])));
}

/** The new limits of one command record. A limit that stays is absent. */
export interface LimitWrite {
  readonly memoryMiB?: number;
  readonly limitSeconds?: number;
}

/**
 * This function gives the limits to write. They are each raise, each change of a time limit, and each lower memory
 * limit whose check runs passed.
 */
export function writesOf(limits: readonly CommandLimit[]): readonly (LimitWrite & { readonly id: string })[] {
  return limits.flatMap(({ id, change, check, timeChange }) => {
    const memory = change !== undefined && (change.kind === "raise" || check?.passed === true) ? { memoryMiB: change.to } : {};
    const time = timeChange === undefined ? {} : { limitSeconds: timeChange.to };
    const write = { id, ...memory, ...time };
    return Object.keys(write).length === 1 ? [] : [write];
  });
}

/**
 * This function gives the text of a command record file with its new limits, in the form of each record file. It
 * throws an `Error` for a text that is not a record with attrs.
 */
export function withLimits(text: string, { memoryMiB, limitSeconds }: LimitWrite, path: string): string {
  const record: unknown = JSON.parse(text);
  if (!isRecord(record) || !isRecord(record["attrs"])) throw new Error(`${path}: the file is not a record with attrs.`);
  const limits = { ...(memoryMiB === undefined ? {} : { memoryMiB }), ...(limitSeconds === undefined ? {} : { limitSeconds }) };
  return recordText({ ...record, attrs: { ...record["attrs"], ...limits } } as unknown as EntityRecord);
}

/** This function gives the cell of a measure with its spread. */
function measureCell(measure: RunMeasure | undefined, unit: string): string {
  return measure === undefined ? "" : `${measure.worst.toFixed(1)} ${unit} (spread ${measure.spread.toFixed(1)})`;
}

/** This function gives the cell of the memory limit and its change. */
function limitCell(limit: CommandLimit): string {
  if (limit.memoryMiB === 0) return "";
  if (limit.change === undefined) return `${limit.memoryMiB} MiB`;
  const to = `${limit.memoryMiB} MiB → ${limit.change.to} MiB`;
  if (limit.change.kind === "raise") return `${to} (raise)`;
  if (limit.check === undefined) return `${to} (waits for ${CHECK_RUNS} check runs)`;
  return `${to} (${limit.check.passed ? "checked" : "check failed"})`;
}

/** This function gives the cell of the time limit and its change. */
function timeCell({ limitSeconds, timeChange }: CommandLimit): string {
  if (limitSeconds === 0) return "";
  return timeChange === undefined ? `${limitSeconds} s` : `${limitSeconds} s → ${timeChange.to} s (${timeChange.kind})`;
}

/**
 * This function gives the report of the limits as Markdown. The first lines count the runs and the changes, and tell
 * the rules. Then a table has one row for each command. The `model` is the model of `limitsOf`.
 */
export function reportOfLimits(limits: readonly CommandLimit[], measures: RunMeasures, model: SpeedModel | undefined = modelOf(measures)): string {
  const all = [...measures.values()].flat();
  const runs = new Set(all.map((run) => run.run)).size;
  const commits = new Set(all.flatMap((run) => (run.commit === undefined ? [] : [run.commit]))).size;
  const days = new Set(all.flatMap((run) => (run.at === undefined ? [] : [run.at.slice(0, 10)]))).size;
  const raises = limits.filter((limit) => limit.change?.kind === "raise").length;
  const lowers = limits.filter((limit) => limit.change?.kind === "lower");
  const checked = lowers.filter((limit) => limit.check?.passed === true).length;
  const checks = lowers.some((limit) => limit.check !== undefined) ? ` ${checked} of ${lowers.length} lower limits passed their check runs.` : "";
  const rows = limits.map((limit) =>
    [limit.id, String(limit.runs), String(limit.commits), String(limit.days), measureCell(limit.peak, "MiB"), measureCell(limit.workingSet, "MiB"), measureCell(limit.time, "s"), measureCell(limit.smallest, "s"), limitCell(limit), timeCell(limit), [...limit.notes, ...(limit.check === undefined ? [] : [limit.check.reason])].join(" ")]
      .map(escapeMarkdown)
      .join(" | "),
  );
  return [
    `${runs} runs of the commands gate are on ${commits} commits over ${days} days.`,
    `The memory limit goes up for ${raises}, and a lower limit is proposed for ${lowers.length} of ${limits.length} commands.${checks}`,
    "",
    `- A memory stop raises the limit by a third. The memory limit or the heap limit of V8 gives a memory stop.`,
    `- A worst working set with its spread above the limit raises the limit to that value.`,
    `- A lower limit needs passed runs on ${LOWER_COMMITS} commits over ${LOWER_DAYS} days, and no miss under the limits of the record.`,
    `- The limit must be ${MEASURE_ROOM} times the worst peak with its spread, or more. The lower limit is ${LOWER_STEP} of the limit.`,
    `- The lower limit needs ${CHECK_RUNS} check runs that pass. Their median time must be at most ${CHECK_SLOWER} times the median time of the runs, plus ${CHECK_SECONDS} s.`,
    model === undefined
      ? `- A time on the smallest computer needs the speeds of ${LIMIT_RUNS} runs, so these runs give no time limit.`
      : `- ${model.source} The speed of each run gives its time on that computer.`,
    `- The time limit goes up to the worst time on the smallest computer with its spread. A time stop raises it by a third.`,
    `- A lower time limit is ${LOWER_STEP} of the limit. The limit must be ${MEASURE_ROOM} times that time, on ${LOWER_COMMITS} commits over ${LOWER_DAYS} days, with no miss and no network.`,
    "",
    "| Command | Runs | Commits | Days | Worst peak | Worst working set | Worst time | On the smallest computer | Memory limit | Time limit | Notes |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...rows.map((row) => `| ${row} |`),
    "",
  ].join("\n");
}
