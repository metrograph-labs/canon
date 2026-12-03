// The read of the grammar and of each record file from the folders of a repository.
import { readFileSync } from "node:fs";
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

/**
 * This function reads the grammar, the schema of a record file and each record file of the repository at `root`. The
 * record files are each `.json` file under the folder `ontology`, in sorted order. The function does not check them:
 * `checkOntology` does that.
 */
export function readOntology(root: string): Ontology {
  const grammar = readJson(root, GRAMMAR_FILE) as Grammar;
  const recordSchema = readJson(root, RECORD_SCHEMA_FILE) as JsonSchema;
  const files = findFiles({ root, include: [`${ONTOLOGY_FOLDER}/**/*.json`] });
  const records: LoadedRecord[] = files.map((file) => {
    const path = toPosix(relative(root, file));
    return { path, record: readJson(root, path) as EntityRecord };
  });
  return { grammar, recordSchema, records };
}
