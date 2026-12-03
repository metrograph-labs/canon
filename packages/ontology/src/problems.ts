// The read of one problem by the name that an outside catalog gives it (roadmap C12). A proof board, for example
// lefttosolve, gives its agents the full Lean name of a statement, such as `Erdos242.erdos_242`. The read gives the
// problem record of canon and each live result about it.
import { edgesOf, isLive } from "./grammar.ts";
import { hasFullScope, scopeOf } from "./results.ts";
import { scopeText } from "./scope.ts";
import type { EntityRecord, Ontology } from "./types.ts";

/**
 * This function gives the key of a Lean name: the name with no `«` and `»` quotes. The board name
 * `Kourovka.20.51.kourovka_20_51` and the Lean name `Kourovka.«20.51».kourovka_20_51` have one key.
 */
export function leanKey(name: string): string {
  return name.trim().replace(/[«»]/g, "");
}

/** This function gives the Lean key of the formal statement of a record, or `undefined` when the record has none. */
export function formalKeyOf(record: EntityRecord): string | undefined {
  const formal = record.attrs["formal"];
  return typeof formal === "string" && formal.trim() !== "" ? leanKey(formal) : undefined;
}

/** A live result about a problem. */
export interface ProblemResult {
  readonly id: string;
  /** The path of the file of the result. */
  readonly path: string;
  /** The text of the scope of the result, or an empty text when the result has no valid scope. */
  readonly scope: string;
  /** This value is true when the result has the scope of the problem, so the result settles all of the statement. */
  readonly full: boolean;
  /** The ids of the other records that the result is about, for example the function of the computation, in id order. */
  readonly about: readonly string[];
}

/** One problem and its live results. */
export interface ProblemRead {
  readonly problem: EntityRecord;
  /** The path of the file of the problem. */
  readonly path: string;
  /** The live results about the problem, in id order. */
  readonly results: readonly ProblemResult[];
}

/**
 * This function gives the id of the live problem with the id `name`, or of the live problem whose formal statement has
 * the Lean key of `name`. It gives `undefined` when no live problem has the name. A page can use it with no Node.js.
 */
export function problemIdOf(records: Iterable<EntityRecord>, name: string): string | undefined {
  const id = name.trim();
  const key = leanKey(name);
  for (const record of records) {
    if (record.kind === "problem" && isLive(record) && (record.id === id || formalKeyOf(record) === key)) return record.id;
  }
  return undefined;
}

/** This function finds the live problem with the name `name`, as `problemIdOf` does, and its live results. */
export function findProblem(ontology: Ontology, name: string): ProblemRead | undefined {
  const id = problemIdOf(
    ontology.records.map(({ record }) => record),
    name,
  );
  const found = id === undefined ? undefined : ontology.records.find(({ record }) => record.id === id);
  if (found === undefined) return undefined;
  const { record: problem, path } = found;
  const entries = new Map(ontology.records.map((entry) => [entry.record.id, entry]));
  const about = new Map<string, Set<string>>();
  for (const edge of edgesOf(ontology)) {
    if (edge.type !== "about" || !isLive(edge)) continue;
    const set = about.get(edge.from) ?? new Set<string>();
    set.add(edge.to);
    about.set(edge.from, set);
  }
  const results: ProblemResult[] = [];
  for (const [from, targets] of about) {
    const entry = entries.get(from);
    if (entry?.record.kind !== "result" || !isLive(entry.record) || !targets.has(problem.id)) continue;
    const scope = scopeOf(entry.record);
    results.push({
      id: from,
      path: entry.path,
      scope: scope === undefined ? "" : scopeText(scope),
      full: hasFullScope(entry.record, problem),
      about: [...targets].filter((to) => to !== problem.id).sort(),
    });
  }
  return { problem, path, results: results.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) };
}
