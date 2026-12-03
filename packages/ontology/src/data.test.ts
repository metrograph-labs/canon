// The gates of the data of the repository: the records agree with the grammar, the target files agree with the target
// query, each claim has a result record, and no text names an item of a roadmap. CI starts these tests on each pull request.
import { createPrinter } from "@mark1russell7/text/print";
import { describe, expect, it } from "vitest";
import { checkOntology } from "./check.ts";
import { findRoot, runCli } from "./cli.ts";
import { publicText } from "./homes.ts";
import { readOntology } from "./load.ts";
import { claimFails, resultClaimsOf } from "./results.ts";
import { targetsOf } from "./targets.ts";

const root = findRoot(import.meta.dirname) ?? ".";
const ontology = readOntology(root);

/** This function gives each text of a value, at any depth. */
function textsOf(value: unknown): readonly string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(textsOf);
  if (typeof value === "object" && value !== null) return Object.values(value).flatMap(textsOf);
  return [];
}

/** This function runs the command line on the repository, and gives the exit code and the output. */
async function run(...args: readonly string[]): Promise<{ readonly code: number; readonly out: string }> {
  let out = "";
  const sink = { write: (text: string) => (out += text) };
  const code = await runCli(args, createPrinter({ out: sink, err: sink }), root);
  return { code, out };
}

describe("the data of the repository", () => {
  it("has records that agree with the grammar", () => {
    expect(checkOntology(ontology)).toEqual([]);
  });

  it("has the target files that the target query gives", () => {
    const files = ontology.records.filter(({ record }) => record.kind === "target").map(({ record }) => record);
    const byId = (a: { readonly id: string }, b: { readonly id: string }): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    expect([...files].sort(byId)).toEqual([...targetsOf(ontology)].sort(byId));
  });

  it("has a result record of the necessary scope for each claim: a solved or disproved problem and each solves relation", () => {
    expect(resultClaimsOf(ontology).filter(claimFails)).toEqual([]);
  });

  it("has no text that names an item of a roadmap", () => {
    const changed = ontology.records.flatMap(({ path, record }) => textsOf(record.attrs).filter((text) => publicText(text) !== text.trim()).map((text) => `${path}: ${text}`));
    expect(changed).toEqual([]);
  });
});

describe("runCli", () => {
  it("passes the check and the target gate of the repository", async () => {
    expect((await run("check")).code).toBe(0);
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
    expect(JSON.parse(out)).toEqual(JSON.parse(JSON.stringify(targetsOf(ontology))));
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
