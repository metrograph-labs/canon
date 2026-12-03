// The claims that need a result record, and their state: checked or not checked (roadmap C15).
// A claim is checked when a live record of kind `result` is about it. The workflow `Verify` runs each such record again.
import { edgesOf, isLive } from "./grammar.ts";
import type { EntityRecord, Ontology } from "./types.ts";

/** The problem statuses that are claims. The status `open` claims nothing. */
export const CLAIM_STATUSES: readonly string[] = ["solved", "disproved"];

/** The state of a claim. */
export type ClaimState = "checked" | "not checked";

/** A claim that needs a result record. */
export interface ResultClaim {
  /**
   * `status`: a problem has the status `solved` or `disproved`. `solves`: a function has the relation `solves` to a
   * problem.
   */
  readonly kind: "status" | "solves";
  /** The id of the problem of the claim. */
  readonly problem: string;
  /** The id of the function of a `solves` claim. */
  readonly function?: string | undefined;
  /** The status of the problem, for a `status` claim. */
  readonly status?: string | undefined;
  readonly state: ClaimState;
  /** The ids of the live result records about the claim, in id order. */
  readonly results: readonly string[];
}

function liveRecords(ontology: Ontology, kind: string): readonly EntityRecord[] {
  return ontology.records.map(({ record }) => record).filter((record) => record.kind === kind && isLive(record));
}

/**
 * This function gives each claim that needs a result record, with its state. A status claim needs a result about its
 * problem. A `solves` claim needs a result about its function and about its problem. The problem id orders the list.
 */
export function resultClaimsOf(ontology: Ontology): readonly ResultClaim[] {
  const edges = edgesOf(ontology).filter(isLive);
  const results = new Set(liveRecords(ontology, "result").map((record) => record.id));
  const about = new Map<string, Set<string>>();
  for (const edge of edges) {
    if (edge.type !== "about" || !results.has(edge.from)) continue;
    const set = about.get(edge.from) ?? new Set<string>();
    set.add(edge.to);
    about.set(edge.from, set);
  }
  const resultsAbout = (...ids: readonly string[]): readonly string[] =>
    [...about].filter(([, targets]) => ids.every((id) => targets.has(id))).map(([id]) => id).sort();
  const stateOf = (found: readonly string[]): ClaimState => (found.length > 0 ? "checked" : "not checked");
  const claims: ResultClaim[] = [];
  for (const problem of liveRecords(ontology, "problem")) {
    const status = problem.attrs["status"];
    if (typeof status !== "string" || !CLAIM_STATUSES.includes(status)) continue;
    const found = resultsAbout(problem.id);
    claims.push({ kind: "status", problem: problem.id, status, state: stateOf(found), results: found });
  }
  const functions = new Set(liveRecords(ontology, "function").map((record) => record.id));
  for (const edge of edges) {
    if (edge.type !== "solves" || !functions.has(edge.from)) continue;
    const found = resultsAbout(edge.from, edge.to);
    claims.push({ kind: "solves", problem: edge.to, function: edge.from, state: stateOf(found), results: found });
  }
  return claims.sort((a, b) => a.problem.localeCompare(b.problem) || a.kind.localeCompare(b.kind) || (a.function ?? "").localeCompare(b.function ?? ""));
}
