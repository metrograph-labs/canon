// The tests of the read of the records for a large ontology: a reader of only the targets holds no derived target, the
// JSON of the targets comes in groups, and the stamp has one size for each count of files.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createPrinter } from "@mark1russell7/text/print";
import { afterAll, describe, expect, it } from "vitest";
import { findRoot, runCli } from "./cli.ts";
import { FIXTURE_PROPOSAL, proposalOntology, smallOntology } from "./fixtures/small-ontology.ts";
import { isDerivedTarget } from "./grammar.ts";
import { pathOfId } from "./ids.ts";
import { ontologyStamp, readOntology } from "./load.ts";
import { sourceHashOf } from "./target-index.ts";
import { targetsOf } from "./targets.ts";
import { recordText } from "./write.ts";

const root = smallOntology(findRoot(import.meta.dirname) ?? ".", "canon-load");
afterAll(() => rmSync(root, { recursive: true, force: true }));
const whole = readOntology(root);
const targets = targetsOf(whole);

/** This function runs a command over the ontology of a folder, and gives its exit code and the text of each write. */
async function run(folder: string, ...args: readonly string[]): Promise<{ readonly code: number; readonly writes: readonly string[] }> {
  const writes: string[] = [];
  const sink = { write: (text: string): boolean => (writes.push(text), true) };
  return { code: await runCli([...args, "--root", folder], createPrinter({ out: sink, err: sink }), folder), writes };
}

describe("a read with no derived target", () => {
  const lean = readOntology(root, { derivedTargets: false });

  it("leaves out each target that the query wrote, and nothing else", () => {
    const derived = whole.records.filter(({ record }) => isDerivedTarget(record));
    expect(derived.length).toBeGreaterThan(100);
    expect(lean.records).toEqual(whole.records.filter(({ record }) => !isDerivedTarget(record)));
  });

  it("gives the same targets and the same hash of the source", () => {
    expect(targetsOf(lean)).toEqual(targets);
    expect(sourceHashOf(lean)).toBe(sourceHashOf(whole));
  });

  it("keeps a target file that a person wrote", () => {
    const first = targets[0];
    if (first === undefined) throw new Error("The copy has no target.");
    const id = "target.find-copy.octocat.by-hand";
    const file = join(root, pathOfId(id));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, recordText({ ...first, id, envelope: {} }));
    try {
      expect(readOntology(root, { derivedTargets: false }).records.map(({ record }) => record.id)).toContain(id);
    } finally {
      rmSync(file);
    }
  });

  it("still lets the check of the target files find a file that the query does not give", async () => {
    const file = join(root, pathOfId("target.find-copy.octocat.gone"));
    const first = whole.records.find(({ record }) => isDerivedTarget(record));
    writeFileSync(file, recordText({ ...(first?.record ?? { id: "", kind: "target", attrs: {} }), id: "target.find-copy.octocat.gone" }));
    try {
      expect((await run(root, "targets", "--check")).code).toBe(1);
    } finally {
      rmSync(file);
    }
  });
});

describe("the command targets --json", () => {
  it("writes the bytes of one JSON text, and one write holds 500 targets at most", { timeout: 20_000 }, async () => {
    const copy = proposalOntology(root, "canon-load-many");
    try {
      for (let at = 0; at < 600; at += 1) {
        const id = `${FIXTURE_PROPOSAL.id}-${String(at)}`;
        writeFileSync(join(copy, pathOfId(id)), recordText({ ...FIXTURE_PROPOSAL, id }));
      }
      const { code, writes } = await run(copy, "targets", "--json");
      expect(code).toBe(0);
      const all = targetsOf(readOntology(copy));
      expect(all).toHaveLength(601);
      expect(writes.join("")).toBe(`${JSON.stringify(all, null, 2)}\n`);
      expect(Math.max(...writes.map((text) => text.split('"kind": "target"').length - 1))).toBe(500);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  });
});

describe("the stamp of the files", () => {
  it("is a hash that changes with a file, and does not grow with the count of files", () => {
    const { text } = ontologyStamp(root);
    expect(text).toMatch(/^[0-9a-f]{64}$/);
    expect(ontologyStamp(root).text).toBe(text);
    const file = join(root, pathOfId("area.stamp-of-a-test"));
    writeFileSync(file, "{}");
    expect(ontologyStamp(root).text).not.toBe(text);
    rmSync(file);
    expect(ontologyStamp(root).text).toBe(text);
  });
});
