// The count of the targets: all targets and the claimable targets, in total, by gap and by size.
import { type Gap, SIZES, type Size, type TargetRecord } from "./targets.ts";

/** The goals of the supply of targets: the counts of claimable targets, in order. */
export const SUPPLY_GOALS: readonly number[] = [100_000, 1_000_000];

/** One count: all targets of a group, and the claimable targets of the group. */
export interface TargetCount {
  readonly total: number;
  readonly claimable: number;
}

/** The count of the targets. A gap or a size with no target is not in the counts. */
export interface TargetCounts extends TargetCount {
  /** The count of each gap, with the gaps in alphabetical order. */
  readonly byGap: Readonly<Partial<Record<Gap, TargetCount>>>;
  /** The count of each size, from `XS` to `XL`. */
  readonly bySize: Readonly<Partial<Record<Size, TargetCount>>>;
}

/** This function adds one target to the count of its group. */
function add<K extends string>(counts: Map<K, { total: number; claimable: number }>, key: K, claimable: boolean): void {
  const count = counts.get(key) ?? { total: 0, claimable: 0 };
  count.total += 1;
  if (claimable) count.claimable += 1;
  counts.set(key, count);
}

/** This function counts the targets. The order of the keys is fixed, so the JSON of two equal counts is equal. */
export function countTargets(targets: readonly TargetRecord[]): TargetCounts {
  const byGap = new Map<Gap, { total: number; claimable: number }>();
  const bySize = new Map<Size, { total: number; claimable: number }>();
  let claimable = 0;
  for (const { attrs } of targets) {
    add(byGap, attrs.gap, attrs.claimable);
    add(bySize, attrs.size, attrs.claimable);
    if (attrs.claimable) claimable += 1;
  }
  const gaps = [...byGap.keys()].sort();
  return {
    total: targets.length,
    claimable,
    byGap: Object.fromEntries(gaps.map((gap) => [gap, byGap.get(gap)])),
    bySize: Object.fromEntries(SIZES.filter((size) => bySize.has(size)).map((size) => [size, bySize.get(size)])),
  };
}

/** This function gives the first goal that the count of claimable targets has not reached, or `undefined` after the last goal. */
export function nextGoal(claimable: number): number | undefined {
  return SUPPLY_GOALS.find((goal) => claimable < goal);
}
