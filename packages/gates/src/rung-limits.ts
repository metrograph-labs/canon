// The limits of a runner of CI for a large rung (roadmap C121). The laws of the smaller rungs tell which step stops
// first at a count of targets that no run measured. The driver then skips a step that has no time or disk left, so a
// large rung gives a line for each step and does not stop with no answer.
import { totalmem } from "node:os";
import { type CostLaw, type CostRange, costBeyond, costText, type CostUnit, HEAP_STEP, type Verdict, verdictOf } from "./rung-laws.ts";
import type { RungLine } from "./rungs.ts";

const MINUTE = 60_000;
const GIB = 2 ** 30;

/** The limits of one run of a rung. */
export interface RungLimits {
  /** The longest time of one step, in milliseconds. */
  readonly stepMs: number;
  /** The longest time of all steps of a rung, in milliseconds. */
  readonly jobMs: number;
  /** The memory of the runner, in MiB. */
  readonly memoryMiB: number;
  /** The free disk of the runner at the start of a job, in bytes. */
  readonly diskBytes: number;
  /** The free count of files of the disk at the start of a job. A disk can have free bytes and no free file. */
  readonly diskFiles?: number;
  /** The largest site that GitHub Pages accepts, in bytes. */
  readonly siteBytes: number;
}

/**
 * The limits of a standard Linux runner of a public repository, and of a GitHub Pages site. The disk is the size that the
 * documents of GitHub promise. A real runner had 85 GiB of free disk, so `runnerLimits` reads the limits of the run.
 */
export const STANDARD_RUNNER: RungLimits = { stepMs: 30 * MINUTE, jobMs: 270 * MINUTE, memoryMiB: 16 * 1024, diskBytes: 14 * GIB, siteBytes: 10 ** 9 };

/**
 * This function gives the limits of the runners of a run: the least memory, free disk and free count of files of its rungs. The
 * line `grow` has them. An older line does not, so the free disk then comes from the line `sizes`, which is after the
 * growth. A limit that no line has comes from `base`.
 */
export function runnerLimits(lines: readonly RungLine[], base: RungLimits = STANDARD_RUNNER): RungLimits {
  const least = (step: string, name: string): number | undefined => {
    const values = lines.flatMap((line) => (line.step === step && line.facts?.[name] !== undefined ? [line.facts[name]] : []));
    return values.length === 0 ? undefined : Math.min(...values);
  };
  const files = least("grow", "freeFiles");
  return {
    ...base,
    memoryMiB: least("grow", "memoryMiB") ?? base.memoryMiB,
    diskBytes: least("grow", "freeDiskBytes") ?? least("sizes", "freeDiskBytes") ?? base.diskBytes,
    // Some file systems make their inodes on demand, and they tell 0 free ones. That is no limit
    ...(files === undefined || files === 0 ? {} : { diskFiles: files }),
  };
}

/** The part of the memory that the heap of a step can use. The rest is for the other memory of Node.js and for the system. */
const HEAP_SHARE = 0.75;

/**
 * This function gives the heap limit of a step, in MiB, from the memory of the computer. The default limit of V8 is much
 * less than the memory: approximately 4 GiB. With that default, a step on a runner of 16 GiB fails while most of the
 * memory is free. The laws of the memory do not show it.
 */
export function heapMiB(memoryMiB: number): number {
  return Math.floor(memoryMiB * HEAP_SHARE);
}

/** This function gives the arguments of Node.js that start a step with the reporter, with the heap of the computer and with more `flags`. */
export function stepArgv(reporter: string, argv: readonly string[], memoryMiB: number, flags: readonly string[] = []): readonly string[] {
  return [process.execPath, `--max-old-space-size=${String(heapMiB(memoryMiB))}`, ...flags, "--import", reporter, ...argv];
}

/** This function gives the memory that this process can use, in MiB. A container can have a limit under the memory of the computer. */
export function usableMemoryMiB(): number {
  const limit = process.constrainedMemory();
  return Math.floor((limit > 0 ? Math.min(limit, totalmem()) : totalmem()) / 2 ** 20);
}

/** One cost of a rung against its limit. */
export interface LimitRead {
  readonly step: string;
  readonly what: string;
  readonly unit: CostUnit;
  readonly cost: CostRange;
  readonly limit: number;
  /**
   * `above`: the low end of the cost is over the limit, so the step stops. `cannot decide`: only the high end is over
   * it. `within`: the full cost is under the limit.
   */
  readonly verdict: Verdict;
}

/** This function compares a cost with its limit. */
function readOf(step: string, what: string, unit: CostUnit, cost: CostRange, limit: number): LimitRead {
  return { step, what, unit, cost, limit, verdict: verdictOf(cost, limit) };
}

/** This function adds the ranges. A range with no interval adds its value to each end. */
function sumOf(ranges: readonly CostRange[]): CostRange {
  const sum = (part: (range: CostRange) => number): number => ranges.reduce((total, range) => total + part(range), 0);
  return { value: sum((range) => range.value), low: sum((range) => range.low ?? range.value), high: sum((range) => range.high ?? range.value) };
}

/**
 * The most heap that a step needs, as a multiple of its live heap. V8 stops a step whose collections free too little, so a
 * step needs some more than its live heap. At 9,958 targets the smallest heap of five steps was 0.98 to 1.12 times their
 * live heap (docs/STORAGE.md). The factor has room for a larger rung.
 */
export const HEAP_ROOM = 1.5;

/** This function gives the heap that a step needs, in MiB, from its live heap in bytes. */
function needOf(live: CostRange): CostRange {
  const mib = (bytes: number): number => bytes / 2 ** 20;
  return { value: mib(live.value), low: mib(live.low ?? live.value), high: mib(live.high ?? live.value) * HEAP_ROOM };
}

/** The part of the name of a law that follows the name of its step. */
const PEAK = ": peak";

/**
 * This function gives each cost of a rung against its limit, in the order of the steps. After the steps come the
 * totals: the time of one round, the disk with one clone and one build, and the size of the site. Each cost over the
 * largest rung has the error of its law in its interval.
 *
 * A step of `HEAP_STEP` can give the live heap of a step. The memory of the step is then from the live heap to `HEAP_ROOM`
 * times that heap. Else it is the memory peak.
 *
 * The time of one round has no step of `HEAP_STEP`. The driver starts these steps last, so they only use the time that is left.
 */
export function limitReads(laws: readonly CostLaw[], targets: number, limits: RungLimits = STANDARD_RUNNER): readonly LimitRead[] {
  const reads: LimitRead[] = [];
  const times: CostRange[] = [];
  const at = (measure: string): CostRange | undefined => {
    const law = laws.find((other) => other.measure === measure);
    return law === undefined ? undefined : costBeyond(law, targets);
  };
  for (const law of laws) {
    const cost = costBeyond(law, targets);
    if (cost === undefined) continue;
    if (law.unit === "ms" && !law.measure.includes(": ")) {
      times.push(cost);
      reads.push(readOf(law.measure, "time", "ms", cost, limits.stepMs));
    } else if (law.measure.endsWith(PEAK)) {
      const step = law.measure.slice(0, -PEAK.length);
      const live = at(`${HEAP_STEP}${step}: liveHeapBytes`);
      reads.push(readOf(step, "memory", "MiB", live === undefined ? cost : needOf(live), heapMiB(limits.memoryMiB)));
    }
  }
  if (times.length > 0) reads.push(readOf("all steps", "time of one round", "ms", sumOf(times), limits.jobMs));
  const source = at("sizes: diskBytes");
  const pack = at("sizes: packBytes");
  const site = at("payload: distBytes");
  if (source !== undefined) {
    // The checkout and one clone are on the disk together, each with its files and its pack. The build comes after them.
    const copy = sumOf([source, ...(pack === undefined ? [] : [pack])]);
    reads.push(readOf("git clone --depth 1", "disk", "bytes", sumOf([copy, copy]), limits.diskBytes));
    const records = at("sizes: records");
    if (records !== undefined && limits.diskFiles !== undefined) reads.push(readOf("git clone --depth 1", "count of files", "count", sumOf([records, records]), limits.diskFiles));
    if (site !== undefined) reads.push(readOf("site build", "disk", "bytes", sumOf([copy, site]), limits.diskBytes));
  }
  if (site !== undefined) reads.push(readOf("site", "size on GitHub Pages", "bytes", site, limits.siteBytes));
  return reads;
}

/**
 * This function gives the answer for a large rung in Markdown. It names the first step that stops, and it tells how to
 * measure the rung. Its table has each cost over half of its limit. The text has the limits, because each runner has its own.
 */
export function limitText(laws: readonly CostLaw[], targets: number, limits: RungLimits = STANDARD_RUNNER): string {
  const count = `${targets.toLocaleString("en-US")} targets`;
  const reads = limitReads(laws, targets, limits);
  if (reads.length === 0) return `No law tells the costs of ${count}.`;
  const stops = reads.filter((read) => read.verdict === "above");
  const open = reads.filter((read) => read.verdict === "cannot decide");
  const first = stops[0];
  const lines = [
    first === undefined
      ? `The laws show no step that stops at ${count}.`
      : `The first stop at ${count} is \`${first.step}\`, because of its ${first.what}.`,
    `The limits are a heap of ${costText("MiB", heapMiB(limits.memoryMiB))} and ${costText("bytes", limits.diskBytes)} of free disk.`,
    ...(open.length === 0 ? [] : [`The laws cannot decide: ${open.map((read) => `\`${read.step}\` (${read.what})`).join(", ")}.`]),
  ];
  const how = new Set(stops.map((read) => (["disk", "count of files", "memory"].includes(read.what) ? "A larger runner measures the steps with too little memory or disk." : read.what.startsWith("time") ? "One round with fewer steps measures the steps that keep to the time." : "A Pages site cannot hold these files. The site needs a different store for them.")));
  const near = reads.filter((read) => !((read.cost.high ?? read.cost.value) <= read.limit / 2));
  const rows = near.map((read) => {
    const text = (value: number): string => (Number.isFinite(value) ? costText(read.unit, value) : "not known");
    const range = read.cost.low === undefined || read.cost.high === undefined ? "" : ` (${text(read.cost.low)} to ${text(read.cost.high)})`;
    return `| ${read.step} | ${read.what} | ${text(read.cost.value)}${range} | ${text(read.limit)} | ${read.verdict} |`;
  });
  return [
    ...lines,
    ...how,
    ...(rows.length === 0 ? ["", "Each cost is under half of its limit."] : ["", "| Step | Cost | At this count | Limit | Verdict |", "| --- | --- | --- | --- | --- |", ...rows]),
  ].join("\n");
}

/** The search of `memoryStop` ends at this multiple of the largest rung. A law tells nothing about a count far over its rungs. */
const SEARCH_FACTOR = 100;

/** The counts of targets at which the heap of a runner stops a step. A count that is undefined is over the end of the search. */
export interface MemoryStop {
  readonly step: string;
  /** The end of the search. */
  readonly most: number;
  /** The largest count with the verdict `within`: the runner holds the step. */
  readonly holds: number | undefined;
  /** The count at which the live heap of the law is equal to the heap limit. */
  readonly stops: number | undefined;
  /** The smallest count with the verdict `above`: the runner cannot hold the step. */
  readonly over: number | undefined;
}

/**
 * This function gives the first count of targets at which `test` gives true, or undefined when it gives false up to
 * `most`. A cost grows with the targets, so the test changes one time. The function `lawReach` of the capacity models searches
 * one law only. This test has the error of the law and the room of the heap too.
 */
function firstCount(test: (targets: number) => boolean, most: number): number | undefined {
  let low = 0;
  let high = most;
  if (!test(high)) return undefined;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (test(middle)) high = middle;
    else low = middle;
  }
  return high;
}

/**
 * This function gives the counts of targets at which the heap stops a step, from the law of its live heap. The step needs its live
 * heap or more, and `HEAP_ROOM` times that heap or less. A step with no law of its live heap gives undefined, because a
 * peak is not a need.
 */
export function memoryStop(laws: readonly CostLaw[], step: string, limits: RungLimits = STANDARD_RUNNER): MemoryStop | undefined {
  const measures = [`${step}${PEAK}`, `${HEAP_STEP}${step}: liveHeapBytes`];
  const own = laws.filter((law) => measures.includes(law.measure));
  if (own.length < measures.length) return undefined;
  const at = (targets: number): LimitRead | undefined => limitReads(own, targets, limits).find((read) => read.what === "memory");
  const most = SEARCH_FACTOR * Math.max(...own.map((law) => law.to));
  const open = firstCount((targets) => at(targets)?.verdict !== "within", most);
  return {
    step,
    most,
    holds: open === undefined ? undefined : open - 1,
    stops: firstCount((targets) => (at(targets)?.cost.value ?? 0) > heapMiB(limits.memoryMiB), most),
    over: firstCount((targets) => at(targets)?.verdict === "above", most),
  };
}

/** This function gives the table of `memoryStop` in Markdown, with a row for each step that has a law of its live heap. The first stop comes first. */
export function memoryStopText(laws: readonly CostLaw[], limits: RungLimits = STANDARD_RUNNER): string {
  const stops = laws.flatMap((law) => (law.measure.endsWith(PEAK) ? (memoryStop(laws, law.measure.slice(0, -PEAK.length), limits) ?? []) : []));
  if (stops.length === 0) return "No step has a law of its live heap.";
  const text = (count: number | undefined, most: number): string => (count === undefined ? `over ${most.toLocaleString("en-US")}` : count.toLocaleString("en-US"));
  const rows = stops.toSorted((a, b) => (a.holds ?? Infinity) - (b.holds ?? Infinity)).map((stop) => `| ${stop.step} | ${text(stop.holds, stop.most)} | ${text(stop.stops, stop.most)} | ${text(stop.over, stop.most)} |`);
  return [
    `The heap of the runner is ${costText("MiB", heapMiB(limits.memoryMiB))}. A step needs its live heap or more, and ${String(HEAP_ROOM)} times that heap or less.`,
    "",
    "| Step | Holds up to | Live heap at the limit | Stops at each count from |",
    "| --- | --- | --- | --- |",
    ...rows,
  ].join("\n");
}

/** The build of the site. It is the first step that the memory of a runner stops. */
export const BUILD_STEP = "site build";

/** This function tells if a line is a measure: its step started and ended with no fault. */
export function isMeasure(line: RungLine): boolean {
  return line.wallMs !== undefined && line.skipped === undefined && line.fault === undefined;
}

/**
 * This function gives a problem for each rung that measures the build of the site and does not measure its live heap. With no such
 * measure, the count of targets at which the build stops comes from smaller rungs or from a peak. A peak is not a need.
 */
export function heapProblems(lines: readonly RungLine[]): readonly string[] {
  const heap = `${HEAP_STEP}${BUILD_STEP}`;
  const rungsOf = (step: string): ReadonlySet<number> => new Set(lines.filter((line) => line.step === step && isMeasure(line)).map((line) => line.rung));
  const measured = rungsOf(heap);
  return [...rungsOf(BUILD_STEP)].filter((rung) => !measured.has(rung)).map((rung) => {
    const line = lines.find((other) => other.rung === rung && other.step === heap);
    return `The rung ${rung.toLocaleString("en-US")} has no measure of the live heap of \`${BUILD_STEP}\`: ${line?.skipped ?? line?.fault ?? "it has no line"}.`;
  });
}

/** The state of a rung before a step starts. */
export interface StepState {
  readonly round: number;
  /** The time from the start of the rung, in milliseconds. */
  readonly elapsedMs: number;
  /** The time budget of the rung, in milliseconds. */
  readonly budgetMs: number;
  /** The time of the round before this one, or undefined for the first round. */
  readonly lastMs?: number | undefined;
  /** The step had a fault in the round before this one. */
  readonly lastFault?: boolean | undefined;
  /** The step that this step measures again had a fault, or it did not start. */
  readonly plainFault?: boolean | undefined;
  /** The free disk, in bytes. */
  readonly freeBytes?: number | undefined;
  /** The disk that the step needs, in bytes. */
  readonly needBytes?: number | undefined;
}

/**
 * This function gives the reason to skip a step, or undefined to start it. A step with a fault in one round has the
 * same fault in the next one, so more rounds only use time. A step also needs time in the budget and disk.
 */
export function skipReason(state: StepState): string | undefined {
  const left = state.budgetMs - state.elapsedMs;
  if (state.round > 1 && state.lastFault === true) return "the round before had a fault";
  if (state.plainFault === true) return "the step that it measures has no value";
  if (left <= 0) return "the time budget of the rung is used";
  if (state.lastMs !== undefined && state.lastMs > left) return `the round before took ${costText("ms", state.lastMs)}, and the budget has ${costText("ms", left)}`;
  if (state.needBytes !== undefined && state.freeBytes !== undefined && state.needBytes > state.freeBytes) {
    return `the step needs ${costText("bytes", state.needBytes)} of disk, and ${costText("bytes", state.freeBytes)} is free`;
  }
  return undefined;
}

/**
 * This function tells if the budget of the rung stopped a step that measures another step again. Such a step gets only the
 * time that the read path leaves. So its stop is a skip, and not a fault of the ontology. A step that had its full
 * `stepMs` has a fault, and each step of the read path has one too.
 */
export function cutByBudget(state: { readonly timedOut: boolean; readonly measuresAgain: boolean; readonly leftMs: number; readonly stepMs: number }): boolean {
  return state.timedOut && state.measuresAgain && state.leftMs < state.stepMs;
}

/** The most characters of the reason of a fault. */
const MOST_REASON = 300;

/**
 * This function gives the reason of a fault from the stderr of a step. A step with no memory left ends with the native
 * stack of V8, so its last line is a frame and no reason. The line of the fatal error is the reason then.
 */
export function faultReason(stderr: string): string {
  const lines = stderr.trim().split("\n").map((line) => line.trim());
  return (lines.find((line) => line.startsWith("FATAL ERROR")) ?? lines[lines.length - 1] ?? "").slice(0, MOST_REASON);
}
