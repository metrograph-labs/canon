// The scope of a claim: the values of one integer variable that a result settles, or that the statement of a problem
// covers (roadmap C16). A target closes only when the scope of a checked claim equals the scope of its problem. A result
// of another scope is a partial claim: the target shows it, and the target stays open.
import { isRecord } from "@mark1russell7/optional/read";
import { sorted } from "@mark1russell7/rigor-statistics";

/** The largest modulus of a scope. A scope lists its residues, so a larger modulus gives a record that is too long. */
export const SCOPE_MODULUS_LIMIT = 1_000_000;

/**
 * A scope is a set of integers. A value v of `variable` is in the set when three conditions are true. `from` ≤ v. When
 * `to` has a value, v ≤ `to`. The residue v mod `modulus` is in `residues`.
 */
export interface Scope {
  readonly variable: string;
  readonly from: bigint;
  readonly to: bigint | undefined;
  /** This value is 1 when the scope has no class condition. */
  readonly modulus: number;
  /** These values are the residues modulo `modulus`, the least first, each once. */
  readonly residues: readonly number[];
}

const INTEGER = /^-?(0|[1-9][0-9]*)$/;
const VARIABLE = /^[a-z][a-z0-9]*$/;

function readBound(value: unknown, name: string): bigint | string {
  return typeof value === "string" && INTEGER.test(value) ? BigInt(value) : `The field ${name} of the scope is not an integer as a decimal text.`;
}

function readResidues(value: unknown, name: string, modulus: number): number[] | string {
  if (!Array.isArray(value) || value.length === 0) return `The field ${name} of the scope is not a list of residues.`;
  const seen = new Set<number>();
  for (const residue of value) {
    if (!Number.isSafeInteger(residue) || (residue as number) < 0 || (residue as number) >= modulus) return `The field ${name} of the scope has ${JSON.stringify(residue)}, which is not a residue from 0 to ${String(modulus - 1)}.`;
    if (seen.has(residue as number)) return `The field ${name} of the scope has ${String(residue)} two times.`;
    seen.add(residue as number);
  }
  return sorted([...seen]);
}

/**
 * This function reads the JSON form of a scope. The form has `variable`, `from` and optionally `to`, with the bounds as
 * decimal texts. It can also have `modulus` with one of `residues` and `except`. The function gives the scope, or the
 * text of the problem.
 */
export function readScope(value: unknown): Scope | string {
  if (!isRecord(value)) return "The scope is not an object.";
  const variable = value["variable"];
  if (typeof variable !== "string" || !VARIABLE.test(variable)) return "The field variable of the scope is not a name.";
  const from = readBound(value["from"], "from");
  if (typeof from === "string") return from;
  const to = value["to"] === undefined ? undefined : readBound(value["to"], "to");
  if (typeof to === "string") return to;
  if (to !== undefined && to < from) return "The field to of the scope is less than the field from.";
  const modulusValue = value["modulus"];
  if (modulusValue === undefined) {
    if (value["residues"] !== undefined || value["except"] !== undefined) return "The scope has residues but no modulus.";
    return { variable, from, to, modulus: 1, residues: [0] };
  }
  if (!Number.isSafeInteger(modulusValue) || (modulusValue as number) < 1 || (modulusValue as number) > SCOPE_MODULUS_LIMIT) {
    return `The field modulus of the scope is not an integer from 1 to ${String(SCOPE_MODULUS_LIMIT)}.`;
  }
  const modulus = modulusValue as number;
  if ((value["residues"] === undefined) === (value["except"] === undefined)) return "The scope with a modulus has one of residues and except.";
  if (value["residues"] !== undefined) {
    const residues = readResidues(value["residues"], "residues", modulus);
    return typeof residues === "string" ? residues : { variable, from, to, modulus, residues };
  }
  const except = readResidues(value["except"], "except", modulus);
  if (typeof except === "string") return except;
  const out = new Set(except);
  const residues = Array.from({ length: modulus }, (_, r) => r).filter((r) => !out.has(r));
  return residues.length === 0 ? "The field except of the scope has each residue, so the scope is empty." : { variable, from, to, modulus, residues };
}

function residueOf(value: bigint, modulus: number): number {
  const m = BigInt(modulus);
  return Number(((value % m) + m) % m);
}

/** This function gives the least modulus d of the classes: the residues modulo the modulus repeat with the period d. */
function leastPeriod(modulus: number, residues: ReadonlySet<number>): number {
  for (let d = 1; d < modulus; d++) {
    if (modulus % d !== 0) continue;
    if ([...residues].every((r) => residues.has((r + d) % modulus))) return d;
  }
  return modulus;
}

/**
 * This function gives the canonical form of a scope, or `undefined` for an empty scope. The canonical form has the
 * least modulus of its classes. Its `from` and `to` are values of the set.
 */
export function canonicalScope(scope: Scope): Scope | undefined {
  const all = new Set(scope.residues.map((r) => ((r % scope.modulus) + scope.modulus) % scope.modulus));
  if (all.size === 0) return undefined;
  const modulus = leastPeriod(scope.modulus, all);
  const residues = sorted([...new Set([...all].map((r) => r % modulus))]);
  const set = new Set(residues);
  let step = 0;
  while (!set.has((residueOf(scope.from, modulus) + step) % modulus)) step++;
  const from = scope.from + BigInt(step);
  let to: bigint | undefined;
  if (scope.to !== undefined) {
    step = 0;
    while (!set.has((residueOf(scope.to, modulus) - step + modulus) % modulus)) step++;
    to = scope.to - BigInt(step);
    if (to < from) return undefined;
  }
  return { variable: scope.variable, from, to, modulus, residues };
}

/**
 * This function tells if two scopes have the same canonical form. Two equal unbounded sets have the same form. Two
 * equal bounded sets can have different classes, and then the function gives `false`. So a claim of a short range
 * keeps its target open, and a wrong `true` cannot close a target.
 */
export function sameScope(a: Scope, b: Scope): boolean {
  const x = canonicalScope(a);
  const y = canonicalScope(b);
  if (x === undefined || y === undefined) return false;
  return (
    x.variable === y.variable &&
    x.from === y.from &&
    x.to === y.to &&
    x.modulus === y.modulus &&
    x.residues.length === y.residues.length &&
    x.residues.every((r, i) => r === y.residues[i])
  );
}

/** This function tells if a value is in a scope. */
export function inScope(scope: Scope, value: bigint): boolean {
  return value >= scope.from && (scope.to === undefined || value <= scope.to) && scope.residues.includes(residueOf(value, scope.modulus));
}

/** The most residues that the text of a scope shows. */
const SHOWN_RESIDUES = 8;

function residueText(residues: readonly number[]): string {
  const shown = residues.slice(0, SHOWN_RESIDUES).join(", ");
  return residues.length > SHOWN_RESIDUES ? `{${shown} and ${String(residues.length - SHOWN_RESIDUES)} more}` : `{${shown}}`;
}

/** This function gives the scope in words, for example `n ≥ 3, n mod 840 not in {1, 121}`. */
export function scopeText(scope: Scope): string {
  const v = scope.variable;
  const range = scope.to === undefined ? `${v} ≥ ${String(scope.from)}` : `${String(scope.from)} ≤ ${v} ≤ ${String(scope.to)}`;
  if (scope.modulus === 1) return range;
  const has = new Set(scope.residues);
  const missing = Array.from({ length: scope.modulus }, (_, r) => r).filter((r) => !has.has(r));
  return missing.length < scope.residues.length
    ? `${range}, ${v} mod ${String(scope.modulus)} not in ${residueText(missing)}`
    : `${range}, ${v} mod ${String(scope.modulus)} in ${residueText(scope.residues)}`;
}
