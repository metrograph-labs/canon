// The measured rate of closes of canon (roadmap C116): the share of the claimable targets that close in a number of days.
// Most targets are still open, so the share is the Kaplan-Meier estimate:
// an open target counts only for the days that it was open.
import { kaplanMeier, survivalAt, survivalBand, wilson } from "@mark1russell7/rigor-statistics";
import type { CloseShare } from "./close-sample.ts";
import { TRIAL_LIMITS } from "./trial-limits.ts";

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
  /** The days of the window. The default is the days of `TRIAL_LIMITS`. */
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
  const days = options.days ?? TRIAL_LIMITS.days;
  const times = spans.map((span) => ({
    time: Math.max(0, ((span.end ?? options.now) - span.start) / DAY_MS),
    event: span.end !== undefined && (options.isClose?.(span.target) ?? true),
  }));
  const longest = Math.min(days, times.reduce((most, { time }) => Math.max(most, time), 0));
  const latest = shareAt(times, longest);
  if (latest === undefined) return undefined;
  return { targets: spans.length, closed: times.filter(({ event }) => event).length, window: shareAt(times, days), latest };
}
