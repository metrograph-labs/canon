// The fact sets: facts from outside the ontology that a target kind reads as records. A fact set is one record file
// with its rows, its source and the hash of its rows. A target kind names a fact set as its subject, and the target
// query evaluates the program at each row. The query reads no network: a program writes the rows, and a review reads them.
import { isPlainObject, textOf } from "@mark1russell7/optional/read";
import { canonicalHash } from "@mark1russell7/rigor-generators";
import { compareCodeUnits } from "@mark1russell7/text/order";
import { isLive } from "./grammar.ts";
import type { EntityRecord } from "./types.ts";

/** The kind of the record of a fact set. */
export const FACT_SET_KIND = "fact-set";

/** The kind of a row that a program reads. No file and no kind of the grammar has it. */
export const FACT_KIND = "fact";

/** The most rows of a fact set. A set with more rows is not one file that a review can read. */
export const FACT_ROW_LIMIT = 10_000;

/** The pattern of the id of a fact set: `fact-set.<name>`. */
export const FACT_SET_ID_PATTERN: RegExp = /^fact-set\.([a-z0-9][a-z0-9-]*)$/u;

/** The pattern of the key of a row: parts of an id with a dot between them. */
export const FACT_KEY_PATTERN: RegExp = /^[a-z0-9][a-z0-9-]*(?:\.[a-z0-9][a-z0-9-]*)*$/u;

/** One fact: a text, a number or a boolean, or a list of texts. */
export type FactValue = string | number | boolean | readonly string[];

/** One row of a fact set. A program reads the fact `name` with the reference `attrs.name`. */
export interface FactRow {
  /** The key of the row. The id of its target has it, so a new read of the same thing gives the same key. */
  readonly key: string;
  readonly facts: Readonly<Record<string, FactValue>>;
}

/** The parts of the record of a fact set. */
export interface FactSetInput {
  /** The name of the set: one part of an id. */
  readonly name: string;
  readonly title: string;
  /** The ids of the source records of the rows. A set has one source or more. */
  readonly sources: readonly string[];
  readonly rows: readonly FactRow[];
  /** The time of the read of the source. */
  readonly observedAt?: string | undefined;
}

/** This function gives the hash of the rows of a set: the SHA-256 of their canonical JSON. */
export function factHashOf(rows: readonly FactRow[]): string {
  return canonicalHash(rows);
}

/** This function makes the record of a fact set. The rows are in the order of their keys, and the record has their hash. */
export function factSetRecord(input: FactSetInput): EntityRecord {
  const rows = [...input.rows].sort((a, b) => compareCodeUnits(a.key, b.key));
  return {
    id: `${FACT_SET_KIND}.${input.name}`,
    kind: FACT_SET_KIND,
    attrs: { title: input.title, sha256: factHashOf(rows), rows },
    envelope: { source_ids: [...input.sources], ...(input.observedAt === undefined ? {} : { observed_at: input.observedAt }) },
  };
}

/** This function gives the new record of a fact set, or the old record when the rows and the title do not change. So a read with the same facts changes no file. */
export function nextFactSet(old: EntityRecord | undefined, input: FactSetInput): EntityRecord {
  const next = factSetRecord(input);
  const same = old !== undefined && old.id === next.id && old.attrs["sha256"] === next.attrs["sha256"] && old.attrs["title"] === next.attrs["title"];
  return same && factSetProblems(old).length === 0 ? old : next;
}

/** This function tells if a value is a fact. */
function isFact(value: unknown): value is FactValue {
  if (typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

/** This function reads the rows of the record of a fact set. It gives the reason as a text when a row is not valid. */
export function readFactRows(record: EntityRecord): readonly FactRow[] | string {
  const rows = record.attrs["rows"];
  if (!Array.isArray(rows)) return "The fact set has no list of rows.";
  if (rows.length > FACT_ROW_LIMIT) return `The fact set has ${String(rows.length)} rows. The limit is ${String(FACT_ROW_LIMIT)}.`;
  const read: FactRow[] = [];
  let last = "";
  for (const row of rows as readonly unknown[]) {
    const key = textOf(row, "key") ?? "";
    if (!FACT_KEY_PATTERN.test(key)) return `The key ${JSON.stringify(key)} of a row is not one or more parts of an id.`;
    if (last !== "" && compareCodeUnits(last, key) >= 0) return `The row ${key} comes after the row ${last}. The rows are in the order of their keys, and each key comes one time.`;
    const facts = (row as Readonly<Record<string, unknown>>)["facts"];
    if (!isPlainObject(facts)) return `The row ${key} has no object of facts.`;
    const bad = Object.entries(facts).find(([, value]) => !isFact(value));
    if (bad !== undefined) return `The fact ${bad[0]} of the row ${key} is not a text, a number, a boolean or a list of texts.`;
    read.push({ key, facts: facts as FactRow["facts"] });
    last = key;
  }
  return read;
}

/**
 * This function gives a fact set with its first `limit` rows and their hash, for a test or a measure that needs a small
 * ontology. It gives each other record as it is. A set with a bad row gives an error.
 */
export function cutFactSet(record: EntityRecord, limit: number): EntityRecord {
  if (record.kind !== FACT_SET_KIND) return record;
  const rows = readFactRows(record);
  if (typeof rows === "string") throw new Error(`${record.id}: ${rows}`);
  if (rows.length <= limit) return record;
  const kept = rows.slice(0, limit);
  return { ...record, attrs: { ...record.attrs, sha256: factHashOf(kept), rows: kept } };
}

/** This function gives each problem of the record of a fact set: its id, its source, its rows and its hash. */
export function factSetProblems(record: EntityRecord): readonly string[] {
  const problems: string[] = [];
  if (!FACT_SET_ID_PATTERN.test(record.id)) problems.push("The id of a fact set is fact-set.<name>, with one name and no more dots.");
  if ((record.envelope?.source_ids ?? []).length === 0) problems.push("The fact set names no source. Its envelope has source_ids with the source of the rows.");
  const rows = readFactRows(record);
  if (typeof rows === "string") return [...problems, rows];
  const hash = factHashOf(rows);
  if (record.attrs["sha256"] !== hash) problems.push(`The rows have the hash ${hash}, and the field sha256 has ${String(record.attrs["sha256"])}. A program writes the rows and the hash together.`);
  return problems;
}

/**
 * This function gives the rows of a fact set as records of the kind `fact`. The id of a row is `fact.<name>.<key>`, and
 * its attributes are its facts. A set with a problem gives the reason, and no record.
 */
export function factRecordsOf(record: EntityRecord): readonly EntityRecord[] | string {
  const problem = factSetProblems(record)[0];
  if (problem !== undefined) return problem;
  const name = record.id.slice(FACT_SET_KIND.length + 1);
  return (readFactRows(record) as readonly FactRow[]).map(({ key, facts }) => ({ id: `${FACT_KIND}.${name}.${key}`, kind: FACT_KIND, attrs: facts }));
}

/** This function tells if the subject of a target kind is a fact set, and not a kind of record. */
export function isFactSubject(subject: string): boolean {
  return subject.startsWith(`${FACT_SET_KIND}.`);
}

/** This function gives the rows of the fact set `subject` as records, or the reason why a program cannot read them. */
export function factSubjectsOf(set: EntityRecord | undefined, subject: string): readonly EntityRecord[] | string {
  if (set === undefined || set.kind !== FACT_SET_KIND || !isLive(set)) return `The subject ${subject} is not a fact set of the ontology.`;
  return factRecordsOf(set);
}
