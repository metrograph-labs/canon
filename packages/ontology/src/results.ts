// The claims that need a result record, and their state: checked, partial or not checked (roadmap C15, C16).
// A claim is checked when a live record of kind `result` is about it, and the scope of the result is the scope of the
// problem. A result of a different scope makes a partial claim. The workflow `Verify` runs each result again.
import { edgesOf, isLive } from "./grammar.ts";
import { readScope, sameScope, type Scope } from "./scope.ts";
import type { EntityRecord, Ontology } from "./types.ts";

/** The problem statuses that are claims. The status `open` claims nothing. */
export const CLAIM_STATUSES: readonly string[] = ["solved", "disproved"];

/**
 * The state of a claim. `checked`: a result about the claim has the scope of the problem. `partial`: results are about
 * the claim, but none has the scope of the problem. `not checked`: no result is about the claim.
 */
export type ClaimState = "checked" | "partial" | "not checked";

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
  /** The ids of the results of `results` with the scope of the problem, in id order. */
  readonly full: readonly string[];
}

/** This function gives the scope of a record, or `undefined` when the record has no valid scope. */
export function scopeOf(record: EntityRecord | undefined): Scope | undefined {
  const value = record?.attrs["scope"];
  if (value === undefined) return undefined;
  const scope = readScope(value);
  return typeof scope === "string" ? undefined : scope;
}

/**
 * This function tells if a result has the full scope of a problem. A problem or a result with no valid scope gives
 * `false`, so such a result cannot close a problem.
 */
export function hasFullScope(result: EntityRecord | undefined, problem: EntityRecord | undefined): boolean {
  const a = scopeOf(result);
  const b = scopeOf(problem);
  return a !== undefined && b !== undefined && sameScope(a, b);
}

function liveRecords(ontology: Ontology, kind: string): readonly EntityRecord[] {
  return ontology.records.map(({ record }) => record).filter((record) => record.kind === kind && isLive(record));
}

/**
 * This function gives each claim that needs a result record, with its state. A status claim needs a result about its
 * problem. A `solves` claim needs a result about its function and about its problem. The problem id orders the list.
 * A function can solve a part of a problem, so a partial `solves` claim is true. A partial status claim is not.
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
  const byId = new Map(ontology.records.map(({ record }) => [record.id, record]));
  const resultsAbout = (...ids: readonly string[]): readonly string[] =>
    [...about].filter(([, targets]) => ids.every((id) => targets.has(id))).map(([id]) => id).sort();
  const fullOf = (problem: string, found: readonly string[]): readonly string[] =>
    found.filter((id) => hasFullScope(byId.get(id), byId.get(problem)));
  const stateOf = (found: readonly string[], full: readonly string[]): ClaimState =>
    full.length > 0 ? "checked" : found.length > 0 ? "partial" : "not checked";
  const claims: ResultClaim[] = [];
  for (const problem of liveRecords(ontology, "problem")) {
    const status = problem.attrs["status"];
    if (typeof status !== "string" || !CLAIM_STATUSES.includes(status)) continue;
    const found = resultsAbout(problem.id);
    const full = fullOf(problem.id, found);
    claims.push({ kind: "status", problem: problem.id, status, state: stateOf(found, full), results: found, full });
  }
  const functions = new Set(liveRecords(ontology, "function").map((record) => record.id));
  for (const edge of edges) {
    if (edge.type !== "solves" || !functions.has(edge.from)) continue;
    const found = resultsAbout(edge.from, edge.to);
    const full = fullOf(edge.to, found);
    claims.push({ kind: "solves", problem: edge.to, function: edge.from, state: stateOf(found, full), results: found, full });
  }
  return claims.sort((a, b) => a.problem.localeCompare(b.problem) || a.kind.localeCompare(b.kind) || (a.function ?? "").localeCompare(b.function ?? ""));
}

/**
 * This function tells if a claim fails the rule of the results. A claim with no result fails. A status claim fails
 * also when none of its results has the scope of the problem: a partial result cannot close a problem.
 */
export function claimFails(claim: ResultClaim): boolean {
  return claim.state === "not checked" || (claim.kind === "status" && claim.state === "partial");
}
