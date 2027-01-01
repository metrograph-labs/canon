// The limits of a trial (roadmap C116). They come from the measured share of claimable targets that close, and from the
// two errors that a trial permits. No limit is a number that a person chose for the trial.
import { binomialTest, poissonInterval, wilson } from "@mark1russell7/rigor-statistics";
import type { CloseSample, CloseShare } from "./close-sample.ts";
import { shareOfSample } from "./close-sample.ts";
import sample from "./close-sample.json" with { type: "json" };

/** The limits of a trial. `trialPlanOf` gives them from a measured share of closes. */
export interface TrialLimits {
  /** The most open samples at one time. */
  readonly wave: number;
  /** The most samples in all. */
  readonly most: number;
  /** The days that a sample stays open. */
  readonly days: number;
  /** The floor of the share of closed samples. */
  readonly floor: number;
  /**
   * The share at which a kind is poor, and the most chance that it goes live. `decideTrial` holds that chance at each
   * count of samples. With no value, only the floor decides.
   */
  readonly poor?: { readonly share: number; readonly wrong: number } | undefined;
}

/** The most samples of a trial. A trial that needs more samples asks too much work of the people who merge. */
export const RATE_MOST = 100;

/** The chance that a kind with the measured share goes live. */
export const RATE_POWER = 0.8;

/** The most chance that a poor kind goes live. A poor kind closes at `RATE_POOR` of the measured share. */
export const RATE_WRONG = 0.1;

/** The part of the measured share at which a kind is poor. */
export const RATE_POOR = 0.25;

/** The waves that draw each sample of a trial. */
const RATE_WAVES = 4;

/** The errors that a trial permits. */
export interface TrialDesign {
  /** The least chance that a kind with the measured share goes live, above 0.5 and below 1. */
  readonly power: number;
  /** The most chance that a poor kind goes live, above 0 and below 0.5. */
  readonly wrong: number;
}

/** The errors that each trial permits at this time. */
export const TRIAL_DESIGN: TrialDesign = { power: RATE_POWER, wrong: RATE_WRONG };

/** The limits of a trial with what they can decide. */
export interface TrialPlan {
  readonly limits: TrialLimits;
  /** The count of closes that takes a kind live. */
  readonly closes: number;
  /** The count of samples that the design needs. */
  readonly needed: number;
  /** This field is `true` when the needed count is at most `RATE_MOST`. Else the trial has `RATE_MOST` samples and less power than the design. */
  readonly decides: boolean;
  /** The chance that a kind goes live when it closes at the low end of the share. */
  readonly power: number;
  /** The chance that a kind goes live when it closes at `RATE_POOR` of the low end. */
  readonly wrong: number;
}

/** The most closes of the search of a design. A design that needs more closes has no trial. */
const CLOSES_MOST = 100;

/**
 * This function gives the count of closes that separates a good kind from a poor kind. It uses the Poisson law, which is
 * the law of the closes at a small share. So the count does not change with the share. The binomial law has a smaller
 * spread, so the count also holds at a large share.
 */
function closesOf({ power, wrong }: TrialDesign): number | undefined {
  for (let closes = 1; closes <= CLOSES_MOST; closes += 1) {
    // The fewest expected closes that give the power, and the most expected closes that keep the error
    const good = poissonInterval(closes - 1, 1, 2 * power - 1).high;
    const poor = poissonInterval(closes, 1, 1 - 2 * wrong).low;
    if (good * RATE_POOR <= poor) return closes;
  }
  return undefined;
}

/** This function gives the smallest count of samples at which `closes` closes have the chance `power` at the share `share`. */
function samplesOf(closes: number, share: number, power: number): number {
  const enough = (count: number): boolean => binomialTest(closes, count, share, "greater") >= power;
  let high = closes;
  while (!enough(high)) high *= 2;
  let low = Math.max(closes - 1, Math.floor(high / 2));
  // The chance grows with the count, so the halves find the smallest count
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (enough(middle)) high = middle;
    else low = middle;
  }
  return high;
}

/**
 * This function gives the limits of a trial from the measured share of the claimable targets that close.
 *
 * - The plan uses the low end of the interval, so the trial has its power at each share of the interval.
 * - The count is the smallest one with the power of the design. A larger share does not need more samples.
 * - The floor is the low end of the Wilson interval at the count of closes that takes a kind live.
 * - The days are the days of the measure, and the wave draws the samples in `RATE_WAVES` steps.
 *
 * A share with a low end of 0 gives `undefined`: no count of samples has the power.
 */
export function trialPlanOf({ days, low }: CloseShare, design: TrialDesign = TRIAL_DESIGN): TrialPlan | undefined {
  if (!(design.power > 0.5 && design.power < 1 && design.wrong > 0 && design.wrong < 0.5)) throw new RangeError("The power of a trial is above 0.5 and below 1, and its error is above 0 and below 0.5.");
  const closes = closesOf(design);
  if (closes === undefined || !(low > 0 && low <= 1)) return undefined;
  const needed = samplesOf(closes, low, design.power);
  const most = Math.max(closes, Math.min(needed, RATE_MOST));
  const limits = { wave: Math.ceil(most / RATE_WAVES), most, days, floor: Math.floor(wilson(closes, most).low * 10_000) / 10_000, poor: { share: low * RATE_POOR, wrong: design.wrong } };
  return { limits, closes, needed, decides: needed <= RATE_MOST, power: binomialTest(closes, most, low, "greater"), wrong: binomialTest(closes, most, low * RATE_POOR, "greater") };
}

/** The sample of the closes that gives the limits of each trial at this time. */
export const CLOSE_SAMPLE: CloseSample = sample;

/** This function gives the plan of a trial from a sample. A sample with no plan throws an error, so no fixed limit takes its place. */
export function trialPlanOfSample(closes: CloseSample): TrialPlan {
  const plan = trialPlanOf(shareOfSample(closes));
  if (plan === undefined) throw new Error("No person closed an issue of the sample, so the sample gives no limits of a trial.");
  return plan;
}

let limitsOfToday: TrialLimits | undefined;

/**
 * This function gives the limits of each trial at this time. They come from `CLOSE_SAMPLE`. The first call reads the
 * record. So a record that is not valid stops a trial, and it does not stop the command that writes a new record.
 */
export function trialLimits(): TrialLimits {
  limitsOfToday ??= trialPlanOfSample(CLOSE_SAMPLE).limits;
  return limitsOfToday;
}

/** The chances of a trial at one share of closes. */
export interface TrialChances {
  /** The count of closes that takes a kind live when the trial has all of its samples, or undefined when no count does. */
  readonly closes: number | undefined;
  /** The chance that a kind with the share goes live. */
  readonly live: number;
  /** The chance that a poor kind goes live. A poor kind closes at `RATE_POOR` of the share. */
  readonly wrong: number;
}

/** This function gives the chances of a trial with the limits `limits` for a kind whose samples close at `share`. */
export function trialChances(limits: Pick<TrialLimits, "most" | "floor">, share: number): TrialChances {
  let closes = 1;
  while (closes <= limits.most && wilson(closes, limits.most).low < limits.floor) closes += 1;
  if (closes > limits.most) return { closes: undefined, live: 0, wrong: 0 };
  return { closes, live: binomialTest(closes, limits.most, share, "greater"), wrong: binomialTest(closes, limits.most, share * RATE_POOR, "greater") };
}

/** The steps of the search of `limitsRead`. Each step halves the interval of the share. */
const RATE_STEPS = 40;

/**
 * This function tells if the limits of a trial agree with a measured share. They agree when they decide at one share
 * or more of the 95% interval. There, a kind goes live with a chance of `RATE_POWER` or more. A poor kind goes live
 * with a chance of `RATE_WRONG` or less. A share with no read gives `no read`.
 */
export function limitsRead(limits: Pick<TrialLimits, "most" | "floor">, window: CloseShare | undefined): "agree" | "disagree" | "no read" {
  if (window === undefined) return "no read";
  if (trialChances(limits, window.high).live < RATE_POWER) return "disagree";
  // Both chances grow with the share. So the smallest share with enough power has the least chance of a wrong kind.
  let low = window.low;
  let high = window.high;
  if (trialChances(limits, low).live >= RATE_POWER) high = low;
  for (let step = 0; step < RATE_STEPS && low < high; step += 1) {
    const middle = (low + high) / 2;
    if (trialChances(limits, middle).live >= RATE_POWER) high = middle;
    else low = middle;
  }
  return trialChances(limits, high).wrong <= RATE_WRONG ? "agree" : "disagree";
}
