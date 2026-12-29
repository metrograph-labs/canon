/**
 * The data files of the site (roadmap C122). The build writes the records and the rows of the open targets into small
 * files. The page reads only the files of the records that it shows, so its scripts do not grow with the records. The build (`scripts/site-data.ts`) and the page (`site-data.ts`) both use this module for the paths.
 *
 * - A record is in the file of its bucket: the hash of its id, modulo the count of the record files.
 * - The count of the record files is in the path. Thus a page of an older build finds no file, and not a wrong bucket.
 * - The rows of the open targets are in the order of the scene. Their folder has the hash of all rows in its name.
 * - The boxes of the packages of the 3D map are in the order of the scene, with the same kind of folder (roadmap C115).
 * - A record shows the first relations of each group of words. The other relations of a long group are in files of their
 *   own (roadmap C115). Without this rule, the area with the most packages makes the largest file of the site.
 * - The files of the records, of the rows, of the boxes and of the relations have gzip on the site (roadmap C115). The page
 *   unpacks each one that it reads.
 */
import { leanKey } from "@mark1russell7/canon-ontology/targets";
import { fnv1a32 } from "@mark1russell7/rigor-generators";
import type { Detail, Relation, TargetRow, TargetWork } from "./model.ts";
import type { Points } from "./points.ts";
import type { SceneNode } from "./stack.ts";

/** The folder of the data files on the site. */
export const DATA_FOLDER = "data";

/** The folder of the target index on the site. The command `canon index --check` reads the same files. */
export const TARGETS_FOLDER: string = `${DATA_FOLDER}/targets`;

/** The file with the points. The view of the points reads it. */
export const POINTS_FILE: string = `${DATA_FOLDER}/points.json`;

/** The file with the import policy of each home (roadmap C50). No page reads it. The template sync of the homes reads it. */
export const SPACES_FILE: string = `${DATA_FOLDER}/spaces.json`;

/**
 * How the site holds the files that a page reads on demand. With `compact`, each file has gzip and the end `.gz`. With
 * `plain`, each file has its JSON. The links to the records are equal in the two (docs/STORAGE.md, "The store of the pages").
 */
export type SiteStore = "compact" | "plain";

/** The folders of the files that a page reads on demand. Only these files can be compact, because only the page reads them. */
const ON_DEMAND: readonly string[] = ["records", "rows", "boxes", "relations"].map((folder) => `${DATA_FOLDER}/${folder}/`);

/** This function gives the path of a data file in the store of the site. */
export function storedPath(path: string, store: SiteStore): string {
  return store === "compact" && ON_DEMAND.some((folder) => path.startsWith(folder)) ? `${path}.gz` : path;
}

/** The error of a browser with no `DecompressionStream`. A new load does not help, so the page shows this text. */
export class OldBrowserError extends Error {
  constructor() {
    super("This browser cannot open the files of the map. Use a browser from May 2023 or later.");
  }
}

/** This function gives the text of a failed read: the reason for an old browser, or `other`. */
export function readFault(error: unknown, other: string): string {
  return error instanceof OldBrowserError ? error.message : other;
}

/**
 * This function gives the text of a file of the site. The first two bytes tell if the file has gzip. A server can unpack a
 * file with the end `.gz` before the page gets it, and then the bytes are the text.
 */
export async function textOfStored(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return new TextDecoder().decode(bytes);
  if (typeof DecompressionStream === "undefined") throw new OldBrowserError();
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
}

/** The mean count of records in one file, at most. */
export const RECORDS_PER_FILE = 40;

/** The count of rows in one file. */
export const ROWS_PER_FILE = 500;

/** The count of boxes of packages in one file. */
export const BOXES_PER_FILE = 2_000;

/** The most relations of one group of words in the file of a record. */
export const RELATIONS_SHOWN = 100;

/** The count of relations in one file of a long group. */
export const RELATIONS_PER_FILE = 500;

/** The relations of a long group that are not in the file of the record: their count, and the folder of their files. */
export interface MoreRelations {
  readonly count: number;
  readonly folder: string;
}

/** One record in its file: the details of its view. A target also has the text that its row shows when it opens. */
export interface RecordEntry {
  /** The details of the record. A group with more than `RELATIONS_SHOWN` relations has only its first ones. */
  readonly detail: Detail;
  readonly work?: TargetWork;
  /** The other relations of each long group, by the words of the group. */
  readonly more?: Readonly<Record<string, MoreRelations>>;
  /** This value is true for a record that is a box of the 3D map. */
  readonly box?: true;
}

/** The file of one bucket. */
export interface RecordFile {
  /** The records of the bucket, by their ids. */
  readonly records: Readonly<Record<string, RecordEntry>>;
  /** The ids of the live problems of the bucket, by the Lean keys of their formal statements. */
  readonly aliases: Readonly<Record<string, string>>;
}

/** The file of a part of the rows. */
export type RowFile = readonly TargetRow[];

/** The file of a part of the boxes of the packages. */
export type BoxFile = readonly SceneNode[];

/** The file of a part of the other relations of a long group. */
export type RelationFile = readonly Relation[];

/** The facts of all records that the views of the panel need at once. Its size does not grow with the records. */
export interface SiteSummary {
  /** The count of the record files. */
  readonly recordFiles: number;
  /** The store of the files that a page reads on demand. */
  readonly store: SiteStore;
  /** The count of the records of each kind. */
  readonly counts: Readonly<Record<string, number>>;
  readonly targets: { readonly total: number; readonly claimable: number };
  /** The count of the closed targets of the ledger that count for points (roadmap C75). */
  readonly closed: number;
}

/** The file of the points. */
export type PointsFile = Points;

/** This function gives the count of the record files for `records` records: a power of two. */
export function recordFileCount(records: number): number {
  let files = 1;
  while (files * RECORDS_PER_FILE < records) files *= 2;
  return files;
}

/** This function gives the path of the file that holds the key `key`: the id of a record, or a Lean key. */
export function recordPath(key: string, files: number): string {
  return `${DATA_FOLDER}/records/${String(files)}/${String(fnv1a32(key) % files)}.json`;
}

/** This function gives the path of the file with the row at the place `at`. */
export function rowPath(folder: string, at: number): string {
  return `${DATA_FOLDER}/rows/${folder}/${String(Math.floor(at / ROWS_PER_FILE))}.json`;
}

/** This function gives the path of the file with the box of a package at the place `at`. */
export function boxPath(folder: string, at: number): string {
  return `${DATA_FOLDER}/boxes/${folder}/${String(Math.floor(at / BOXES_PER_FILE))}.json`;
}

/** This function gives the path of the file with the relation at the place `at` of the other relations of a group. */
export function relationPath(folder: string, at: number): string {
  return `${DATA_FOLDER}/relations/${folder}/${String(Math.floor(at / RELATIONS_PER_FILE))}.json`;
}

/** This function gives the value of an own key of a file, so a link to `constructor` finds no record. */
function ownOf<T>(values: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(values, key) ? values[key] : undefined;
}

/**
 * This function finds the record of a link. A link has the id of a record, or the full Lean name of a problem (roadmap
 * C12). The function `read` gives the file of a path. The function gives `undefined` when the map has no such record.
 */
export async function findRecord(linked: string, files: number, read: (path: string) => Promise<RecordFile>): Promise<RecordEntry | undefined> {
  const name = linked.trim();
  const found = ownOf((await read(recordPath(name, files))).records, name);
  if (found !== undefined) return found;
  const key = leanKey(name);
  const id = ownOf((await read(recordPath(key, files))).aliases, key);
  return id === undefined ? undefined : ownOf((await read(recordPath(id, files))).records, id);
}
