// The pick of one target for an agent (roadmap C71). Two agents that read the same sorted list go to the same small
// target. The pick gives each agent a random target of size XS or S that has no live claim and no open pull request.
import { random } from "@mark1russell7/rigor-generators";
import { type BoardIssue, isExpired, targetOfIssue } from "./board.ts";
import type { Size, TargetRecord } from "./targets.ts";

/** The sizes that a pick gives: less than one day of work. */
export const PICK_SIZES: readonly Size[] = ["XS", "S"];

/** The most candidates that a pick asks GitHub about. Each question is one search request. */
export const PICK_TRIES = 5;

/** The result of a pick. */
export interface TargetPick {
  /** The target, or undefined when no candidate is free. */
  readonly target: TargetRecord | undefined;
  /** The number of the open issue of the target, or undefined when the target has no open issue. */
  readonly issue: number | undefined;
  /** The candidates that an open pull request names, in the order of the pick. */
  readonly skipped: readonly string[];
  /** The number of candidates before the check of the pull requests. */
  readonly candidates: number;
}

/**
 * This function gives the targets that a pick can give: each claimable target of size XS or S that has no live claim.
 * A claim is live when its open issue has an assignee and the claim is not older than `CLAIM_HOURS`.
 */
export function pickCandidates(targets: readonly TargetRecord[], issues: readonly BoardIssue[], now: number): TargetRecord[] {
  const claimed = new Set<string>();
  for (const issue of issues) {
    if (issue.state !== "open" || issue.assignees.length === 0 || isExpired(issue, now)) continue;
    const id = targetOfIssue(issue.body);
    if (id !== undefined) claimed.add(id);
  }
  return targets.filter((target) => target.attrs.claimable && PICK_SIZES.includes(target.attrs.size) && !claimed.has(target.id));
}

/**
 * This function picks one target. It puts the candidates in a random order from `seed`, and it gives the first that no
 * open pull request names. It asks `hasOpenPull` about `tries` candidates or fewer. The same inputs give the same pick.
 */
export async function pickTarget(
  candidates: readonly TargetRecord[],
  issues: readonly BoardIssue[],
  seed: string,
  hasOpenPull: (targetId: string) => Promise<boolean>,
  tries: number = PICK_TRIES,
): Promise<TargetPick> {
  const skipped: string[] = [];
  for (const target of random(seed).shuffle(candidates).slice(0, tries)) {
    if (await hasOpenPull(target.id)) {
      skipped.push(target.id);
      continue;
    }
    const issue = issues.find((candidate) => candidate.state === "open" && targetOfIssue(candidate.body) === target.id);
    return { target, issue: issue?.number, skipped, candidates: candidates.length };
  }
  return { target: undefined, issue: undefined, skipped, candidates: candidates.length };
}
