// The read of the grammar and of each record file from the folders of a repository, and the stamp of these files.
import { readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { findFiles, toPosix } from "@mark1russell7/files";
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
  /** This text changes when a file is new, goes away or changes. */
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
  const lines: string[] = [];
  let changedMs = 0;
  for (const file of [join(root, GRAMMAR_FILE), join(root, RECORD_SCHEMA_FILE), ...recordFiles(root)]) {
    const { size, ino, mtimeNs, ctimeNs } = statSync(file, { bigint: true });
    lines.push(`${file} ${String(size)} ${String(ino)} ${String(mtimeNs)} ${String(ctimeNs)}`);
    changedMs = Math.max(changedMs, Number(ctimeNs / 1_000_000n));
  }
  return { text: lines.join("\n"), changedMs };
}

/**
 * This function reads the grammar, the schema of a record file and each record file of the repository at `root`. The
 * record files are each `.json` file under the folder `ontology`, in sorted order. The function does not check them:
 * `checkOntology` does that.
 */
export function readOntology(root: string): Ontology {
  const grammar = readJson(root, GRAMMAR_FILE) as Grammar;
  const recordSchema = readJson(root, RECORD_SCHEMA_FILE) as JsonSchema;
  const records: LoadedRecord[] = recordFiles(root).map((file) => {
    const path = toPosix(relative(root, file));
    return { path, record: readJson(root, path) as EntityRecord };
  });
  return { grammar, recordSchema, records };
}
