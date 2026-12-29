// The class of the account that merges a close (roadmap C116). A trial and the measured share of closes use this one rule,
// so a close counts the same way in the two.

/**
 * The class of the account that merged the pull request of a close.
 *
 * - `owner`: the account that owns the repository.
 * - `person`: another person with write access.
 * - `bot`: an app or a machine account. Its merge tells nothing about the decision of a person.
 * - `agent`: the author of the pull request. Nobody else approved the close.
 */
export type MergerClass = "owner" | "person" | "bot" | "agent";

/** The accounts of a merge, as GitHub gives their logins. A login of an app has the suffix `[bot]`. */
export interface MergeAccounts {
  readonly author: string | undefined;
  /** The account that merged the pull request. With no value, it is not known. */
  readonly mergedBy: string | undefined;
  /** The account that owns the repository. */
  readonly owner: string;
}

/** The login of an app, or of a machine account with a usual name, for example `ci-robot` or `mergebot`. */
const BOT = /\[bot\]$|(?:^|[-_])(?:ro)?bot$|mergebot$/iu;

/** This function gives the class of the account that merged a close, or `undefined` when the account is not known. */
export function mergerClassOf({ author, mergedBy, owner }: MergeAccounts): MergerClass | undefined {
  if (mergedBy === undefined) return undefined;
  if (BOT.test(mergedBy)) return "bot";
  const merger = mergedBy.toLowerCase();
  if (merger === author?.toLowerCase()) return "agent";
  return merger === owner.toLowerCase() ? "owner" : "person";
}

/** This function tells if a merge of the class `merger` closes a target: a person who did not write the pull request merged it. */
export function mergeCloses(merger: MergerClass | undefined): boolean {
  return merger === "owner" || merger === "person";
}
