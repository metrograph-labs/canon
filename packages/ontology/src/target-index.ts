// The index of the targets: derived files that a reader uses with no checkout and no target query (docs/STORAGE.md).
// - Git keeps the source: the records that people write. The index is a build of them, so git does not keep it.
// - `index.json` has the hash of the source, the hash of each other file and the count of the targets.
// - `facets/<facet>.json` gives the numbers of the targets of each value, as ranges. `targets/<chunk>.json` has the targets.
// - The same records give the same bytes. So a gate builds the index again and compares it, as it does for a result.
import { type IntegerRange, intersectRanges, normalizeRanges, planChunks, rangeLength } from "@mark1russell7/collections";
import { canonicalHash, createSha256, sha256Hex } from "@mark1russell7/rigor-generators";
import { isDerivedTarget } from "./grammar.ts";
import { type TargetRecord, targetsOf } from "./targets.ts";
import type { Ontology } from "./types.ts";

/** The format of the index of the targets. */
export const TARGET_INDEX_FORMAT = "canon-target-index/1";

/** The path of the first file of an index: the file that names each other file with its hash. */
export const TARGET_INDEX_FILE = "index.json";

/** The count of targets in one chunk of an index. A chunk of real targets has approximately 600 KB. */
export const TARGET_INDEX_CHUNK = 500;

/** A facet of the index: a field of the targets that a reader can filter. */
export type TargetFacet = "gap" | "home" | "area" | "size" | "state" | "kind" | "after";

/** The values of each facet of a target. A target with no value for a facet gives an empty list. */
const FACETS: Readonly<Record<TargetFacet, (target: TargetRecord) => readonly string[]>> = {
  gap: ({ attrs }) => [attrs.gap],
  home: ({ attrs }) => [attrs.home],
  area: ({ attrs }) => (attrs.area === undefined ? [] : [attrs.area]),
  size: ({ attrs }) => [attrs.size],
  state: ({ attrs }) => [attrs.claimable ? "claimable" : "waits"],
  kind: ({ attrs }) => (attrs.target_kind === undefined ? [] : [attrs.target_kind]),
  // The edges of the graph of the targets: a value is a target that comes first, and its numbers are the targets that wait for it.
  after: ({ attrs }) => attrs.after ?? [],
};

/** The facets of the index. */
export const TARGET_FACETS = Object.keys(FACETS) as readonly TargetFacet[];

/** The first file of an index. */
export interface TargetIndex {
  readonly format: typeof TARGET_INDEX_FORMAT;
  /** The SHA-256 of the grammar and of each record that is not a derived target. Two indexes with one source are equal. */
  readonly source: string;
  /** The count of the targets. */
  readonly targets: number;
  /** The count of the targets of a chunk. Only the last chunk can have fewer. */
  readonly chunk: number;
  /** The SHA-256 of the text of each other file, by its path in the folder of the index. */
  readonly files: Readonly<Record<string, string>>;
}

/** The text of each file of an index, by its path in the folder of the index. */
export type TargetIndexFiles = ReadonlyMap<string, string>;

/** The start and the end of each range of the numbers of the targets, for each value of a facet. */
type Postings = Readonly<Record<string, readonly (readonly [number, number])[]>>;

/** This function gives the path of a chunk by its number. */
function chunkPath(chunk: number): string {
  return `targets/${String(chunk).padStart(5, "0")}.json`;
}

/** This function gives the path of a facet. */
function facetPath(facet: TargetFacet): string {
  return `facets/${facet}.json`;
}

/**
 * This function gives the hash of the source of the targets: the grammar and each record, in the order of their ids. A
 * target with a file is itself derived, so it is not a part of the source.
 */
export function sourceHashOf(ontology: Ontology): string {
  const hash = createSha256();
  const bytes = new TextEncoder();
  hash.update(bytes.encode(canonicalHash(ontology.grammar)));
  const records = ontology.records.map(({ record }) => record).filter((record) => !isDerivedTarget(record));
  records.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const record of records) hash.update(bytes.encode(canonicalHash(record)));
  return hash.digest();
}

/** This function gives the text of the postings of a facet, with the values in the order of their code units. */
function facetText(facet: TargetFacet, targets: readonly TargetRecord[]): string {
  const numbers = new Map<string, IntegerRange[]>();
  targets.forEach((target, number) => {
    for (const value of FACETS[facet](target)) {
      const ranges = numbers.get(value);
      const range = { start: number, end: number + 1 };
      if (ranges === undefined) numbers.set(value, [range]);
      else ranges.push(range);
    }
  });
  const values = [...numbers].sort(([a], [b]) => (a < b ? -1 : 1));
  const postings: Postings = Object.fromEntries(values.map(([value, ranges]) => [value, normalizeRanges(ranges).map(({ start, end }) => [start, end] as const)]));
  return `${JSON.stringify(postings)}\n`;
}

/** One file of an index: its path in the folder of the index, and its text. */
export type TargetIndexEntry = readonly [path: string, text: string];

/**
 * This function gives the files of the index of the targets one at a time. A reader that keeps none of them needs only
 * the memory of one file. The order of the targets is the order of the target query. The file `index.json` comes last,
 * because it has the hash of each other file.
 */
export function* targetIndexFiles(ontology: Ontology, chunk: number = TARGET_INDEX_CHUNK): Generator<TargetIndexEntry, void, undefined> {
  const targets = targetsOf(ontology);
  const hashes: Record<string, string> = {};
  const entry = (path: string, text: string): TargetIndexEntry => {
    hashes[path] = sha256Hex(text);
    return [path, text];
  };
  for (const facet of TARGET_FACETS) yield entry(facetPath(facet), facetText(facet, targets));
  for (const { start, end } of planChunks({ start: 0, end: targets.length }, chunk)) yield entry(chunkPath(start / chunk), `${JSON.stringify(targets.slice(start, end))}\n`);
  const index: TargetIndex = { format: TARGET_INDEX_FORMAT, source: sourceHashOf(ontology), targets: targets.length, chunk, files: hashes };
  yield [TARGET_INDEX_FILE, `${JSON.stringify(index, null, 2)}\n`];
}

/** This function builds the index of the targets of an ontology in memory, with `index.json` first. For many targets, use `targetIndexFiles`. */
export function buildTargetIndex(ontology: Ontology, chunk: number = TARGET_INDEX_CHUNK): TargetIndexFiles {
  const files = [...targetIndexFiles(ontology, chunk)];
  return new Map([...files.slice(-1), ...files]);
}

/** An index that a reader compares with a new build: the paths of its files, and the read of one file. */
export interface FoundIndex {
  /** This function gives the path of each file. */
  readonly keys: () => Iterable<string>;
  /** This function gives the text of a file, or undefined for a file that the index does not have. */
  readonly get: (path: string) => string | undefined;
}

/**
 * This function compares an index with a new build. It gives one line for each file that is absent, that differs or that
 * the build does not have. An empty list tells that the index agrees with the ontology. The function keeps no text, so
 * two sources that give one file at a time need the memory of one file.
 */
export function targetIndexDrift(found: FoundIndex, built: Iterable<TargetIndexEntry>): readonly string[] {
  const drift: string[] = [];
  const paths = new Set<string>();
  for (const [path, text] of built) {
    paths.add(path);
    const old = found.get(path);
    if (old === undefined) drift.push(`${path} is absent.`);
    else if (old !== text) drift.push(`${path} differs from a new build.`);
  }
  for (const path of found.keys()) if (!paths.has(path)) drift.push(`${path} is not a file of the index.`);
  return drift;
}

/** The error of a read of an index: a file that is absent, of another format, or with another hash. */
export class TargetIndexError extends Error {
  override readonly name = "TargetIndexError";
}

/** The answer of a read of an index. */
export interface TargetIndexRead {
  /** The count of all targets that agree with the filters. */
  readonly total: number;
  /** The first targets that agree with the filters, `limit` at most. */
  readonly targets: readonly TargetRecord[];
}

/**
 * This function reads the targets that agree with each filter, from an index. The function `read` gives the text of a
 * file by its path, or undefined. The read gets only the files of the filters and the chunks of the answer. It compares
 * the hash of each file with the index, so a file of another build gives an error and no wrong answer.
 */
export async function readTargetIndex(
  read: (path: string) => Promise<string | undefined>,
  filters: Readonly<Partial<Record<TargetFacet, string>>> = {},
  limit: number = TARGET_INDEX_CHUNK,
): Promise<TargetIndexRead> {
  const text = await read(TARGET_INDEX_FILE);
  if (text === undefined) throw new TargetIndexError(`The index has no file ${TARGET_INDEX_FILE}.`);
  const index = JSON.parse(text) as TargetIndex;
  if (index.format !== TARGET_INDEX_FORMAT) throw new TargetIndexError(`The index has the format ${String(index.format)}, not ${TARGET_INDEX_FORMAT}.`);
  const checked = async (path: string): Promise<unknown> => {
    const body = await read(path);
    if (body === undefined) throw new TargetIndexError(`The index has no file ${path}.`);
    if (sha256Hex(body) !== index.files[path]) throw new TargetIndexError(`The file ${path} does not have the hash of the index.`);
    return JSON.parse(body);
  };
  let numbers: readonly IntegerRange[] = [{ start: 0, end: index.targets }];
  for (const facet of TARGET_FACETS) {
    const value = filters[facet];
    if (value === undefined) continue;
    const postings = (await checked(facetPath(facet))) as Postings;
    const own = Object.hasOwn(postings, value) ? (postings[value] ?? []) : [];
    numbers = intersectRanges(numbers, own.map(([start, end]) => ({ start, end })));
  }
  const targets: TargetRecord[] = [];
  let open: { readonly chunk: number; readonly targets: readonly TargetRecord[] } | undefined;
  for (const { start, end } of numbers) {
    for (let number = start; number < end && targets.length < limit; number += 1) {
      const chunk = Math.floor(number / index.chunk);
      if (open?.chunk !== chunk) open = { chunk, targets: (await checked(chunkPath(chunk))) as readonly TargetRecord[] };
      const target = open.targets[number - chunk * index.chunk];
      if (target !== undefined) targets.push(target);
    }
  }
  return { total: rangeLength(numbers), targets };
}
