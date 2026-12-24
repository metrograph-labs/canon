// The gates of the data of the repository: the records agree with the grammar, the target files agree with the target
// query, each claim has a result record, and no text names an item of a roadmap. CI starts these tests on each pull request.
import { rmSync } from "node:fs";
import { createPrinter } from "@mark1russell7/text/print";
import { afterAll, describe, expect, it } from "vitest";
import { checkOntology } from "./check.ts";
import { findRoot, runCli } from "./cli.ts";
import { readOntology } from "./load.ts";
import { claimFails, resultClaimsOf } from "./results.ts";
import { smallOntology } from "./fixtures/small-ontology.ts";
import { targetsOf } from "./targets.ts";

const root = findRoot(import.meta.dirname) ?? ".";

/**
 * The forms of the id of a roadmap item in a text: "(MD1)", "(AL-200)", "(10-25)", "Planned as item MD1" and "the
 * program S7 of". An id means nothing outside its repository, so no record of canon has one.
 */
const ROADMAP_ID = / \((?:[A-Z]{1,3}-?[0-9]{1,4}|[0-9]{1,2}-[0-9]{1,2})\)|\bPlanned as item [A-Z]+[0-9]+\b|\bthe program [A-Z]+[0-9]+ of\b/;
const ontology = readOntology(root);
/** The time limit of a gate of the data. It reads each row of the repository, so its time grows with the daily reads. */
const WHOLE_MS = 20_000;
// A copy with few rows in each fact set, for a test of a command and not of the data. The tests of the data read each row
// one time, and the tests of the commands do not read them again.
const small = smallOntology(root, "canon-data");
afterAll(() => rmSync(small, { recursive: true, force: true }));

/** This function gives each text of a value, at any depth. */
function textsOf(value: unknown): readonly string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(textsOf);
  if (typeof value === "object" && value !== null) return Object.values(value).flatMap(textsOf);
  return [];
}

/** This function runs the command line on the small copy, and gives the exit code and the output. */
async function run(...args: readonly string[]): Promise<{ readonly code: number; readonly out: string }> {
  let out = "";
  const sink = { write: (text: string) => (out += text) };
  const code = await runCli(args, createPrinter({ out: sink, err: sink }), small);
  return { code, out };
}

describe("the data of the repository", () => {
  it("has records that agree with the grammar", { timeout: WHOLE_MS }, () => {
    expect(checkOntology(ontology)).toEqual([]);
  });

  it("has the target files that the target query gives", { timeout: WHOLE_MS }, () => {
    const files = ontology.records.filter(({ record }) => record.kind === "target").map(({ record }) => record);
    const byId = (a: { readonly id: string }, b: { readonly id: string }): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    // A target of a target kind has no file: `canon targets --write` leaves it out.
    expect([...files].sort(byId)).toEqual(targetsOf(ontology).filter((target) => target.attrs.gap !== "kind").sort(byId));
  });

  it("has a result record of the necessary scope for each claim: a solved or disproved problem and each solves relation", () => {
    expect(resultClaimsOf(ontology).filter(claimFails)).toEqual([]);
  });

  it("has no text that names an item of a roadmap", () => {
    const named = ontology.records.flatMap(({ path, record }) => textsOf(record.attrs).filter((text) => ROADMAP_ID.test(text)).map((text) => `${path}: ${text}`));
    expect(named).toEqual([]);
  });

  it("finds each form of a roadmap id, and not the names of standards and products", () => {
    for (const text of ["Media documents (MD1) use it.", "Planned as item MD1.", "It moves (AL-200).", "Nine parsers exist (10-25).", "planned in the program S7 of acme/systems"]) {
      expect(ROADMAP_ID.test(text)).toBe(true);
    }
    expect(ROADMAP_ID.test("the S3 API (Backblaze B2 first), SHA-256, AES-256-GCM and RFC 8785")).toBe(false);
  });
});

describe("runCli", () => {
  it("passes the check of the records", async () => {
    expect(await run("check")).toMatchObject({ code: 0 });
  });

  it("passes the target gate", async () => {
    expect(await run("targets", "--check")).toMatchObject({ code: 0 });
  });

  it("passes the result gate, and gives the claims as JSON", async () => {
    expect((await run("results", "--check")).code).toBe(0);
    const { code, out } = await run("results", "--json");
    expect(code).toBe(0);
    expect(JSON.parse(out)).toEqual(JSON.parse(JSON.stringify(resultClaimsOf(ontology))));
  });

  it("gives the targets as JSON", async () => {
    const { code, out } = await run("targets", "--json");
    expect(code).toBe(0);
    expect(JSON.parse(out)).toEqual(JSON.parse(JSON.stringify(targetsOf(readOntology(small)))));
  });

  it("gives the help with exit code 0, and exit code 2 for no command or an unknown command", async () => {
    expect((await run("--help")).code).toBe(0);
    expect((await run()).code).toBe(2);
    expect(await run("nothing")).toMatchObject({ code: 2, out: expect.stringMatching(/not a command/) });
  });

  it("gives exit code 2 when no parent folder has the grammar", async () => {
    let out = "";
    const sink = { write: (text: string) => (out += text) };
    expect(await runCli(["check"], createPrinter({ out: sink }), "/")).toBe(2);
    expect(out).toMatch(/--root/);
  });
});
