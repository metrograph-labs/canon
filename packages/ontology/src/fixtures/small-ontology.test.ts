// The tests of the small copy. It has each record of the repository, and the count of its rows does not grow with the
// daily reads. So the time of each test of a command stays the same when the fact sets grow.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { checkOntology } from "../check.ts";
import { findRoot } from "../cli.ts";
import { FACT_SET_KIND, factHashOf, type FactRow, readFactRows } from "../fact-sets.ts";
import { ONTOLOGY_FOLDER, pathOfId } from "../ids.ts";
import { readOntology } from "../load.ts";
import { targetsOf } from "../targets.ts";
import type { EntityRecord, Ontology } from "../types.ts";
import { recordText } from "../write.ts";
import { FIXTURE_PROPOSAL, FIXTURE_ROWS, proposalOntology, readSmallOntology } from "./small-ontology.ts";

const root = findRoot(import.meta.dirname) ?? ".";
const folders: string[] = [];
afterAll(() => {
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
});

/** This function keeps the path of a new folder, and removes the folder after the tests. */
function kept(folder: string): string {
  folders.push(folder);
  return folder;
}

/** The count of the rows of each fact set of an ontology. */
function rowCounts(ontology: Ontology): Readonly<Record<string, number>> {
  return Object.fromEntries(ontology.records.filter(({ record }) => record.kind === FACT_SET_KIND).map(({ record }) => [record.id, (record.attrs["rows"] as readonly unknown[]).length]));
}

const whole = readOntology(root);
const small = readSmallOntology(root);

describe("the small copy of the ontology", () => {
  it("has each record of the repository, and at most 40 rows in each fact set", () => {
    const ids = (ontology: Ontology): readonly string[] => ontology.records.map(({ record }) => record.id).sort();
    expect(ids(small)).toEqual(ids(whole));
    expect(Object.values(rowCounts(small)).every((count) => count <= FIXTURE_ROWS)).toBe(true);
  });

  it("agrees with the grammar", () => {
    expect(checkOntology(small)).toEqual([]);
  });

  it("stays the same when a fact set grows", () => {
    const full = small.records.find(({ record }) => rowCounts(small)[record.id] === FIXTURE_ROWS)?.record;
    if (full === undefined) throw new Error(`No fact set has ${String(FIXTURE_ROWS)} rows.`);
    const folder = kept(proposalOntology(root, "canon-grown"));
    const write = (record: EntityRecord): void => writeFileSync(join(folder, pathOfId(record.id)), recordText(record));
    mkdirSync(join(folder, ONTOLOGY_FOLDER, FACT_SET_KIND));
    write(full);
    const before = readSmallOntology(folder);
    // Each new row has a key of its own, after the keys of the first rows
    const rows = full.attrs["rows"] as readonly FactRow[];
    const next = { ...full, attrs: { ...full.attrs, rows: [...rows, ...rows.map((row) => ({ ...row, key: `zz.${row.key}` }))] } };
    const read = readFactRows(next);
    if (typeof read === "string") throw new Error(read);
    write({ ...next, attrs: { ...next.attrs, sha256: factHashOf(read) } });
    expect(rowCounts(readOntology(folder))[full.id]).toBe(2 * FIXTURE_ROWS);
    expect(readSmallOntology(folder)).toEqual(before);
  });
});

describe("the ontology of one proposal", () => {
  it("agrees with the grammar and gives one claimable target", () => {
    const ontology = readOntology(kept(proposalOntology(root, "canon-one")));
    expect(checkOntology(ontology)).toEqual([]);
    expect(ontology.records.map(({ record }) => record.id)).toEqual([FIXTURE_PROPOSAL.id]);
    expect(targetsOf(ontology).map((target) => target.attrs.claimable)).toEqual([true]);
  });
});
