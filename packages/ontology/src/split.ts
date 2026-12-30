// The split of a large target: proposals of a small size that together have each check of the target.
import { stronglyConnectedComponents } from "@mark1russell7/collections/graph";
import { arrayOf, readText, recordOf, textOf } from "@mark1russell7/optional/read";
import { listOf } from "@mark1russell7/text/english";
import { isLive } from "./grammar.ts";
import { pathOfId } from "./ids.ts";
import type { TargetRecord } from "./targets.ts";
import type { EntityRecord, Problem } from "./types.ts";
import { workText } from "./work.ts";

/** The sizes of the parts of a split. */
export const PART_SIZES: readonly string[] = ["XS", "S"];

/** The fewest parts of a split. One part with each check is the large target with another size. */
export const LEAST_PARTS = 2;

/** This function gives the live parts of each split, by the id of the large target. A part is a proposal with the attribute `splits`. */
export function splitsOf(records: Iterable<EntityRecord>): ReadonlyMap<string, readonly EntityRecord[]> {
  const splits = new Map<string, EntityRecord[]>();
  for (const record of records) {
    const target = record.kind === "proposal" && isLive(record) ? textOf(record.attrs, "splits") : undefined;
    if (target === undefined) continue;
    const parts = splits.get(target);
    if (parts === undefined) splits.set(target, [record]);
    else parts.push(record);
  }
  return splits;
}

/** This function gives the checks of an acceptance. The acceptance of a record can have another shape, and then it has no checks. */
function checksOf(record: EntityRecord): readonly string[] {
  return arrayOf(recordOf(record.attrs, "acceptance"), "checks", readText) ?? [];
}

/**
 * This function gives each check of the target `target` that no part has. The comparison ignores case, the spaces
 * between words and a stop at the end.
 */
export function uncoveredChecks(target: TargetRecord, parts: readonly EntityRecord[]): readonly string[] {
  const covered = new Set(parts.flatMap(checksOf).map(workText));
  return target.attrs.acceptance.checks.filter((check) => !covered.has(workText(check)));
}

/** This function gives the problems of the split of `target`, in one sentence for each. */
export function splitProblems(target: TargetRecord, parts: readonly EntityRecord[]): readonly string[] {
  if (target.attrs.gap === "kind") return [`The target ${target.id} comes from a target kind, so it has no split. The trial of the kind counts how many of its targets close.`];
  const problems: string[] = [];
  if (parts.length < LEAST_PARTS) problems.push(`The split of ${target.id} has one part. A split has ${String(LEAST_PARTS)} parts or more.`);
  const large = parts.filter((part) => !PART_SIZES.includes(textOf(part.attrs, "size") ?? ""));
  if (large.length > 0) problems.push(`The split of ${target.id} has parts that are not of the size ${listOf(PART_SIZES, { conjunction: "or" })}: ${listOf(large.map((part) => part.id))}.`);
  const proposers = [...new Set(parts.map((part) => (textOf(part.attrs, "proposer") ?? "").toLowerCase()))].sort();
  if (proposers.length > 1) problems.push(`The parts of the split of ${target.id} have the proposers ${listOf(proposers)}. One contributor makes the full split.`);
  for (const check of uncoveredChecks(target, parts)) problems.push(`No part of the split of ${target.id} has its check: ${check}`);
  return problems;
}

/**
 * This function gives each group of targets where each target waits for the others through its list `after`. No target
 * of such a group becomes claimable. The large target of a split waits for its parts, so a part that waits for the large
 * target is in a group too.
 */
export function waitLoops(targets: readonly TargetRecord[]): readonly (readonly string[])[] {
  const after = new Map(targets.map((target) => [target.id, target.attrs.after ?? []]));
  const next = (id: string): readonly string[] => (after.get(id) ?? []).filter((other) => after.has(other));
  return stronglyConnectedComponents(after.keys(), next).filter((group) => group.length > 1 || group.some((id) => next(id).includes(id)));
}

/**
 * This function examines the splits, and the order of the proposals. A split of a target that is not open has no
 * problem, because the import closes a target at any time. The target query then gives no target for its open parts. The
 * target gate refuses a new part whose large target is not open.
 */
export function checkSplits(records: readonly EntityRecord[], targets: readonly TargetRecord[]): readonly Problem[] {
  const problems: Problem[] = [];
  const open = new Map(targets.map((target) => [target.id, target]));
  for (const [id, parts] of splitsOf(records)) {
    const target = open.get(id);
    const first = parts.map((part) => part.id).sort()[0];
    if (target === undefined || first === undefined) continue;
    for (const message of splitProblems(target, parts)) problems.push({ path: pathOfId(first), message });
  }
  for (const loop of waitLoops(targets)) {
    // The records of the map cannot make a loop on their own, so each loop has a proposal, and its file has the error
    const proposal = loop.flatMap((id) => (open.get(id)?.edges ?? []).map((edge) => edge.to).filter((to) => to.startsWith("proposal."))).sort()[0];
    if (proposal !== undefined) problems.push({ path: pathOfId(proposal), message: `Each of the targets ${listOf([...loop].sort())} waits for the others, so none of them becomes claimable. Correct a list after.` });
  }
  return problems;
}
