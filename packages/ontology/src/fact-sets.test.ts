import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { canonicalHash, sha256Hex } from "@mark1russell7/rigor-generators";
import { app, type Expr, lit, rec, ref, serialize } from "@mark1russell7/vex";
import { afterAll, describe, expect, it } from "vitest";
import { checkOntology } from "./check.ts";
import { findRoot } from "./cli.ts";
import { FACT_ROWS_LIMIT, type FactField, type FactSet, readFactRows, readFacts, readFactSet, readOntologyWithFacts } from "./fact-sets.ts";
import { pathOfId } from "./ids.ts";
import { readOntology } from "./load.ts";
import { kindTargetsOf, ONTOLOGY_REPOSITORY } from "./targets.ts";
import { programHashOf } from "./trials.ts";
import type { EntityRecord, FactRead, FactRow, Ontology } from "./types.ts";

const root = findRoot(import.meta.dirname) ?? ".";
const base = readOntology(root);
const encoder = new TextEncoder();

const FIELDS: readonly FactField[] = [
  { name: "name", type: "text" },
  { name: "size", type: "number" },
  { name: "exported", type: "boolean" },
  { name: "tags", type: "texts" },
];

/** This function gives the text of the rows of `lines`, one row on each line, with a line feed at the end. */
function fileOf(...lines: readonly string[]): string {
  return lines.map((line) => `${line}\n`).join("");
}

/** The text of a valid file of three rows. The name of the third row has a character of two bytes. */
const TEXT = fileOf('["acme.rigor.mean","mean",12,true,["math"]]', '["acme.rigor.median","median",3,false,[]]', '["acme.text.cafe","café",40,true,["text","utf"]]');

/** The rows of `TEXT`. */
const ROWS: readonly FactRow[] = [
  { key: "acme.rigor.mean", fields: { name: "mean", size: 12, exported: true, tags: ["math"] } },
  { key: "acme.rigor.median", fields: { name: "median", size: 3, exported: false, tags: [] } },
  { key: "acme.text.cafe", fields: { name: "café", size: 40, exported: true, tags: ["text", "utf"] } },
];

/** This function gives the fact set that tells the facts of the text `text`, with `more` in place of some of them. */
function setOf(text: string, more: Partial<FactSet> = {}): FactSet {
  const bytes = encoder.encode(text);
  const rows = text.split(String.fromCharCode(10)).filter((line) => line !== "").length;
  return { id: "fact-set.functions", fields: FIELDS, rows, bytes: bytes.length, sha256: sha256Hex(bytes), ...more };
}

/** This function gives the bytes of a text in chunks that end at the offsets `cuts`. */
async function* chunksOf(text: string | Uint8Array, cuts: readonly number[] = []): AsyncGenerator<Uint8Array> {
  const bytes = typeof text === "string" ? encoder.encode(text) : text;
  let start = 0;
  for (const cut of [...cuts, bytes.length]) {
    yield bytes.slice(start, cut);
    start = cut;
  }
}

describe("readFactRows", () => {
  it("reads the same rows for each cut of the bytes into two chunks, and for chunks of one byte", async () => {
    const length = encoder.encode(TEXT).length;
    for (let cut = 0; cut <= length; cut += 1) {
      expect(await readFactRows(setOf(TEXT), chunksOf(TEXT, [cut]))).toEqual({ ok: true, rows: ROWS });
    }
    const bytes = Array.from({ length: length - 1 }, (_, index) => index + 1);
    expect(await readFactRows(setOf(TEXT), chunksOf(TEXT, bytes))).toEqual({ ok: true, rows: ROWS });
  });

  it("gives the reason of each line that is not a valid row, with the number of the line", async () => {
    const cases: readonly (readonly [string, string])[] = [
      [fileOf('["a","n",1,true,[]]', "{"), "Line 2: The line is not JSON."],
      [fileOf('["a","n",1,true]'), "Line 1: The line is not a JSON array of the key and 4 values."],
      [fileOf('["a", "n",1,true,[]]'), "Line 1: The line is not in the canonical form"],
      [fileOf('["a","n",1.0,true,[]]'), "Line 1: The line is not in the canonical form"],
      [fileOf('["A","n",1,true,[]]'), 'Line 1: The key "A" is not one or more parts'],
      [fileOf('["a..b","n",1,true,[]]'), "Line 1: The key"],
      [fileOf('["b","n",1,true,[]]', '["a","n",1,true,[]]'), "Line 2: The key a does not come after the key b."],
      [fileOf('["a","n",1,true,[]]', '["a","n",1,true,[]]'), "Line 2: The key a does not come after the key a."],
      [fileOf('["a","n","1",true,[]]'), "Line 1: The value of the field size is not of the type number."],
      [fileOf('["a","n",1,"true",[]]'), "Line 1: The value of the field exported is not of the type boolean."],
      [fileOf('["a","n",1,true,[1]]'), "Line 1: The value of the field tags is not of the type texts."],
      [fileOf('["a","n",1,true,{}]'), "Line 1: The value of the field tags is not of the type texts."],
      ['["a","n",1,true,[]]', "The file does not end with a line feed."],
    ];
    for (const [text, reason] of cases) {
      const read = await readFactRows(setOf(text, { rows: 2 }), chunksOf(text));
      expect(read.ok ? "" : read.reason, text).toContain(reason);
    }
  });

  it("gives a failed read for a line that is not UTF-8", async () => {
    const bytes = new Uint8Array([...encoder.encode('["a","n",1,true,["'), 0xff, ...encoder.encode(']]'), 10]);
    const set = { ...setOf(""), rows: 1, bytes: bytes.length, sha256: sha256Hex(bytes) };
    expect(await readFactRows(set, chunksOf(bytes))).toEqual({ ok: false, reason: "Line 1: the line is not UTF-8." });
  });

  it("compares the count, the size and the hash of the file with the record", async () => {
    const reasonOf = async (more: Partial<FactSet>): Promise<string> => {
      const read = await readFactRows(setOf(TEXT, more), chunksOf(TEXT));
      return read.ok ? "" : read.reason;
    };
    expect(await reasonOf({ rows: 2 })).toBe("The file has more than the 2 rows of its record.");
    expect(await reasonOf({ rows: 4 })).toBe("The file has 3 rows, and its record tells 4.");
    expect(await reasonOf({ bytes: 10 })).toBe("The file has more than the 10 bytes of its record.");
    expect(await reasonOf({ bytes: 1000 })).toMatch(/^The file has \d+ bytes, and its record tells 1000\.$/u);
    expect(await reasonOf({ sha256: "0".repeat(64) })).toMatch(/^The SHA-256 of the file is [0-9a-f]{64}, and its record tells 0{64}\.$/u);
    expect(await reasonOf({ rows: FACT_ROWS_LIMIT + 1 })).toContain("A fact set has at most");
  });

  it("stops the read at the first chunk past the size of the record", async () => {
    let pulled = 0;
    // Each chunk has 16 bytes and no line feed, so only the size stops the read: the fifth chunk passes 64 bytes.
    async function* endless(): AsyncGenerator<Uint8Array> {
      for (;;) {
        pulled += 1;
        yield encoder.encode(" ".repeat(16));
      }
    }
    const read = await readFactRows(setOf(TEXT, { rows: 1000, bytes: 64 }), endless());
    expect(read).toEqual({ ok: false, reason: "The file has more than the 64 bytes of its record." });
    expect(pulled).toBe(5);
  });
});

describe("readFacts", () => {
  const folder = mkdtempSync(join(tmpdir(), "canon-facts-"));
  afterAll(() => {
    rmSync(folder, { recursive: true, force: true });
  });
  mkdirSync(join(folder, "facts"));
  writeFileSync(join(folder, "facts", "functions.jsonl"), TEXT);
  writeFileSync(join(folder, "facts", "orphan.jsonl"), TEXT);
  const set = setOf(TEXT);
  const record = (id: string, attrs: Readonly<Record<string, unknown>> = {}): EntityRecord => ({
    id,
    kind: "fact-set",
    attrs: { title: "Functions", fields: set.fields, rows: set.rows, bytes: set.bytes, sha256: set.sha256, ...attrs },
  });

  it("reads each live set, and gives a failed read for a file with no record and for a missing file", async () => {
    const records = [record("fact-set.functions"), record("fact-set.missing"), { ...record("fact-set.retired"), envelope: { superseded_by: "fact-set.functions" } }];
    const reads = await readFacts(folder, records.map((one) => ({ path: pathOfId(one.id), record: one })));
    expect(reads.get("fact-set.functions")).toEqual({ ok: true, rows: ROWS });
    expect(reads.get("fact-set.missing")).toMatchObject({ ok: false, reason: expect.stringContaining("The file cannot be read") as unknown });
    expect(reads.get("fact-set.orphan")).toEqual({ ok: false, reason: "No live record fact-set.orphan tells the facts of this file." });
    expect(reads.has("fact-set.retired")).toBe(false);
  });

  it("gives a failed read for a record that is not valid", async () => {
    const twice = record("fact-set.functions", { fields: [FIELDS[0], FIELDS[0]] });
    expect(await readFactSet(folder, twice)).toEqual({ ok: false, reason: "The record of the fact set is not valid, so its rows are not read." });
    expect(await readFactSet(folder, record("fact-set.functions", { rows: "3" }))).toMatchObject({ ok: false });
  });

  // A link needs a right that Windows does not give to each user. The CI on Linux runs this case.
  const linked = ((): boolean => {
    try {
      symlinkSync(join(folder, "facts", "functions.jsonl"), join(folder, "facts", "link.jsonl"));
      return true;
    } catch {
      return false;
    }
  })();
  it.runIf(linked)("gives no rows of a link, as the file can come from a pull request", async () => {
    expect(await readFactSet(folder, record("fact-set.link"))).toEqual({ ok: false, reason: "The file is not a regular file of the folder facts. A link gives no rows." });
  });

  it("reads the ontology of the repository with a read of each of its fact sets", async () => {
    const ontology = await readOntologyWithFacts(root);
    expect(ontology.records.length).toBe(base.records.length);
    expect([...(ontology.facts ?? new Map<string, FactRead>()).values()].every((read) => read.ok)).toBe(true);
  });
});

/** This function gives the JSON text of a program. */
function programText(expr: Expr): string {
  const text = serialize(expr);
  if (!text.ok) throw new Error("The test program has no JSON text.");
  return text.value;
}

const name = ref(["attrs", "name"]);

/** A program that gives a target at each exported function of 10 or more lines, and a text at a function of 40 lines. */
const PROGRAM = app(
  "if",
  app("eq", ref(["attrs", "size"]), lit(40)),
  lit("not a target"),
  app(
    "if",
    app("and", ref(["attrs", "exported"]), app("gte", ref(["attrs", "size"]), lit(10))),
    rec({
      title: app("concat", lit("Split the function "), name),
      home: lit(ONTOLOGY_REPOSITORY),
      size: lit("S"),
      acceptance: rec({ text: app("concat", lit("The function has fewer than 10 lines: "), name), checks: lit(["pnpm test"]) }),
      why: lit("A short function is easier to test."),
    }),
    lit(false),
  ),
);

const SOURCE: EntityRecord = {
  id: "source.codeatlas",
  kind: "source",
  attrs: { title: "The duplication atlas of codeatlas", url: "https://metrograph-labs.github.io/codeatlas/", version: "codeatlas/1", license: "MIT" },
};
const SET: EntityRecord = {
  id: "fact-set.functions",
  kind: "fact-set",
  attrs: { title: "The functions of the atlas", fields: FIELDS, rows: 3, bytes: 3, sha256: "0".repeat(64) },
  envelope: { source_ids: ["source.codeatlas"] },
};

/** A target kind of Octocat that reads the fact set of `SET`. A value `undefined` in `more` removes the field. */
function factKind(more: Readonly<Record<string, unknown>> = {}): EntityRecord {
  const attrs = { title: "Split each long function", facts: "fact-set.functions", why: "Short functions are easier to test.", proposer: "Octocat", program: programText(PROGRAM), ...more };
  return { id: "target-kind.octocat.short-functions", kind: "target-kind", attrs: Object.fromEntries(Object.entries(attrs).filter(([, value]) => value !== undefined)) };
}

/** This function gives an ontology with the grammar of the repository, the records `records` and the reads `facts`. */
function ontologyOf(records: readonly EntityRecord[], facts?: ReadonlyMap<string, FactRead>): Ontology {
  return { ...base, records: records.map((record) => ({ path: pathOfId(record.id), record })), ...(facts === undefined ? {} : { facts }) };
}

const READ = new Map<string, FactRead>([["fact-set.functions", { ok: true, rows: ROWS }]]);

describe("target kinds over a fact set", () => {
  it("evaluates the program at each row, with the key of the row at the end of the id of its target", () => {
    const { targets, failures } = kindTargetsOf(ontologyOf([SOURCE, SET, factKind()], READ), { ignoreTrials: true });
    expect(targets.map((target) => target.id)).toEqual(["target.kind.octocat.short-functions.acme.rigor.mean"]);
    expect(targets[0]?.attrs).toMatchObject({ title: "Split the function mean", gap: "kind", target_kind: "target-kind.octocat.short-functions", proposer: "Octocat" });
    expect(targets[0]?.edges.map((edge) => edge.to)).toEqual(["fact-set.functions", "target-kind.octocat.short-functions"]);
    expect(failures).toEqual([{ kind: "target-kind.octocat.short-functions", subject: "fact-set.functions#acme.text.cafe", reason: "The program gives a value that is not false and not a record." }]);
  });

  it("gives a failure of the whole kind when it cannot read the rows of its set", () => {
    const reasonOf = (records: readonly EntityRecord[], facts?: ReadonlyMap<string, FactRead>): string | undefined =>
      kindTargetsOf(ontologyOf(records, facts), { ignoreTrials: true }).failures[0]?.reason;
    expect(reasonOf([SOURCE, SET, factKind()])).toBe("The rows of the fact set fact-set.functions are not read. Read the ontology with readOntologyWithFacts.");
    const failed = new Map<string, FactRead>([["fact-set.functions", { ok: false, reason: "Line 1: The line is not JSON." }]]);
    expect(reasonOf([SOURCE, SET, factKind()], failed)).toBe("The fact set fact-set.functions has no valid rows: Line 1: The line is not JSON.");
    expect(reasonOf([SOURCE, factKind()], READ)).toBe("The fact set fact-set.functions is not a live record of kind fact-set.");
    expect(reasonOf([SOURCE, SET, factKind({ subject: "function" })], READ)).toBe("A target kind has a subject or a fact set, not the two.");
  });

  it("keeps the program hash of a kind of a subject, and hashes the fact set and the program of a kind of a fact set", () => {
    const program = JSON.parse(programText(PROGRAM)) as unknown;
    expect(programHashOf(factKind({ facts: undefined, subject: "function" }))).toBe(canonicalHash({ subject: "function", program }));
    expect(programHashOf(factKind())).toBe(canonicalHash({ facts: "fact-set.functions", program }));
  });
});

describe("the check of the fact sets", () => {
  const messagesOf = (records: readonly EntityRecord[], facts?: ReadonlyMap<string, FactRead>): readonly string[] =>
    checkOntology(ontologyOf(records, facts)).map((problem) => `${problem.path}: ${problem.message}`);
  const kindPath = pathOfId("target-kind.octocat.short-functions");

  it("finds no problem in a valid set and a kind that reads it", () => {
    expect(messagesOf([SOURCE, SET, factKind()], READ)).toEqual([]);
  });

  it("finds a kind with no subject and no set, a kind with the two, and a kind of a missing set", () => {
    const both = `${kindPath}: A target kind has the field subject or the field facts, not the two.`;
    expect(messagesOf([SOURCE, SET, factKind({ facts: undefined })], READ)).toContain(both);
    expect(messagesOf([SOURCE, SET, factKind({ subject: "function" })], READ)).toContain(both);
    expect(messagesOf([SOURCE, factKind()], READ)).toContain(`${kindPath}: The fact set fact-set.functions is not a live record of kind fact-set.`);
  });

  it("finds two fields with one name, a set with no source and each failed read, at the path of its file", () => {
    const twice: EntityRecord = { ...SET, attrs: { ...SET.attrs, fields: [FIELDS[0], FIELDS[0]] } };
    expect(messagesOf([SOURCE, twice], READ)).toContain(`${pathOfId(SET.id)}: Two fields of the fact set have one name.`);
    const unsourced: EntityRecord = { id: SET.id, kind: SET.kind, attrs: SET.attrs };
    expect(messagesOf([unsourced], READ)).toContain(`${pathOfId(SET.id)}: The envelope of a fact set names its sources in source_ids.`);
    const failed = new Map<string, FactRead>([["fact-set.functions", { ok: false, reason: "The file does not end with a line feed." }]]);
    expect(messagesOf([SOURCE, SET], failed)).toContain("facts/functions.jsonl: The file does not end with a line feed.");
  });
});
