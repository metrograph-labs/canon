// The lanes of canon: the spaces side by side, each with its guards and its merge rule (roadmap C50). A lane tells if a
// change merges, and which guards the change does not have.
import { type Guard, GUARDS, type MergeRule, missingGuards, type Space, spacesOf } from "./spaces.ts";
import type { Ontology } from "./types.ts";

/** The guards that a merge rule gives. The facts of the pull request show them, and no check does. */
const MERGE_GUARDS: readonly Guard[] = ["pull-request", "review"];

/** The guards that a check shows. A caller can name them as passed. */
export const CHECK_GUARDS: readonly Guard[] = GUARDS.filter((guard) => !MERGE_GUARDS.includes(guard));

/** The facts of one change. */
export interface LaneChange {
  /** The guards whose checks passed on the change. The function does not read `pull-request` and `review` from this list. */
  readonly passed: readonly Guard[];
  /** True when the change is a pull request. */
  readonly pullRequest: boolean;
  /** The count of the persons who approved the pull request. The author and the bots do not count. */
  readonly approvals: number;
}

/** The verdict of one lane for one change. */
export interface LaneVerdict {
  /** The id of the space of the lane. */
  readonly space: string;
  readonly merge: MergeRule;
  /** True when the change has each guard of the space. */
  readonly merges: boolean;
  /** The guards of the space that the change does not have. */
  readonly missing: readonly Guard[];
}

/** This function gives the guards that a change has. An approval counts only on a pull request. */
export function guardsOfChange(change: LaneChange): readonly Guard[] {
  const had = new Set<Guard>(change.passed.filter((guard) => !MERGE_GUARDS.includes(guard)));
  if (change.pullRequest) had.add("pull-request");
  if (change.pullRequest && change.approvals > 0) had.add("review");
  return GUARDS.filter((guard) => had.has(guard));
}

/**
 * This function gives the verdict of the lane of a space for a change. A change that merges in a space also merges in each
 * space that is less strict.
 */
export function laneVerdict(space: Pick<Space, "id" | "merge" | "guards">, change: LaneChange): LaneVerdict {
  const missing = missingGuards(space.guards, guardsOfChange(change));
  return { space: space.id, merge: space.merge, merges: missing.length === 0, missing };
}

/**
 * This function gives the verdict of each lane of the ontology for a change. A stricter lane comes before each lane that
 * is less strict, so the first lane that merges the change is the strictest one for it.
 */
export function laneVerdicts(ontology: Pick<Ontology, "records">, change: LaneChange): readonly LaneVerdict[] {
  // A stricter space has more guards, so the count of the guards agrees with the partial order.
  const spaces = [...spacesOf(ontology).values()].sort((a, b) => b.guards.length - a.guards.length || (a.id < b.id ? -1 : 1));
  return spaces.map((space) => laneVerdict(space, change));
}
