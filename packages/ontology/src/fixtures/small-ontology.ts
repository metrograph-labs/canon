// A small copy of the ontology for the tests of the commands. It has each record of this repository, but a fact set keeps
// only its first rows. So the CPU time of a test does not grow with the rows that the daily reads add.
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { FACT_SET_KIND, factHashOf, type FactRow, readFactRows } from "../fact-sets.ts";
import { GRAMMAR_FILE, ONTOLOGY_FOLDER, RECORD_SCHEMA_FILE } from "../ids.ts";
import type { EntityRecord } from "../types.ts";
import { recordText } from "../write.ts";

/** The most rows of a fact set in the copy. */
export const FIXTURE_ROWS = 40;

/** This function copies the ontology of `root` to a new temporary folder, with a limit on the rows of each fact set. */
export function smallOntology(root: string, name: string): string {
  const copy = mkdtempSync(join(tmpdir(), `${name}-`));
  for (const file of [GRAMMAR_FILE, RECORD_SCHEMA_FILE]) {
    mkdirSync(dirname(join(copy, file)), { recursive: true });
    cpSync(join(root, file), join(copy, file));
  }
  const facts = join(root, ONTOLOGY_FOLDER, FACT_SET_KIND);
  cpSync(join(root, ONTOLOGY_FOLDER), join(copy, ONTOLOGY_FOLDER), { recursive: true, filter: (source) => source !== facts });
  mkdirSync(join(copy, ONTOLOGY_FOLDER, FACT_SET_KIND), { recursive: true });
  for (const file of readdirSync(facts)) {
    const record = JSON.parse(readFileSync(join(facts, file), "utf8")) as EntityRecord;
    const read = readFactRows(record);
    if (typeof read === "string") throw new Error(`${file}: ${read}`);
    const rows: readonly FactRow[] = read.slice(0, FIXTURE_ROWS);
    const small = { ...record, attrs: { ...record.attrs, rows: (record.attrs["rows"] as readonly unknown[]).slice(0, FIXTURE_ROWS), sha256: factHashOf(rows) } };
    writeFileSync(join(copy, ONTOLOGY_FOLDER, FACT_SET_KIND, file), recordText(small as EntityRecord));
  }
  return copy;
}
