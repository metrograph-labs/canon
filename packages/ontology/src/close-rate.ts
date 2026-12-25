// The measured rate of closes (roadmap C116): the share of the claimable targets that close in a number of days, and the
// limits of a trial that agree with that share. Most targets are still open, so the share is the Kaplan-Meier estimate:
// an open target counts only for the days that it was open.
import { binomialTest, kaplanMeier, survivalAt, survivalBand, wilson } from "@mark1russell7/rigor-statistics";
import { TRIAL_DAYS, type TrialLimits } from "./trials.ts";

/** The milliseconds of one day. */
const DAY_MS = 86_400_000;

/** The claimable targets at one time: one version of `ontology/target/` on main. */
export interface TargetSnapshot {
  /** The time of the version, in milliseconds since 1970. */
  readonly at: number;
  /** The ids of the claimable targets. */
  readonly claimable: Iterable<string>;
}

/** The time that a target was claimable. */
export interface TargetSpan {
  readonly target: string;
  /** The time of the first version with the target. */
  readonly start: number;
  /** The time of the first version that does not have the target. A target that is still claimable has no end. */
  readonly end?: number;
}

/**
 * This function gives the span of each target from the versions `snapshots`, from the oldest to the newest. A target
 * that comes back did not close, so its span goes on.
 */
export function targetSpansOf(snapshots: readonly TargetSnapshot[]): readonly TargetSpan[] {
  const spans = new Map<string, TargetSpan>();
  for (const { at, claimable } of [...snapshots].sort((a, b) => a.at - b.at)) {
    const now = new Set(claimable);
    for (const target of now) spans.set(target, { target, start: spans.get(target)?.start ?? at });
    for (const span of spans.values()) if (span.end === undefined && !now.has(span.target)) spans.set(span.target, { ...span, end: at });
  }
  return [...spans.values()];
}

/** A share of closed targets with its 95% interval. */
export interface CloseShare {
  /** The days after the start of a target. */
  readonly days: number;
  readonly share: number;
  readonly low: number;
  readonly high: number;
}

/** The measured rate of closes. */
export interface CloseRate {
  /** The count of the targets of the measure. */
  readonly targets: number;
  /** The count of the targets that closed. */
  readonly closed: number;
  /** The share that closes in the days of the measure, or undefined when no target was open for so many days. */
  readonly window: CloseShare | undefined;
  /** The share at the longest time that the measure has, at most the days of the measure. */
  readonly latest: CloseShare;
}

/** The options of `closeRateOf`. */
export interface CloseRateOptions {
  /** The end of the measure, in milliseconds since 1970. */
  readonly now: number;
  /** The days of the window. The default is `TRIAL_DAYS`. */
  readonly days?: number;
  /**
   * This function tells if the end of a target is a close, for example when a merged pull request names the target. For
   * each other end, the target counts only for its days. By default, each end is a close.
   */
  readonly isClose?: (target: string) => boolean;
}

/** This function gives the share of closed targets after `days` days from the spans, and undefined for no read. */
function shareAt(times: readonly { readonly time: number; readonly event: boolean }[], days: number): CloseShare | undefined {
  const curve = kaplanMeier(times.map(({ time, event }) => ({ time, censored: !event })));
  const open = survivalAt(curve, days);
  if (open === undefined) return undefined;
  const band = survivalBand(curve, days);
  // Before the first close, the band has no width. The Wilson interval of 0 closes gives the high end.
  if (open === 1 || band === undefined) return { days, share: 1 - open, low: 0, high: wilson(0, times.filter(({ time }) => time >= days).length).high };
  return { days, share: 1 - open, low: 1 - band.high, high: 1 - band.low };
}

/** This function gives the measured rate of closes from the spans of the targets, or undefined when there is no span. */
export function closeRateOf(spans: readonly TargetSpan[], options: CloseRateOptions): CloseRate | undefined {
  if (spans.length === 0) return undefined;
  const days = options.days ?? TRIAL_DAYS;
  const times = spans.map((span) => ({
    time: Math.max(0, ((span.end ?? options.now) - span.start) / DAY_MS),
    event: span.end !== undefined && (options.isClose?.(span.target) ?? true),
  }));
  const longest = Math.min(days, times.reduce((most, { time }) => Math.max(most, time), 0));
  const latest = shareAt(times, longest);
  if (latest === undefined) return undefined;
  return { targets: spans.length, closed: times.filter(({ event }) => event).length, window: shareAt(times, days), latest };
}

/** The most samples of a trial that `trialLimitsOf` gives. */
export const RATE_MOST = 100;

/** The chance that a kind with the measured share goes live. */
export const RATE_POWER = 0.8;

/** The most chance that a poor kind goes live. A poor kind closes at `RATE_POOR` of the measured share. */
export const RATE_WRONG = 0.1;

/** The part of the measured share at which a kind is poor. */
export const RATE_POOR = 0.25;

/** The waves that draw each sample of a trial. */
const RATE_WAVES = 4;

/**
 * This function gives the limits of a trial from the share `share` of the claimable targets that close in `days` days.
 * It gives the smallest trial that decides between two kinds. A kind that closes at the measured share goes live with a
 * chance of `RATE_POWER` or more. A poor kind goes live with a chance of `RATE_WRONG` or less. The floor is the low end
 * of the Wilson interval at the smallest count of closes that passes. The result is undefined when a trial of
 * `RATE_MOST` samples cannot decide.
 */
export function trialLimitsOf(share: number, days: number = TRIAL_DAYS): TrialLimits | undefined {
  if (!(share > 0 && share <= 1)) return undefined;
  for (let most = 1; most <= RATE_MOST; most += 1) {
    let closes = 1;
    while (closes <= most && binomialTest(closes, most, share * RATE_POOR, "greater") > RATE_WRONG) closes += 1;
    if (closes > most || binomialTest(closes, most, share, "greater") < RATE_POWER) continue;
    return { wave: Math.ceil(most / RATE_WAVES), most, days, floor: Math.floor(wilson(closes, most).low * 1000) / 1000 };
  }
  return undefined;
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
