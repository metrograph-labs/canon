// The rows of the fact sets. A record of kind fact-set tells the fields, the count, the size and the hash of one file
// `facts/<name>.jsonl`. The rows are not records: the reader reads them as a stream, and a target kind with the field
// `facts` evaluates its program at each row.
import { createReadStream } from "node:fs";
import { lstat, realpath } from "node:fs/promises";
import { join, relative } from "node:path";
import { findFiles, toPosix } from "@mark1russell7/files";
import { arrayOf, numberOf, textOf } from "@mark1russell7/optional/read";
import { createSha256 } from "@mark1russell7/rigor-generators";
import { isLive } from "./grammar.ts";
import { readOntology } from "./load.ts";
import type { EntityRecord, FactRead, FactRow, FactValue, LoadedRecord, Ontology } from "./types.ts";

/** The folder of the files of the fact sets, relative to the root of the repository. */
export const FACTS_FOLDER = "facts";

/** The most rows of one fact set. A larger set waits for a store of blobs out of git. */
export const FACT_ROWS_LIMIT = 100_000;

/** The largest file of one fact set: 16 MiB. */
export const FACT_BYTES_LIMIT: number = 16 * 1024 * 1024;

/** The pattern of the id of a fact set. The name after `fact-set.` is the name of its file. */
export const FACT_SET_ID_PATTERN: RegExp = /^fact-set\.[a-z0-9][a-z0-9-]*$/u;

/** The pattern of the key of a row. A key is the end of the id of each target of the row, so it has the form of the parts of an id. */
export const FACT_KEY_PATTERN: RegExp = /^[a-z0-9][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)*$/u;

/** The type of a field of a fact set. */
export type FactType = "text" | "number" | "boolean" | "texts";

/** One field of a fact set: its name and its type. */
export interface FactField {
  readonly name: string;
  readonly type: FactType;
}

/** The facts that a record of kind fact-set tells about its file. */
export interface FactSet {
  readonly id: string;
  readonly fields: readonly FactField[];
  readonly rows: number;
  readonly bytes: number;
  readonly sha256: string;
}

const TYPES: readonly FactType[] = ["text", "number", "boolean", "texts"];

/** This function gives the path of the file of the fact set `id`, relative to the root: `facts/<name>.jsonl`. */
export function factPathOf(id: string): string {
  return `${FACTS_FOLDER}/${id.slice("fact-set.".length)}.jsonl`;
}

/** This function gives the fact set of a record of kind fact-set, or `undefined` when its attributes are not valid. */
export function factSetOf(record: EntityRecord): FactSet | undefined {
  const fields = arrayOf(record.attrs, "fields", (item): FactField | undefined => {
    const name = textOf(item, "name");
    const type = textOf(item, "type");
    return name !== undefined && (TYPES as readonly string[]).includes(type ?? "") ? { name, type: type as FactType } : undefined;
  });
  const count = Array.isArray(record.attrs["fields"]) ? record.attrs["fields"].length : -1;
  const names = new Set(fields?.map((field) => field.name));
  const rows = numberOf(record.attrs, "rows");
  const bytes = numberOf(record.attrs, "bytes");
  const sha256 = textOf(record.attrs, "sha256");
  // The reader skips a field that is not valid, so a valid list has each field, and no two fields have one name.
  if (fields === undefined || fields.length === 0 || fields.length !== count || names.size !== count) return undefined;
  if (rows === undefined || bytes === undefined || sha256 === undefined) return undefined;
  return { id: record.id, fields, rows, bytes, sha256 };
}

/** This function gives the value of a field when it has the type `type`, or `undefined`. */
function valueOf(value: unknown, type: FactType): FactValue | undefined {
  if (type === "text") return typeof value === "string" ? value : undefined;
  if (type === "number") return typeof value === "number" && Number.isFinite(value) ? value : undefined;
  if (type === "boolean") return typeof value === "boolean" ? value : undefined;
  return Array.isArray(value) && value.every((item) => typeof item === "string") ? (value as readonly string[]) : undefined;
}

/** This function reads one line of a fact set. It gives the row, or the reason that the line is not valid. */
function rowOf(set: FactSet, line: string, previous: string | undefined): FactRow | string {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return "The line is not JSON.";
  }
  if (!Array.isArray(value) || value.length !== set.fields.length + 1) return `The line is not a JSON array of the key and ${String(set.fields.length)} values.`;
  if (JSON.stringify(value) !== line) return "The line is not in the canonical form: no spaces, and each value as JSON.stringify writes it.";
  const [key, ...values] = value as unknown[];
  if (typeof key !== "string" || !FACT_KEY_PATTERN.test(key)) return `The key ${JSON.stringify(key)} is not one or more parts of lower-case letters, digits and hyphens, with dots between them.`;
  if (previous !== undefined && key <= previous) return `The key ${key} does not come after the key ${previous}. The keys are unique, in the order of their UTF-16 code units.`;
  const fields: Record<string, FactValue> = {};
  for (const [index, field] of set.fields.entries()) {
    const read = valueOf(values[index], field.type);
    if (read === undefined) return `The value of the field ${field.name} is not of the type ${field.type}.`;
    fields[field.name] = read;
  }
  return { key, fields };
}

/**
 * This function reads the rows of a fact set from the chunks of its file. It reads the file as a stream, so the file is
 * never one buffer or one text. It stops at the first problem. The read is valid when each line is a canonical row, the
 * keys are in order, the file ends with a line feed, and the count, the size and the hash agree with the record.
 */
export async function readFactRows(set: FactSet, chunks: AsyncIterable<Uint8Array>): Promise<FactRead> {
  const fail = (reason: string): FactRead => ({ ok: false, reason });
  if (set.rows > FACT_ROWS_LIMIT || set.bytes > FACT_BYTES_LIMIT) return fail(`A fact set has at most ${String(FACT_ROWS_LIMIT)} rows and ${String(FACT_BYTES_LIMIT)} bytes.`);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const hash = createSha256();
  const rows: FactRow[] = [];
  let bytes = 0;
  let rest = new Uint8Array(0);
  for await (const chunk of chunks) {
    bytes += chunk.length;
    if (bytes > set.bytes) return fail(`The file has more than the ${String(set.bytes)} bytes of its record.`);
    hash.update(chunk);
    let data = chunk;
    if (rest.length > 0) {
      data = new Uint8Array(rest.length + chunk.length);
      data.set(rest);
      data.set(chunk, rest.length);
    }
    let start = 0;
    for (let end = data.indexOf(0x0a); end !== -1; end = data.indexOf(0x0a, start)) {
      if (rows.length === set.rows) return fail(`The file has more than the ${String(set.rows)} rows of its record.`);
      let line: string;
      try {
        line = decoder.decode(data.subarray(start, end));
      } catch {
        return fail(`Line ${String(rows.length + 1)}: the line is not UTF-8.`);
      }
      const row = rowOf(set, line, rows.at(-1)?.key);
      if (typeof row === "string") return fail(`Line ${String(rows.length + 1)}: ${row}`);
      rows.push(row);
      start = end + 1;
    }
    rest = data.slice(start);
  }
  if (rest.length > 0) return fail("The file does not end with a line feed.");
  if (rows.length !== set.rows) return fail(`The file has ${String(rows.length)} rows, and its record tells ${String(set.rows)}.`);
  if (bytes !== set.bytes) return fail(`The file has ${String(bytes)} bytes, and its record tells ${String(set.bytes)}.`);
  const sha256 = hash.digest();
  if (sha256 !== set.sha256) return fail(`The SHA-256 of the file is ${sha256}, and its record tells ${set.sha256}.`);
  return { ok: true, rows };
}

/**
 * This function reads the rows of the fact set of a record from its file under `root`, as a stream. It gives a failed
 * read when the record is not valid or the file cannot be read. The file can come from a pull request, so the function
 * reads only a regular file of the real folder `facts`: a link gives no rows.
 */
export async function readFactSet(root: string, record: EntityRecord): Promise<FactRead> {
  const set = factSetOf(record);
  if (set === undefined || !FACT_SET_ID_PATTERN.test(set.id)) return { ok: false, reason: "The record of the fact set is not valid, so its rows are not read." };
  const path = join(root, factPathOf(set.id));
  try {
    const folder = join(await realpath(root), FACTS_FOLDER);
    if ((await realpath(join(root, FACTS_FOLDER))) !== folder || !(await lstat(path)).isFile()) return { ok: false, reason: "The file is not a regular file of the folder facts. A link gives no rows." };
    return await readFactRows(set, createReadStream(path));
  } catch (error) {
    return { ok: false, reason: `The file cannot be read: ${error instanceof Error ? error.message : String(error)}` };
  }
}

/**
 * This function reads the rows of each live fact set of an ontology, one file after the other. The map has an entry
 * for each live fact set and for each file of the folder `facts` with no live record. A file with no record is a
 * failed read, so the check reports it.
 */
export async function readFacts(root: string, records: readonly LoadedRecord[]): Promise<ReadonlyMap<string, FactRead>> {
  const reads = new Map<string, FactRead>();
  for (const { record } of records) {
    if (record.kind === "fact-set" && isLive(record)) reads.set(record.id, await readFactSet(root, record));
  }
  for (const file of findFiles({ root, include: [`${FACTS_FOLDER}/*.jsonl`] })) {
    const name = toPosix(relative(root, file)).slice(FACTS_FOLDER.length + 1, -".jsonl".length);
    const id = `fact-set.${name}`;
    if (!reads.has(id)) reads.set(id, { ok: false, reason: `No live record ${id} tells the facts of this file.` });
  }
  return reads;
}

/** This function reads the ontology at `root`, as `readOntology` does, and the rows of each live fact set. */
export async function readOntologyWithFacts(root: string): Promise<Ontology> {
  const ontology = readOntology(root);
  return { ...ontology, facts: await readFacts(root, ontology.records) };
}
