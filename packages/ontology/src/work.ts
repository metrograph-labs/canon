// The key of the work of a target. Two targets with one key ask for the same work in the same repository.
import type { Acceptance } from "./targets.ts";

/** This function gives a text in the form that the key reads: lower case, one space between words and no stop at the end. */
export function workText(text: string): string {
  const line = text.toLowerCase().replace(/\s+/g, " ").trim();
  // A loop and not the pattern /[.!?]+$/: the pattern reads a long line of stops one time from each of its stops
  let end = line.length;
  while (end > 0 && ".!?".includes(line.charAt(end - 1))) end -= 1;
  return line.slice(0, end);
}

/**
 * This function gives the key of the work of a target: the JSON of its home and its acceptance. The key ignores case,
 * the spaces between words, a stop at the end of a text and the order of the checks.
 */
export function workKey(home: string, acceptance: Acceptance): string {
  return JSON.stringify([home.toLowerCase(), workText(acceptance.text), acceptance.checks.map(workText).sort()]);
}
