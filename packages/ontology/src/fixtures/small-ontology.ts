// A small copy of the ontology for the tests of the commands. It has each record of this repository, but a fact set keeps
// only its first rows. So the CPU time of a test does not grow with the rows that the daily reads add.
//
// The entry `./fixtures` gives these functions to the tests of the other packages of this repository. The package on npm
// has no such entry: `publishConfig.exports` leaves it out.
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { FACT_SET_KIND, factHashOf, type FactRow, readFactRows } from "../fact-sets.ts";
import { GRAMMAR_FILE, ONTOLOGY_FOLDER, pathOfId, RECORD_SCHEMA_FILE } from "../ids.ts";
import { readOntology } from "../load.ts";
import type { EntityRecord, Ontology } from "../types.ts";
import { recordText } from "../write.ts";

/** The most rows of a fact set in the copy. */
export const FIXTURE_ROWS = 40;

/** This function makes a new temporary folder with the grammar and the schema of `root`, and with no record. */
function emptyOntology(root: string, name: string): string {
  const copy = mkdtempSync(join(tmpdir(), `${name}-`));
  for (const file of [GRAMMAR_FILE, RECORD_SCHEMA_FILE]) {
    mkdirSync(dirname(join(copy, file)), { recursive: true });
    cpSync(join(root, file), join(copy, file));
  }
  return copy;
}

/** This function copies the ontology of `root` to a new temporary folder, with a limit on the rows of each fact set. */
export function smallOntology(root: string, name: string): string {
  const copy = emptyOntology(root, name);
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

/** This function gives the ontology of `root` with a limit on the rows of each fact set, and leaves no folder. */
export function readSmallOntology(root: string): Ontology {
  const copy = smallOntology(root, "canon-small");
  try {
    return readOntology(copy);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}

/** The one record of `proposalOntology`. It gives one claimable target. */
export const FIXTURE_PROPOSAL: EntityRecord = {
  id: "proposal.octocat.weighted-quantile",
  kind: "proposal",
  attrs: {
    title: "A weighted quantile",
    home: "metrograph-labs/canon",
    size: "S",
    acceptance: { text: "The ontology has a weighted quantile.", checks: ["A test compares it with repeated values."] },
    why: "Two repositories calculate a weighted median.",
    proposer: "Octocat",
  },
};

/** This function writes an ontology with the grammar of `root` and one proposal to a new temporary folder. */
export function proposalOntology(root: string, name: string): string {
  const copy = emptyOntology(root, name);
  const file = join(copy, pathOfId(FIXTURE_PROPOSAL.id));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, recordText(FIXTURE_PROPOSAL));
  return copy;
}
