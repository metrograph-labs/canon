// The read of the grammar and of each record file from the folders of a repository, and the stamp of these files.
import { readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { findFiles, toPosix } from "@mark1russell7/files";
import { createSha256 } from "@mark1russell7/rigor-generators";
import { isDerivedTarget } from "./grammar.ts";
import { GRAMMAR_FILE, ONTOLOGY_FOLDER, RECORD_SCHEMA_FILE } from "./ids.ts";
import type { EntityRecord, Grammar, JsonSchema, LoadedRecord, Ontology } from "./types.ts";

/** This error tells that a file of the ontology is not valid JSON. The check gives each other problem as a `Problem`. */
export class OntologyReadError extends Error {
  /** The path of the file, relative to the root. */
  readonly path: string;

  constructor(path: string, message: string) {
    super(`${path}: ${message}`);
    this.name = "OntologyReadError";
    this.path = path;
  }
}

/** This function reads a JSON file. It throws an `OntologyReadError` with the relative path when the text is not JSON. */
function readJson(root: string, path: string): unknown {
  const text = readFileSync(join(root, path), "utf8");
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new OntologyReadError(path, error instanceof Error ? error.message : String(error));
  }
}

/** This function gives the full path of each record file of the repository at `root`, in sorted order. */
function recordFiles(root: string): readonly string[] {
  return findFiles({ root, include: [`${ONTOLOGY_FOLDER}/**/*.json`] });
}

/** The state of the files of an ontology at one time. */
export interface OntologyStamp {
  /** This hash changes when a file is new, goes away or changes. */
  readonly text: string;
  /** The time of the last change of a file, in milliseconds since 1970. */
  readonly changedMs: number;
}

/**
 * This function gives the stamp of the files that `readOntology` reads. The stamp has the path, the size, the inode and
 * the times of each file. The function reads no contents. Two equal stamps tell that no file changed between them. A
 * change at the same clock tick as the stamp can stay hidden. Thus, do not keep a stamp whose `changedMs` is very near
 * to the time of the call.
 */
export function ontologyStamp(root: string): OntologyStamp {
  // A hash, and not a text with a line of each file: the reader keeps the stamp, and compares it at each call
  const hash = createSha256();
  const bytes = new TextEncoder();
  let changedMs = 0;
  for (const file of [join(root, GRAMMAR_FILE), join(root, RECORD_SCHEMA_FILE), ...recordFiles(root)]) {
    const { size, ino, mtimeNs, ctimeNs } = statSync(file, { bigint: true });
    hash.update(bytes.encode(`${file} ${String(size)} ${String(ino)} ${String(mtimeNs)} ${String(ctimeNs)}\n`));
    changedMs = Math.max(changedMs, Number(ctimeNs / 1_000_000n));
  }
  return { text: hash.digest(), changedMs };
}

/**
 * The least age of the last change of a file before a reader keeps its contents, in milliseconds. Two changes in one
 * tick of the file clock give the same stamp, so a reader does not keep a file that changed immediately before.
 */
export const SETTLE_MS = 100;

/** One read of a reader of an ontology. */
export interface OntologyRead {
  /** The ontology. While no file changes, each read gives the same object. */
  readonly ontology: Ontology;
  /** The count of the files whose contents this read got: the new files, the changed files and the files with a very new change. */
  readonly filesRead: number;
}

/** The contents of one file that a reader keeps, with the stamp of the file. */
interface KeptFile {
  readonly stamp: string;
  readonly loaded: LoadedRecord;
}

/** This function gives the stamp of one file from its size, its inode and its times, and the time of its last change. */
function fileStamp(file: string): { readonly text: string; readonly changedMs: number } {
  const { size, ino, mtimeNs, ctimeNs } = statSync(file, { bigint: true });
  return { text: `${String(size)} ${String(ino)} ${String(mtimeNs)} ${String(ctimeNs)}`, changedMs: Number(ctimeNs / 1_000_000n) };
}

/**
 * This function makes a reader of the ontology at `root`. The first read gets the contents of each file. Each later read
 * looks at the size, the inode and the times of each file, and gets only the contents of the files that changed. So a
 * change of one record costs the read of one file, and not of all files. A broken file gives an `OntologyReadError`,
 * and the reader keeps the other files.
 */
export function ontologyReader(root: string): () => OntologyRead {
  let kept = new Map<string, KeptFile>();
  let last: { readonly ontology: Ontology; readonly settled: boolean } | undefined;
  return () => {
    let filesRead = 0;
    let settled = true;
    const next = new Map<string, KeptFile>();
    const load = (path: string): unknown => {
      // The stamp comes before the read: a change during the read gives another stamp at the next read
      const now = Date.now();
      const { text, changedMs } = fileStamp(join(root, path));
      const old = kept.get(path);
      if (old?.stamp === text) {
        next.set(path, old);
        return old.loaded.record;
      }
      const record = readJson(root, path);
      filesRead += 1;
      if (changedMs + SETTLE_MS <= now) next.set(path, { stamp: text, loaded: { path, record: record as EntityRecord } });
      else settled = false;
      return record;
    };
    try {
      const grammar = load(GRAMMAR_FILE) as Grammar;
      const recordSchema = load(RECORD_SCHEMA_FILE) as JsonSchema;
      const records = recordFiles(root).map((file): LoadedRecord => {
        const path = toPosix(relative(root, file));
        const record = load(path) as EntityRecord;
        return next.get(path)?.loaded ?? { path, record };
      });
      // The same files with the same stamps give the same object, so a reader of the targets keeps its query too
      if (last?.settled !== true || filesRead > 0 || next.size !== kept.size) last = { ontology: { grammar, recordSchema, records }, settled };
      kept = next;
      return { ontology: last.ontology, filesRead };
    } catch (error) {
      last = undefined;
      kept = new Map([...kept, ...next]);
      throw error;
    }
  };
}

/** The options of `readOntology`. */
export interface ReadOntologyOptions {
  /**
   * With `false`, the ontology has no target that the target query wrote. The query and the hash of its source do not
   * use these records, so a reader of only the targets needs no memory for them. The default is `true`.
   */
  readonly derivedTargets?: boolean;
  /**
   * With `derivedTargets: false`, the read starts this function with the path of each file that it leaves out. The write
   * of the target files needs the path of an old file, and not its record.
   */
  readonly onDerivedTarget?: (path: string) => void;
}

/**
 * This function reads the grammar, the schema of a record file and each record file of the repository at `root`. The
 * record files are each `.json` file under the folder `ontology`, in sorted order. The function does not check them:
 * `checkOntology` does that.
 */
export function readOntology(root: string, { derivedTargets = true, onDerivedTarget }: ReadOntologyOptions = {}): Ontology {
  const grammar = readJson(root, GRAMMAR_FILE) as Grammar;
  const recordSchema = readJson(root, RECORD_SCHEMA_FILE) as JsonSchema;
  const records: LoadedRecord[] = [];
  for (const file of recordFiles(root)) {
    const path = toPosix(relative(root, file));
    const record = readJson(root, path) as EntityRecord;
    if (derivedTargets || !isDerivedTarget(record)) records.push({ path, record });
    else onDerivedTarget?.(path);
  }
  return { grammar, recordSchema, records };
}
