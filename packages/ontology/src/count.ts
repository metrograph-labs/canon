// The count of the targets: all targets and the claimable targets, in total, by gap and by size.
import { type Gap, SIZES, type Size, type TargetRecord } from "./targets.ts";
import type { TrialState } from "./trials.ts";
import type { EntityRecord } from "./types.ts";

/** The goals of the supply of targets: the counts of claimable targets, in order. */
export const SUPPLY_GOALS: readonly number[] = [100_000, 1_000_000];

/** One count: all targets of a group, and the claimable targets of the group. */
export interface TargetCount {
  readonly total: number;
  readonly claimable: number;
}

/** The count of the targets of one target kind, with the state of its trial. */
export interface KindCount extends TargetCount {
  readonly kind: string;
  readonly state: TrialState;
}

/** The count of the targets. A gap or a size with no target is not in the counts. */
export interface TargetCounts extends TargetCount {
  /** The count of each gap, with the gaps in alphabetical order. */
  readonly byGap: Readonly<Partial<Record<Gap, TargetCount>>>;
  /** The count of each size, from `XS` to `XL`. */
  readonly bySize: Readonly<Partial<Record<Size, TargetCount>>>;
  /** The count of each target kind, in the order of the ids. A kind with no target has a row too. */
  readonly byKind: readonly KindCount[];
}

/** This function adds one target to the count of its group. */
function add<K extends string>(counts: Map<K, { total: number; claimable: number }>, key: K, claimable: boolean): void {
  const count = counts.get(key) ?? { total: 0, claimable: 0 };
  count.total += 1;
  if (claimable) count.claimable += 1;
  counts.set(key, count);
}

/**
 * This function counts the targets. The order of the keys is fixed, so the JSON of two equal counts is equal. The map
 * `kinds` gives the state of each target kind, by its id.
 */
export function countTargets(targets: readonly TargetRecord[], kinds: ReadonlyMap<string, TrialState> = new Map()): TargetCounts {
  const byGap = new Map<Gap, { total: number; claimable: number }>();
  const bySize = new Map<Size, { total: number; claimable: number }>();
  let claimable = 0;
  for (const { attrs } of targets) {
    add(byGap, attrs.gap, attrs.claimable);
    add(bySize, attrs.size, attrs.claimable);
    if (attrs.claimable) claimable += 1;
  }
  const gaps = [...byGap.keys()].sort();
  const byKind = new Map<string, { total: number; claimable: number }>([...kinds.keys()].map((kind) => [kind, { total: 0, claimable: 0 }]));
  for (const { attrs } of targets) if (attrs.target_kind !== undefined && kinds.has(attrs.target_kind)) add(byKind, attrs.target_kind, attrs.claimable);
  return {
    total: targets.length,
    claimable,
    byGap: Object.fromEntries(gaps.map((gap) => [gap, byGap.get(gap)])),
    bySize: Object.fromEntries(SIZES.filter((size) => bySize.has(size)).map((size) => [size, bySize.get(size)])),
    byKind: [...byKind.keys()].sort().map((kind) => ({ kind, state: kinds.get(kind) ?? "trial", ...(byKind.get(kind) ?? { total: 0, claimable: 0 }) })),
  };
}

/** This function gives the first goal that the count of claimable targets has not reached, or `undefined` after the last goal. */
export function nextGoal(claimable: number): number | undefined {
  return SUPPLY_GOALS.find((goal) => claimable < goal);
}

/** The facts of a count record that are not counts. */
export interface CountFacts {
  /** The day of the count, as a UTC date `YYYY-MM-DD`. */
  readonly date: string;
  /** The commit of main that the count read. */
  readonly baseCommit?: string | undefined;
}

/** This function gives the rows of a group of counts: one object for each key, with the key, the total and the claimable count. */
function rowsOf(groups: Readonly<Partial<Record<string, TargetCount>>>, key: "gap" | "size"): readonly Readonly<Record<string, string | number>>[] {
  return Object.entries(groups).flatMap(([name, group]) => (group === undefined ? [] : [{ [key]: name, total: group.total, claimable: group.claimable }]));
}

/**
 * This function gives the record of a count. Its id is `count.<date>`, so a second count on one day replaces the first.
 * The groups are rows in the order of `countTargets`, because the engine keeps no object with free keys.
 */
export function countRecord(counts: TargetCounts, facts: CountFacts): EntityRecord {
  return {
    id: `count.${facts.date}`,
    kind: "count",
    attrs: {
      date: facts.date,
      ...(facts.baseCommit === undefined ? {} : { base_commit: facts.baseCommit }),
      total: counts.total,
      claimable: counts.claimable,
      by_gap: rowsOf(counts.byGap, "gap"),
      by_size: rowsOf(counts.bySize, "size"),
      ...(counts.byKind.length === 0 ? {} : { by_kind: counts.byKind.map(({ kind, state, total, claimable }) => ({ kind, state, total, claimable })) }),
    },
  };
}

/** This function gives the groups of the rows `rows` by their key `key`, or `undefined` when a row is not a valid row. */
function groupsOf(rows: unknown, key: "gap" | "size"): Map<string, TargetCount> | undefined {
  if (!Array.isArray(rows)) return undefined;
  const groups = new Map<string, TargetCount>();
  for (const row of rows as readonly unknown[]) {
    if (typeof row !== "object" || row === null) return undefined;
    const { [key]: name, total, claimable } = row as Readonly<Record<string, unknown>>;
    if (typeof name !== "string" || typeof total !== "number" || typeof claimable !== "number" || groups.has(name)) return undefined;
    groups.set(name, { total, claimable });
  }
  return groups;
}

/** This function gives the rows of the count of each kind, or `undefined` when a row is not valid. A count with no rows gives an empty list. */
function kindRowsOf(rows: unknown): readonly KindCount[] | undefined {
  if (rows === undefined) return [];
  if (!Array.isArray(rows)) return undefined;
  const counts: KindCount[] = [];
  for (const row of rows as readonly unknown[]) {
    if (typeof row !== "object" || row === null) return undefined;
    const { kind, state, total, claimable } = row as Readonly<Record<string, unknown>>;
    if (typeof kind !== "string" || typeof total !== "number" || typeof claimable !== "number") return undefined;
    if (state !== "trial" && state !== "live" && state !== "refused") return undefined;
    counts.push({ kind, state, total, claimable });
  }
  return counts.sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0));
}

/** This function gives the count fields of a record in the order of `countTargets`, or `undefined` when a field is not valid. */
function countsOf(record: EntityRecord): TargetCounts | undefined {
  const { total, claimable } = record.attrs;
  const gaps = groupsOf(record.attrs["by_gap"], "gap");
  const sizes = groupsOf(record.attrs["by_size"], "size");
  const kinds = kindRowsOf(record.attrs["by_kind"]);
  if (typeof total !== "number" || typeof claimable !== "number" || gaps === undefined || sizes === undefined || kinds === undefined) return undefined;
  return {
    total,
    claimable,
    byGap: Object.fromEntries([...gaps.keys()].sort().map((gap) => [gap, gaps.get(gap)])),
    bySize: Object.fromEntries(SIZES.filter((size) => sizes.has(size)).map((size) => [size, sizes.get(size)])),
    byKind: kinds,
  };
}

/** This function tells if a count record has the same counts. The date and the commit do not count. */
export function sameCounts(record: EntityRecord, counts: TargetCounts): boolean {
  const old = countsOf(record);
  return old !== undefined && JSON.stringify(old) === JSON.stringify(counts);
}

/** This function gives the count record with the latest date, or `undefined` when there is no count record. */
export function latestCount(records: readonly EntityRecord[]): EntityRecord | undefined {
  let latest: EntityRecord | undefined;
  for (const record of records) {
    if (record.kind !== "count" || typeof record.attrs["date"] !== "string") continue;
    if (latest === undefined || record.attrs["date"] > String(latest.attrs["date"])) latest = record;
  }
  return latest;
}
