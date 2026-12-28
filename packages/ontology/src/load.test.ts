// The tests of the read of the records for a large ontology: a reader of only the targets holds no derived target, the
// JSON of the targets comes in groups, and the stamp has one size for each count of files.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createPrinter } from "@mark1russell7/text/print";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { IssueApi } from "./board.ts";
import { findRoot, runCli } from "./cli.ts";
import { FIXTURE_PROPOSAL, proposalOntology, smallOntology } from "./fixtures/small-ontology.ts";
import { isDerivedTarget } from "./grammar.ts";
import { pathOfId } from "./ids.ts";
import { OntologyReadError, ontologyReader, ontologyStamp, readOntology, SETTLE_MS } from "./load.ts";
import { sourceHashOf } from "./target-index.ts";
import { targetsOf } from "./targets.ts";
import { recordText } from "./write.ts";

vi.mock("./load.ts", async (original) => {
  const real = await original<typeof import("./load.ts")>();
  return { ...real, readOntology: vi.fn(real.readOntology) };
});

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

describe("the commands of the target files", () => {
  const lines = (writes: readonly string[]): readonly string[] => writes.join("").split("\n").filter((line) => /^(write|remove) /.test(line));

  it("tells the path of each target file that the lean read leaves out", () => {
    const left: string[] = [];
    readOntology(root, { derivedTargets: false, onDerivedTarget: (path) => left.push(path) });
    expect(left).toEqual(whole.records.filter(({ record }) => isDerivedTarget(record)).map(({ path }) => path));
  });

  it("write a changed file and a lost file, remove an old file, and hold no record of a target file", { timeout: 20_000 }, async () => {
    const copy = proposalOntology(root, "canon-load-write");
    try {
      const [target] = targetsOf(readOntology(copy));
      if (target === undefined) throw new Error("The copy has no target.");
      const file = pathOfId(target.id);
      const gone = pathOfId("target.find-copy.octocat.gone");
      const text = recordText(target);
      for (const [path, old] of [[file, text.replace(target.attrs.title, "An old title")], [gone, recordText({ ...target, id: "target.find-copy.octocat.gone" })]] as const) {
        mkdirSync(dirname(join(copy, path)), { recursive: true });
        writeFileSync(join(copy, path), old);
      }
      vi.mocked(readOntology).mockClear();
      const checked = await run(copy, "targets", "--check");
      expect(checked.code).toBe(1);
      expect(lines(checked.writes)).toEqual([`write ${file}`, `remove ${gone}`]);
      expect(existsSync(join(copy, gone))).toBe(true);
      const written = await run(copy, "targets", "--write");
      expect(written.code).toBe(0);
      expect(lines(written.writes)).toEqual([`write ${file}`, `remove ${gone}`]);
      expect(readFileSync(join(copy, file), "utf8")).toBe(text);
      expect(existsSync(join(copy, gone))).toBe(false);
      expect((await run(copy, "targets", "--check")).code).toBe(0);
      const reads = vi.mocked(readOntology).mock.results;
      expect(reads).toHaveLength(3);
      for (const { value } of reads) expect((value as typeof whole).records.filter(({ record }) => isDerivedTarget(record))).toEqual([]);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  });
});

describe("the commands that read only the targets", () => {
  const api: IssueApi = {
    issues: () => Promise.resolve([]),
    hasOpenPull: () => Promise.reject(new Error("No claim is open.")),
    ensureLabels: () => Promise.reject(new Error("The plan makes no label.")),
    create: () => Promise.reject(new Error("The plan makes no issue.")),
    update: () => Promise.reject(new Error("The plan changes no issue.")),
    comment: () => Promise.reject(new Error("The plan writes no comment.")),
  };

  it.each([
    ["targets --json", ["targets", "--json"]],
    ["count", ["count"]],
    ["index --check", ["index", "--check"]],
    ["board", ["board", "--limit", "1"]],
    ["claim", ["claim", "--issue", "1", "--user", "ann", "--comment", "/claim"]],
  ])("%s holds no record of a target file", { timeout: 20_000 }, async (_name, args) => {
    const sink = { write: (): boolean => true };
    vi.mocked(readOntology).mockClear();
    await runCli([...args, "--root", root], createPrinter({ out: sink, err: sink }), root, { issues: () => api });
    const reads = vi.mocked(readOntology).mock.results;
    expect(reads).toHaveLength(1);
    for (const { value } of reads) expect((value as typeof whole).records.filter(({ record }) => isDerivedTarget(record))).toEqual([]);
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

describe("the reader of the ontology", () => {
  it("gets only the contents of the files that changed, and gives the ontology of a full read", () => {
    const copy = proposalOntology(root, "canon-load-reader");
    const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 10 * SETTLE_MS);
    try {
      const count = readOntology(copy).records.length + 2;
      const read = ontologyReader(copy);
      const first = read();
      expect(first.filesRead).toBe(count);
      expect(read()).toEqual({ ontology: first.ontology, filesRead: 0 });
      expect(read().ontology).toBe(first.ontology);
      const file = join(copy, pathOfId(`${FIXTURE_PROPOSAL.id}-new`));
      writeFileSync(file, recordText({ ...FIXTURE_PROPOSAL, id: `${FIXTURE_PROPOSAL.id}-new` }));
      expect(read()).toEqual({ ontology: readOntology(copy), filesRead: 1 });
      writeFileSync(file, "{");
      expect(read).toThrow(OntologyReadError);
      rmSync(file);
      expect(read()).toEqual({ ontology: first.ontology, filesRead: 0 });
      now.mockReturnValue(0);
      writeFileSync(file, recordText({ ...FIXTURE_PROPOSAL, id: `${FIXTURE_PROPOSAL.id}-new` }));
      expect([read().filesRead, read().filesRead]).toEqual([1, 1]);
    } finally {
      now.mockRestore();
      rmSync(copy, { recursive: true, force: true });
    }
  });
});
