/**
 * The reads of the data files of the site (roadmap C122). The page reads a file at the first view that needs it, and
 * keeps it until the page closes. A failed read is not kept, so the next view tries again. `site-files.ts` has the paths.
 */
import { summary as built } from "virtual:canon-summary";
import type { TargetRow } from "./model.ts";
import { fullScene, PACKAGE_BOXES, ROWS_FOLDER } from "./page-scene.ts";
import { type BoxFile, boxPath, BOXES_PER_FILE, findRecord, POINTS_FILE, type PointsFile, type RecordEntry, type RecordFile, type RelationFile, relationPath, type RowFile, rowPath, ROWS_PER_FILE, type SiteSummary, storedPath, textOfStored } from "./site-files.ts";
import type { Scene, SceneTarget } from "./stack.ts";

/** The time limit of one read, in milliseconds. */
const READ_LIMIT_MS = 20_000;

/** The facts of all records. The build makes them, so the type of the module is `SiteSummary`. */
export const summary: SiteSummary = built as SiteSummary;

/** The reads by their paths. */
const reads = new Map<string, Promise<unknown>>();

/** The files of rows that the page has, by their paths. */
const rowFiles = new Map<string, RowFile>();

/** This function reads a file of the site from its store and parses it. It throws when the site gives no file. */
async function fetchFile(path: string): Promise<unknown> {
  const stored = storedPath(path, summary.store);
  const answer = await fetch(`${import.meta.env.BASE_URL}${stored}`, { signal: AbortSignal.timeout(READ_LIMIT_MS) });
  if (!answer.ok) throw new Error(`The site gave the status ${String(answer.status)} for the file ${stored}.`);
  return JSON.parse(await textOfStored(new Uint8Array(await answer.arrayBuffer())));
}

/** This function gives the content of a data file. The build writes each file, so the type comes from `site-files.ts`. */
function readFile<T>(path: string): Promise<T> {
  let read = reads.get(path);
  if (read === undefined) {
    read = fetchFile(path);
    reads.set(path, read);
    read.catch(() => reads.delete(path));
  }
  return read as Promise<T>;
}

/** This function gives the record of a link, or `undefined` when the map has no such record. */
export function recordEntryOf(linked: string): Promise<RecordEntry | undefined> {
  return findRecord(linked, summary.recordFiles, (path) => readFile<RecordFile>(path));
}

/** This function gives the points of the build. */
export function readPoints(): Promise<PointsFile> {
  return readFile<PointsFile>(POINTS_FILE);
}

/** This function reads the boxes of the packages and gives the full scene of the 3D map (roadmap C115). */
export async function readScene(): Promise<Scene> {
  const { folder, count } = PACKAGE_BOXES;
  const paths = Array.from({ length: Math.ceil(count / BOXES_PER_FILE) }, (_, part) => boxPath(folder, part * BOXES_PER_FILE));
  return fullScene((await Promise.all(paths.map((path) => readFile<BoxFile>(path)))).flat());
}

/** This function gives the file with the relation at the place `at` of the other relations of a long group. */
export function readRelations(folder: string, at: number): Promise<RelationFile> {
  return readFile<RelationFile>(relationPath(folder, at));
}

/** This function reads the files with the rows of the targets. After it, `rowsAt` gives the rows at once. */
export async function readRows(targets: readonly SceneTarget[]): Promise<void> {
  const paths = new Set(targets.map((target) => rowPath(ROWS_FOLDER, target.at)));
  await Promise.all([...paths].map(async (path) => rowFiles.set(path, await readFile<RowFile>(path))));
}

/** This function gives the rows of the targets, or `undefined` when the page does not have each file. */
export function rowsAt(targets: readonly SceneTarget[]): TargetRow[] | undefined {
  const rows: TargetRow[] = [];
  for (const { at } of targets) {
    const row = rowFiles.get(rowPath(ROWS_FOLDER, at))?.[at % ROWS_PER_FILE];
    if (row === undefined) return undefined;
    rows.push(row);
  }
  return rows;
}
