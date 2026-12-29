// The texts of a share of closes and of a plan of a trial, for the commands of the closes.
import { type CloseShare, RATE_MOST, type TrialLimits, type TrialPlan } from "@mark1russell7/canon-ontology";

/** This function gives a share as a text in percent. */
export const percentText = (value: number): string => `${(value * 100).toFixed(1)}%`;

/** This function gives a share with its interval as a text. */
export const shareText = ({ days, share, low, high }: CloseShare): string => `${percentText(share)} in ${days.toFixed(1)} days, 95% interval ${percentText(low)} to ${percentText(high)}`;

/** This function gives the limits of a trial as a text. */
export const limitsText = ({ wave, most, days, floor }: TrialLimits): string => `${String(wave)} open samples, ${String(most)} samples in all, ${String(days)} days, the floor ${String(floor)}`;

/** This function gives a plan as a text. A trial that is too small for its power tells it. */
export function planText({ limits, closes, needed, decides }: TrialPlan): string {
  const lines = [`The limits that come from the share: ${limitsText(limits)}.`, `${String(closes)} closes make a kind live.`];
  if (!decides) lines.push(`The design needs ${String(needed)} samples, more than the ${String(RATE_MOST)} of the largest trial, so the trial has less power than the design.`);
  return lines.join(" ");
}
