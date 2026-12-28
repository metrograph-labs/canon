// The index of the targets: derived files that a reader uses with no checkout and no target query (docs/STORAGE.md).
// - Git keeps the source: the records that people write. The index is a build of them, so git does not keep it.
// - `index.json` has the hash of the source, the hash of each other file and the count of the targets.
// - `facets/<facet>.json` gives the numbers of the targets of each value, as ranges. `targets/<chunk>.json` has the targets.
// - `ids/<bucket>.json` gives the number of each id, and `words/<bucket>.json` gives the numbers of the targets of each word.
// - `openTargetIndex` reads the index. A count, a page, one target and a search each read a few files and never all targets.
// - The same records give the same bytes. So a gate builds the index again and compares it, as it does for a result.
import { type IntegerRange, intersectRanges, planChunks, rangeLength } from "@mark1russell7/collections";
import { canonicalHash, createSha256, fnv1a32, sha256Hex } from "@mark1russell7/rigor-generators";
import { searchKey } from "@mark1russell7/text/search";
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
  /** The count of the files of the ids, and of the files of the words. An index of an older version has none of these files. */
  readonly buckets?: number;
  /** The SHA-256 of the text of each other file, by its path in the folder of the index. */
  readonly files: Readonly<Record<string, string>>;
}

/** The text of each file of an index, by its path in the folder of the index. */
export type TargetIndexFiles = ReadonlyMap<string, string>;

/** The start and the end of each range of the numbers of the targets, for each value of a facet or for each word. */
type Postings = Readonly<Record<string, readonly (readonly [number, number])[]>>;

/** The ranges of one value during a build: the start and the end of each range, one after the other in one list. */
type FlatRanges = number[];

/** This function gives the path of a chunk by its number. */
function chunkPath(chunk: number): string {
  return `targets/${String(chunk).padStart(5, "0")}.json`;
}

/** This function gives the path of a facet. */
function facetPath(facet: TargetFacet): string {
  return `facets/${facet}.json`;
}

/** This function gives the path of a file of the ids or of the words by its number. */
function bucketPath(folder: "ids" | "words", bucket: number): string {
  return `${folder}/${String(bucket).padStart(5, "0")}.json`;
}

/**
 * This function gives the words of a text: each run of letters, marks and digits of its search key. The word segments of
 * Unicode keep `function.is` as one word, and then a search for a part of an id finds nothing. So this function divides
 * the text at each other character.
 */
function wordsOfText(text: string): readonly string[] {
  return searchKey(text).match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
}

/** This function gives the words that a search finds a target by: the words of its id, its title and its home, each one time. */
export function targetWords(target: TargetRecord): ReadonlySet<string> {
  return new Set(wordsOfText(`${target.id} ${target.attrs.title} ${target.attrs.home}`));
}

/**
 * This function gives the words of a search, each one time. A target agrees with the search when it has all of the words.
 * An empty text gives no word, so each target agrees. A text with signs only gives these signs as one word, and no target
 * has that word.
 */
export function searchWords(text: string): readonly string[] {
  const words = new Set(wordsOfText(text));
  const signs = text.trim();
  return words.size === 0 && signs !== "" ? [signs] : [...words];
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

/** This function adds the target `number` to the ranges of `value`. The numbers come in their order, so a range only grows at its end. */
function addNumber(ranges: Map<string, FlatRanges>, value: string, number: number): void {
  const own = ranges.get(value);
  if (own === undefined) ranges.set(value, [number, number + 1]);
  else if (own.at(-1) === number) own[own.length - 1] = number + 1;
  else if ((own.at(-1) ?? 0) < number) own.push(number, number + 1);
}

/** This function gives the text of the postings of some values, with the values in the order of their code units. */
function postingsText(ranges: Iterable<readonly [string, FlatRanges]>): string {
  const values = [...ranges].sort(([a], [b]) => (a < b ? -1 : 1));
  const postings: Postings = Object.fromEntries(values.map(([value, flat]) => [value, Array.from({ length: flat.length / 2 }, (_, i) => [flat[2 * i] ?? 0, flat[2 * i + 1] ?? 0] as const)]));
  return `${JSON.stringify(postings)}\n`;
}

/** This function gives the text of the postings of a facet. */
function facetText(facet: TargetFacet, targets: readonly TargetRecord[]): string {
  const ranges = new Map<string, FlatRanges>();
  targets.forEach((target, number) => {
    for (const value of FACETS[facet](target)) addNumber(ranges, value, number);
  });
  return postingsText(ranges);
}

/** This function gives the files of the ids: each id is in the bucket of its hash, with the number of its target. */
function* idFiles(targets: readonly TargetRecord[], buckets: number): Generator<TargetIndexEntry, void, undefined> {
  const members = Array.from({ length: buckets }, (): number[] => []);
  targets.forEach((target, number) => members[fnv1a32(target.id) % buckets]?.push(number));
  for (const [bucket, numbers] of members.entries()) {
    const rows = numbers.map((number) => [targets[number]?.id ?? "", number] as const).sort(([a], [b]) => (a < b ? -1 : 1));
    yield [bucketPath("ids", bucket), `${JSON.stringify(Object.fromEntries(rows))}\n`];
  }
}

/** This function gives the files of the words: each word is in the bucket of its hash, with the numbers of its targets. */
function* wordFiles(targets: readonly TargetRecord[], buckets: number): Generator<TargetIndexEntry, void, undefined> {
  const ranges = new Map<string, FlatRanges>();
  targets.forEach((target, number) => {
    for (const word of targetWords(target)) addNumber(ranges, word, number);
  });
  const members = Array.from({ length: buckets }, (): (readonly [string, FlatRanges])[] => []);
  for (const entry of ranges) members[fnv1a32(entry[0]) % buckets]?.push(entry);
  for (const [bucket, entries] of members.entries()) yield [bucketPath("words", bucket), postingsText(entries)];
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
  const buckets = Math.ceil(targets.length / chunk);
  const hashes: Record<string, string> = {};
  const entry = (path: string, text: string): TargetIndexEntry => {
    hashes[path] = sha256Hex(text);
    return [path, text];
  };
  for (const facet of TARGET_FACETS) yield entry(facetPath(facet), facetText(facet, targets));
  for (const [path, text] of idFiles(targets, buckets)) yield entry(path, text);
  for (const [path, text] of wordFiles(targets, buckets)) yield entry(path, text);
  for (const { start, end } of planChunks({ start: 0, end: targets.length }, chunk)) yield entry(chunkPath(start / chunk), `${JSON.stringify(targets.slice(start, end))}\n`);
  const index: TargetIndex = { format: TARGET_INDEX_FORMAT, source: sourceHashOf(ontology), targets: targets.length, chunk, buckets, files: hashes };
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

/** One read of a file of an index: a step of the plan of a query. */
export interface TargetIndexStep {
  /** The path of the file in the folder of the index. */
  readonly path: string;
  /** The length of the text of the file, in characters. */
  readonly length: number;
  /** The count of the rows in the file: its targets, its ids, its words or its values. The first file has no row. */
  readonly rows: number;
}

/** The options of the read of an index. */
export interface OpenTargetIndexOptions {
  /** The reader starts this function after each read of a file. The steps together are the plan of a query. */
  readonly onRead?: (step: TargetIndexStep) => void;
}

/** The targets that a query of an index asks for. A query with no field asks for each target. */
export interface TargetIndexQuery {
  /** The value of each facet. A target agrees when it has all of the values. */
  readonly filters?: Readonly<Partial<Record<TargetFacet, string>>>;
  /** The words of a search. A target agrees when its id, its title and its home together have each word. */
  readonly words?: string;
}

/** A page of the answer of a query. */
export interface TargetIndexPage extends TargetIndexQuery {
  /** The count of the targets of the answer that come before the page. The default is 0. */
  readonly offset?: number;
  /** The most targets of the page. The default is the count of the targets of a chunk. */
  readonly limit?: number;
}

/** An open index of the targets. No method reads all of the targets, except a page that asks for all of them. */
export interface TargetIndexReader {
  /** The first file of the index. */
  readonly index: TargetIndex;
  /** This method gives the count of the targets of a query. It reads no target. */
  readonly count: (query?: TargetIndexQuery) => Promise<number>;
  /** This method gives a page of the targets of a query, in the order of the target query. */
  readonly page: (page?: TargetIndexPage) => Promise<TargetIndexRead>;
  /** This method gives one target by its id, or undefined when the index does not have it. */
  readonly get: (id: string) => Promise<TargetRecord | undefined>;
}

/** This function gives the ranges with no more than `limit` numbers, after the first `offset` numbers. */
function sliceRanges(ranges: readonly IntegerRange[], offset: number, limit: number): readonly IntegerRange[] {
  const out: IntegerRange[] = [];
  let skip = offset;
  let left = limit;
  for (const { start, end } of ranges) {
    if (left <= 0) break;
    const first = start + skip;
    skip = Math.max(0, skip - (end - start));
    if (first >= end) continue;
    const last = Math.min(end, first + left);
    out.push({ start: first, end: last });
    left -= last - first;
  }
  return out;
}

/**
 * This function opens an index of the targets. The function `read` gives the text of a file by its path, or undefined.
 * Each query gets only the files of its filters and its words, and the chunks of its answer. It compares the hash of
 * each file with the index, so a file of another build gives an error and no wrong answer.
 */
export async function openTargetIndex(read: (path: string) => Promise<string | undefined>, { onRead }: OpenTargetIndexOptions = {}): Promise<TargetIndexReader> {
  const text = await read(TARGET_INDEX_FILE);
  if (text === undefined) throw new TargetIndexError(`The index has no file ${TARGET_INDEX_FILE}.`);
  const index = JSON.parse(text) as TargetIndex;
  if (index.format !== TARGET_INDEX_FORMAT) throw new TargetIndexError(`The index has the format ${String(index.format)}, not ${TARGET_INDEX_FORMAT}.`);
  onRead?.({ path: TARGET_INDEX_FILE, length: text.length, rows: 0 });
  const checked = async (path: string): Promise<object> => {
    const body = await read(path);
    if (body === undefined) throw new TargetIndexError(`The index has no file ${path}.`);
    if (sha256Hex(body) !== index.files[path]) throw new TargetIndexError(`The file ${path} does not have the hash of the index.`);
    const value = JSON.parse(body) as object;
    onRead?.({ path, length: body.length, rows: Array.isArray(value) ? value.length : Object.keys(value).length });
    return value;
  };
  const bucketOf = async (folder: "ids" | "words", key: string): Promise<object> => {
    if (index.buckets === undefined) throw new TargetIndexError(`The index is of an older version: it has no folder ${folder}.`);
    return index.buckets === 0 ? {} : checked(bucketPath(folder, fnv1a32(key) % index.buckets));
  };
  const own = <T>(values: object, key: string): T | undefined => (Object.hasOwn(values, key) ? (values as Readonly<Record<string, T>>)[key] : undefined);
  const rangesOf = async ({ filters = {}, words = "" }: TargetIndexQuery): Promise<readonly IntegerRange[]> => {
    let ranges: readonly IntegerRange[] = [{ start: 0, end: index.targets }];
    const keep = (postings: object, value: string): void => {
      const found = own<Postings[string]>(postings, value) ?? [];
      ranges = intersectRanges(ranges, found.map(([start, end]) => ({ start, end })));
    };
    for (const facet of TARGET_FACETS) {
      const value = filters[facet];
      if (value !== undefined) keep(await checked(facetPath(facet)), value);
    }
    // Two words of one query can be in one bucket, and the query gets that file one time
    const buckets = Map.groupBy(searchWords(words), (word) => (index.buckets ? fnv1a32(word) % index.buckets : 0));
    for (const [first, ...rest] of buckets.values()) {
      if (first === undefined) continue;
      const postings = await bucketOf("words", first);
      for (const word of [first, ...rest]) keep(postings, word);
    }
    return ranges;
  };
  const targetsIn = async (ranges: readonly IntegerRange[]): Promise<readonly TargetRecord[]> => {
    const targets: TargetRecord[] = [];
    let open: { readonly chunk: number; readonly targets: readonly TargetRecord[] } | undefined;
    for (const { start, end } of ranges) {
      for (let number = start; number < end; number += 1) {
        const chunk = Math.floor(number / index.chunk);
        if (open?.chunk !== chunk) open = { chunk, targets: (await checked(chunkPath(chunk))) as readonly TargetRecord[] };
        const target = open.targets[number - chunk * index.chunk];
        if (target !== undefined) targets.push(target);
      }
    }
    return targets;
  };
  return {
    index,
    count: async (query = {}) => rangeLength(await rangesOf(query)),
    page: async ({ offset = 0, limit = index.chunk, ...query } = {}) => {
      const ranges = await rangesOf(query);
      return { total: rangeLength(ranges), targets: await targetsIn(sliceRanges(ranges, offset, limit)) };
    },
    get: async (id) => {
      const number = own<number>(await bucketOf("ids", id), id);
      return number === undefined ? undefined : (await targetsIn([{ start: number, end: number + 1 }]))[0];
    },
  };
}

/**
 * This function opens an index and gives the first targets that agree with each filter, `limit` at most. For a later
 * page, a search or one target, use `openTargetIndex`.
 */
export async function readTargetIndex(
  read: (path: string) => Promise<string | undefined>,
  filters: Readonly<Partial<Record<TargetFacet, string>>> = {},
  limit: number = TARGET_INDEX_CHUNK,
): Promise<TargetIndexRead> {
  return (await openTargetIndex(read)).page({ filters, limit });
}
