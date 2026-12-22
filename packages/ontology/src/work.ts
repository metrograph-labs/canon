// The key of the work of a target. Two targets with one key ask for the same work in the same repository.
import type { Acceptance } from "./targets.ts";

/** This function gives a text in the form that the key reads: lower case, one space between words and no stop at the end. */
export function workText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "");
}

/**
 * This function gives the key of the work of a target: the JSON of its home and its acceptance. The key ignores case,
 * the spaces between words, a stop at the end of a text and the order of the checks.
 */
export function workKey(home: string, acceptance: Acceptance): string {
  return JSON.stringify([home.toLowerCase(), workText(acceptance.text), acceptance.checks.map(workText).sort()]);
}
