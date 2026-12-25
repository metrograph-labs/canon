// The program of a target kind: a Vex expression that the target query evaluates at each record of one kind of record.
// This module holds the part that knows Vex. The rule of the gap `kind` in `targets.ts` makes the targets from the values.
import { type AnyDomain, evaluate, type Expr, isVexList, nestingError, parse, sizeError, space, type Space, stepError, type VexStep } from "@mark1russell7/vex";
import { BoolDomain, NumDomain, TextDomain } from "@mark1russell7/vex-domains";
import { kindOfId } from "./ids.ts";
import type { Edge, EntityRecord } from "./types.ts";

/** The domains of a program of a target kind: numbers, booleans and texts. */
export const KIND_DOMAINS: readonly AnyDomain[] = [NumDomain, BoolDomain, TextDomain];

/** The highest step of Vex that a program of a target kind can use. Step A is a total formula language, so each evaluation ends. */
export const KIND_STEP: VexStep = "A";

/** The longest text of a program, in characters. */
export const KIND_PROGRAM_LIMIT = 20_000;

/**
 * The kinds of record that cannot be the subject of a target kind, and that a program cannot read. The target query
 * makes the targets, and the kinds are its input. The import writes the trials and the counts from the targets, so a
 * program that reads them changes its own targets. A fact set is the subject of a kind by its id, and a program reads
 * its rows, not its record.
 */
export const NO_SUBJECT_KINDS: readonly string[] = ["target", "target-kind", "trial", "count", "closed", "fact-set"];

/** The pattern of the id of a target kind: `target-kind.<proposer in lower case>.<name>`. */
export const KIND_ID_PATTERN: RegExp = /^target-kind\.([a-z0-9][a-z0-9-]*)\.([a-z0-9][a-z0-9-]*)$/u;

/** The program of a target kind, or the reason that it is not a valid program. */
export type KindProgram = { readonly ok: true; readonly expr: Expr } | { readonly ok: false; readonly reason: string };

/**
 * This function reads the program of a target kind: the JSON text of a Vex expression. It refuses a text that is too
 * long and an expression that is not valid. It also refuses an expression that is nested too deep or above step A.
 */
export function kindProgram(text: string): KindProgram {
  if (text.length > KIND_PROGRAM_LIMIT) return { ok: false, reason: `The program has ${String(text.length)} characters. The limit is ${String(KIND_PROGRAM_LIMIT)}.` };
  const parsed = parse(text, KIND_DOMAINS);
  if (!parsed.ok) return { ok: false, reason: `The program is not a Vex expression: ${parsed.error.message}.` };
  const reason = nestingError(parsed.value) ?? stepError(parsed.value, { maxStep: KIND_STEP }) ?? sizeError(parsed.value, { domains: KIND_DOMAINS });
  return reason === undefined ? { ok: true, expr: parsed.value } : { ok: false, reason: `The program is not valid: ${reason}.` };
}

/** One record of the space of a program. A program reads its fields with a reference, for example `attrs.name`. */
export interface KindRow {
  readonly id: string;
  readonly kind: string;
  readonly attrs: Readonly<Record<string, unknown>>;
  /** The ids at the ends of the live relations that start at the record, for each type of relation of the grammar. */
  readonly out: Readonly<Record<string, readonly string[]>>;
  /** The ids at the starts of the live relations that end at the record, for each type of relation of the grammar. */
  readonly in: Readonly<Record<string, readonly string[]>>;
  /** The repository of the record as owner/name, or an empty text when the record is in no repository. */
  readonly repository: string;
}

/** The ids at the other ends of the relations of one record, by the type of the relation. */
type Ends = Readonly<Record<string, readonly string[]>>;

/**
 * This function gives the ends of the relations of a record, with a list for each type of `none`. The records with no
 * relation share the object `none`, and each list with no end is the list of `none`. Most records of a large ontology
 * have few relations. Thus new empty lists for each record are the largest part of the memory of the query.
 */
function endsOf(none: Ends, found: Ends | undefined): Ends {
  return found === undefined ? none : { ...none, ...found };
}

/**
 * This function gives the space of the programs: one row for each record, with the id of the record as its key. Each
 * row has a list for each type of relation. Thus a program reads an empty list, not an error, for a type with no relation.
 */
export function kindSpace(records: readonly EntityRecord[], edges: readonly Edge[], types: readonly string[], repositoryOf: (id: string) => string): Space {
  const empty: readonly string[] = Object.freeze([]);
  const none: Ends = Object.freeze(Object.fromEntries(types.map((type) => [type, empty])));
  const known = new Set(records.map((record) => record.id));
  const out = new Map<string, Record<string, string[]>>();
  const into = new Map<string, Record<string, string[]>>();
  const add = (ends: Map<string, Record<string, string[]>>, id: string, type: string, end: string): void => {
    if (!known.has(id)) return;
    const lists = ends.get(id);
    if (lists === undefined) ends.set(id, { [type]: [end] });
    else (lists[type] ??= []).push(end);
  };
  for (const edge of edges) {
    if (!Object.hasOwn(none, edge.type)) continue;
    add(out, edge.from, edge.type, edge.to);
    add(into, edge.to, edge.type, edge.from);
  }
  const rows: Record<string, KindRow> = {};
  for (const { id, kind, attrs } of records) {
    rows[id] = { id, kind, attrs, out: endsOf(none, out.get(id)), in: endsOf(none, into.get(id)), repository: repositoryOf(id) };
  }
  return space.record(rows);
}

/** The value of a program at one record, or the reason that the program fails there. */
export type KindValue = { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly reason: string };

/** This function evaluates a program at the record `subject` of the space `rows`. It does not throw. */
export function evaluateKind(expr: Expr, rows: Space, subject: string): KindValue {
  const result = evaluate(expr, { space: rows, origin: subject, domains: KIND_DOMAINS, maxStep: KIND_STEP });
  return result.ok ? { ok: true, value: result.value } : { ok: false, reason: `${result.error.code} ${result.error.message}` };
}

/**
 * This function gives the texts of a list that a program gives: an array of texts, or a list of Vex whose items are
 * texts. It gives `undefined` for another value, or for a list with an item that is not a text.
 */
export function textsOf(value: unknown): readonly string[] | undefined {
  const items: readonly unknown[] | undefined = Array.isArray(value)
    ? (value as readonly unknown[])
    : isVexList(value)
      ? value.items.map((item) => (item.result.ok ? item.result.value : undefined))
      : undefined;
  return items?.every((item): item is string => typeof item === "string") === true ? (items as readonly string[]) : undefined;
}

/** This function gives the start of the id of each target of the kind `kind`: `target.kind.<proposer>.<name>.`. */
export function kindTargetPrefix(kind: string): string {
  return `target.kind.${kind.slice("target-kind.".length)}.`;
}

/** This function gives the id of the target that the kind `kind` makes at the record `subject`: `target.kind.<proposer>.<name>.<subject without its kind>`. */
export function kindTargetId(kind: string, subject: string): string {
  return `${kindTargetPrefix(kind)}${subject.slice(kindOfId(subject).length + 1)}`;
}
