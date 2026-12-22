// The speed of a computer and the time of a command on the smallest computer (roadmap C63). A runner of CI is faster
// than the smallest computer, and two runners do not have one speed. Each run of the commands gate thus measures the
// speed of its runner with the compute probe of rigor-bench. The speed turns the time of a command on a runner into its
// time on the smallest computer.
import { COMPUTE_LANE_SOURCE, measureCompute, type ComputeOptions } from "@mark1russell7/rigor-bench/compute";
import { nodeLanes, type LaneFactory } from "@mark1russell7/rigor-bench/bandwidth/node";
import { median } from "@mark1russell7/rigor-statistics";
import { DEFAULT_CPU_FACTOR } from "@mark1russell7/rigor-testkit/test-cpu";

/** The speed of one thread of a computer, from the compute probe. */
export interface ComputerSpeed {
  /** The median rate of the rounds, in int8 multiply-adds per second. */
  readonly opsPerSecond: number;
  /** The bootstrap interval of the median. */
  readonly low: number;
  readonly high: number;
}

/**
 * This function measures the speed of one thread of this computer. The probe takes less than one second. One thread is
 * the measure, because the slowest part of a command is one thread of Node.js.
 */
export async function measureSpeed(makeLane: LaneFactory = nodeLanes(COMPUTE_LANE_SOURCE), options: Omit<ComputeOptions, "threads"> = {}): Promise<ComputerSpeed> {
  const { best } = await measureCompute(makeLane, { ...options, threads: [1] });
  return { opsPerSecond: best.opsPerSecond, low: best.low, high: best.high };
}

/** The model of the smallest computer: it gives the factor of the time of a command from the speed of a runner. */
export interface SpeedModel {
  /** The source of the model, in one sentence, for the report. */
  readonly source: string;
  /** This function gives the time on the smallest computer divided by the time on a runner of this speed. */
  readonly factorOf: (opsPerSecond: number) => number;
}

/**
 * This function gives the model of the smallest computer.
 *
 * With `smallest`, the measured speed of the smallest computer, the factor is the speed of the runner divided by it.
 * Without it, the factor of the median runner of `speeds` is `DEFAULT_CPU_FACTOR` of rigor-testkit, which comes from one
 * measurement on a slow computer. A faster runner has a larger factor, and a slower runner has a smaller factor. The
 * function gives `undefined` for no speed and no `smallest`.
 */
export function speedModel(speeds: readonly number[], smallest?: number): SpeedModel | undefined {
  if (smallest !== undefined) {
    if (!Number.isFinite(smallest) || smallest <= 0) throw new Error(`The speed of the smallest computer is not a number above 0: ${smallest}.`);
    return { source: `The smallest computer has a measured speed of ${rateText(smallest)}.`, factorOf: (rate) => rate / smallest };
  }
  if (speeds.length === 0) return undefined;
  const typical = median(speeds);
  return {
    source: `The smallest computer is ${DEFAULT_CPU_FACTOR} times slower than the median runner, which has a speed of ${rateText(typical)}.`,
    factorOf: (rate) => (DEFAULT_CPU_FACTOR * rate) / typical,
  };
}

/** This function gives the text of a speed, for example `1.25 G multiply-adds/s`. */
export function rateText(opsPerSecond: number): string {
  return `${(opsPerSecond / 1e9).toFixed(2)} G multiply-adds/s`;
}
