// The limits of a runner of CI for a large rung (roadmap C121). The laws of the smaller rungs tell which step stops
// first at a count of targets that no run measured. The driver then skips a step that has no time or disk left, so a
// large rung gives a line for each step and does not stop with no answer.
import { totalmem } from "node:os";
import { type CostLaw, type CostRange, costAt, costText, type CostUnit } from "./rung-laws.ts";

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
  /** The largest site that GitHub Pages accepts, in bytes. */
  readonly siteBytes: number;
}

/** The limits of a standard Linux runner of a public repository, and of a GitHub Pages site. */
export const STANDARD_RUNNER: RungLimits = { stepMs: 30 * MINUTE, jobMs: 270 * MINUTE, memoryMiB: 16 * 1024, diskBytes: 14 * GIB, siteBytes: 10 ** 9 };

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

/** This function gives the arguments of Node.js that start a step with the reporter and with the heap of the computer. */
export function stepArgv(reporter: string, argv: readonly string[], memoryMiB: number): readonly string[] {
  return [process.execPath, `--max-old-space-size=${String(heapMiB(memoryMiB))}`, "--import", reporter, ...argv];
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
   * `stops`: the low end of the cost is over the limit. `open`: only the high end is over it, so the laws do not
   * tell. `passes`: the full cost is under the limit.
   */
  readonly read: "stops" | "open" | "passes";
}

/** This function compares a cost with its limit. */
function readOf(step: string, what: string, unit: CostUnit, cost: CostRange, limit: number): LimitRead {
  const low = cost.low ?? cost.value;
  const high = cost.high ?? cost.value;
  return { step, what, unit, cost, limit, read: low > limit ? "stops" : high > limit ? "open" : "passes" };
}

/** This function adds the ranges. A range with no interval adds its value to each end. */
function sumOf(ranges: readonly CostRange[]): CostRange {
  const sum = (part: (range: CostRange) => number): number => ranges.reduce((total, range) => total + part(range), 0);
  return { value: sum((range) => range.value), low: sum((range) => range.low ?? range.value), high: sum((range) => range.high ?? range.value) };
}

/** The part of the name of a law that follows the name of its step. */
const PEAK = ": peak";

/**
 * This function gives each cost of a rung against its limit, in the order of the steps. After the steps come the
 * totals: the time of one round, the disk with one clone and one build, and the size of the site.
 */
export function limitReads(laws: readonly CostLaw[], targets: number, limits: RungLimits = STANDARD_RUNNER): readonly LimitRead[] {
  const reads: LimitRead[] = [];
  const times: CostRange[] = [];
  const at = (measure: string): CostRange | undefined => {
    const law = laws.find((other) => other.measure === measure);
    return law === undefined ? undefined : costAt(law, targets);
  };
  for (const law of laws) {
    const cost = costAt(law, targets);
    if (cost === undefined) continue;
    if (law.unit === "ms" && !law.measure.includes(": ")) {
      times.push(cost);
      reads.push(readOf(law.measure, "time", "ms", cost, limits.stepMs));
    } else if (law.measure.endsWith(PEAK)) {
      reads.push(readOf(law.measure.slice(0, -PEAK.length), "memory", "MiB", cost, heapMiB(limits.memoryMiB)));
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
    if (site !== undefined) reads.push(readOf("site build", "disk", "bytes", sumOf([copy, site]), limits.diskBytes));
  }
  if (site !== undefined) reads.push(readOf("site", "size on GitHub Pages", "bytes", site, limits.siteBytes));
  return reads;
}

/**
 * This function gives the answer for a large rung in Markdown. It names the first step that stops, and it tells how to
 * measure the rung. Its table has each cost over half of its limit.
 */
export function limitText(laws: readonly CostLaw[], targets: number, limits: RungLimits = STANDARD_RUNNER): string {
  const count = `${targets.toLocaleString("en-US")} targets`;
  const reads = limitReads(laws, targets, limits);
  if (reads.length === 0) return `No law tells the costs of ${count}.`;
  const stops = reads.filter((read) => read.read === "stops");
  const open = reads.filter((read) => read.read === "open");
  const first = stops[0];
  const lines = [
    first === undefined
      ? `The laws show no step that stops at ${count} on a standard runner.`
      : `The first stop at ${count} on a standard runner is \`${first.step}\`, because of its ${first.what}.`,
    ...(open.length === 0 ? [] : [`The intervals do not tell for: ${open.map((read) => `\`${read.step}\` (${read.what})`).join(", ")}.`]),
  ];
  const how = new Set(stops.map((read) => (read.what === "disk" || read.what === "memory" ? "A larger runner measures the steps with too little memory or disk." : read.what.startsWith("time") ? "One round with fewer steps measures the steps that keep to the time." : "A Pages site cannot hold these files. The site needs a different store for them.")));
  const near = reads.filter((read) => (read.cost.high ?? read.cost.value) > read.limit / 2);
  const rows = near.map((read) => {
    const text = (value: number): string => costText(read.unit, value);
    const range = read.cost.low === undefined || read.cost.high === undefined ? "" : ` (${text(read.cost.low)} to ${text(read.cost.high)})`;
    return `| ${read.step} | ${read.what} | ${text(read.cost.value)}${range} | ${text(read.limit)} | ${read.read} |`;
  });
  return [
    ...lines,
    ...how,
    ...(rows.length === 0 ? ["", "Each cost is under half of its limit."] : ["", "| Step | Cost | At this count | Limit | Read |", "| --- | --- | --- | --- | --- |", ...rows]),
  ].join("\n");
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
  if (left <= 0) return "the time budget of the rung is used";
  if (state.lastMs !== undefined && state.lastMs > left) return `the round before took ${costText("ms", state.lastMs)}, and the budget has ${costText("ms", left)}`;
  if (state.needBytes !== undefined && state.freeBytes !== undefined && state.needBytes > state.freeBytes) {
    return `the step needs ${costText("bytes", state.needBytes)} of disk, and ${costText("bytes", state.freeBytes)} is free`;
  }
  return undefined;
}
