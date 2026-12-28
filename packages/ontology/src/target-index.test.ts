import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { random } from "@mark1russell7/rigor-generators";
import { createPrinter } from "@mark1russell7/text/print";
import { afterAll, describe, expect, it } from "vitest";
import { findRoot, runCli } from "./cli.ts";
import { readOntology } from "./load.ts";
import { smallOntology } from "./fixtures/small-ontology.ts";
import { buildTargetIndex, openTargetIndex, readTargetIndex, searchWords, sourceHashOf, TARGET_FACETS, TARGET_INDEX_FILE, type TargetFacet, type TargetIndex, targetIndexDrift, TargetIndexError, targetIndexFiles, type TargetIndexFiles, type TargetIndexStep, targetWords } from "./target-index.ts";
import { type TargetRecord, targetsOf } from "./targets.ts";
import type { Ontology } from "./types.ts";

const root = smallOntology(findRoot(import.meta.dirname) ?? ".", "canon-target-index");
afterAll(() => rmSync(root, { recursive: true, force: true }));
const ontology = readOntology(root);
const targets = targetsOf(ontology);
// Small chunks, so a read crosses the ends of many chunks.
const built = buildTargetIndex(ontology, 16);

/** This function gives the read of an index in memory, with the list of the paths that it read. */
function reader(files: TargetIndexFiles): { readonly read: (path: string) => Promise<string | undefined>; readonly paths: string[] } {
  const paths: string[] = [];
  return { paths, read: (path) => (paths.push(path), Promise.resolve(files.get(path))) };
}

/** This function gives the values of a facet of a target, with no use of the index. */
function valuesOf(facet: TargetFacet, { attrs }: TargetRecord): readonly string[] {
  if (facet === "after") return attrs.after ?? [];
  if (facet === "state") return [attrs.claimable ? "claimable" : "waits"];
  const value = facet === "kind" ? attrs.target_kind : attrs[facet];
  return value === undefined ? [] : [value];
}

/** This function gives the ontology with one record changed: the first area gets another name. */
function changed(): Ontology {
  const at = ontology.records.findIndex(({ record }) => record.kind === "area");
  return { ...ontology, records: ontology.records.map((loaded, i) => (i === at ? { ...loaded, record: { ...loaded.record, attrs: { ...loaded.record.attrs, name: "Another name" } } } : loaded)) };
}

describe("buildTargetIndex", () => {
  it("gives the same bytes for the same records in another order", () => {
    const again = buildTargetIndex({ ...ontology, records: [...ontology.records].reverse() }, 16);
    expect(targetIndexDrift(built, again)).toEqual([]);
  });

  it("gives another source hash for a changed record, and the same hash with no target files", () => {
    expect(sourceHashOf(changed())).not.toBe(sourceHashOf(ontology));
    expect(sourceHashOf({ ...ontology, records: ontology.records.filter(({ record }) => record.kind !== "target" || record.envelope?.derived !== true) })).toBe(sourceHashOf(ontology));
  });

  it("gives one file at a time, with the same bytes and index.json last", () => {
    const files = [...targetIndexFiles(ontology, 16)];
    expect(files.at(-1)?.[0]).toBe(TARGET_INDEX_FILE);
    expect(targetIndexDrift(new Map(files), built)).toEqual([]);
    expect([...built.keys()][0]).toBe(TARGET_INDEX_FILE);
  });

  it("compares an index with a build and holds the text of one file of each", () => {
    // The order of the reads tells it: the build gives a file, and the comparison reads the same file before the next one
    const order: string[] = [];
    const files = function* (): Generator<readonly [string, string]> {
      for (const file of targetIndexFiles(ontology, 16)) {
        order.push(`build ${file[0]}`);
        yield file;
      }
    };
    const get = (path: string): string | undefined => (order.push(`read ${path}`), built.get(path));
    expect(targetIndexDrift({ keys: () => built.keys(), get }, files())).toEqual([]);
    expect(order).toEqual([...targetIndexFiles(ontology, 16)].flatMap(([path]) => [`build ${path}`, `read ${path}`]));
  });

  it("holds each target one time, in the order of the target query", async () => {
    const all = await readTargetIndex(reader(built).read, {}, targets.length);
    expect(all).toEqual({ total: targets.length, targets });
  });

  it("gives an empty index for an ontology with no record", async () => {
    const empty = buildTargetIndex({ ...ontology, records: [] });
    expect(await readTargetIndex(reader(empty).read)).toEqual({ total: 0, targets: [] });
  });
});

describe("readTargetIndex", () => {
  it("gives the targets of a scan, for 200 draws of filters", async () => {
    const r = random("target-index");
    for (let draw = 0; draw < 200; draw += 1) {
      const sample = r.pick(targets);
      const filters: Partial<Record<TargetFacet, string>> = {};
      for (const facet of TARGET_FACETS) {
        const values = valuesOf(facet, sample);
        if (values.length > 0 && r.below(3) === 0) filters[facet] = r.pick(values);
      }
      const limit = 1 + r.below(40);
      const expected = targets.filter((target) => TARGET_FACETS.every((facet) => filters[facet] === undefined || valuesOf(facet, target).includes(filters[facet])));
      expect(await readTargetIndex(reader(built).read, filters, limit)).toEqual({ total: expected.length, targets: expected.slice(0, limit) });
    }
  });

  it("reads only the index, the facets of the filters and the chunks of the answer", async () => {
    const { read, paths } = reader(built);
    await readTargetIndex(read, { state: "claimable" }, 1);
    expect(paths).toEqual([TARGET_INDEX_FILE, "facets/state.json", expect.stringMatching(/^targets\/\d{5}\.json$/)]);
  });

  it("gives no target for a value that no target has, also for a name of an object", async () => {
    expect(await readTargetIndex(reader(built).read, { home: "constructor" })).toEqual({ total: 0, targets: [] });
  });

  it("refuses an absent file, another format and a file with another hash", async () => {
    await expect(readTargetIndex(reader(new Map()).read)).rejects.toThrow(TargetIndexError);
    await expect(readTargetIndex(reader(new Map([[TARGET_INDEX_FILE, '{"format":"other"}']])).read)).rejects.toThrow("format other");
    const bad = new Map(built).set("facets/gap.json", '{"find-copy":[[0,1]]}\n');
    await expect(readTargetIndex(reader(bad).read, { gap: "find-copy" })).rejects.toThrow("does not have the hash");
    bad.delete("facets/gap.json");
    await expect(readTargetIndex(reader(bad).read, { gap: "find-copy" })).rejects.toThrow("has no file facets/gap.json");
  });
});

describe("openTargetIndex", () => {
  /** This function opens an index, and gives its reader with the plan: each file that the reader gets after the first file. */
  const open = async (files: TargetIndexFiles = built) => {
    const plan: TargetIndexStep[] = [];
    const index = await openTargetIndex(reader(files).read, { onRead: (step) => plan.push(step) });
    expect(plan.splice(0)).toEqual([{ path: TARGET_INDEX_FILE, length: files.get(TARGET_INDEX_FILE)?.length, rows: 0 }]);
    return { index, plan };
  };

  it("gives each target by its id from one file of ids and one chunk", async () => {
    const { index, plan } = await open();
    for (const target of targets) {
      plan.length = 0;
      expect(await index.get(target.id)).toEqual(target);
      expect(plan.map(({ path }) => path)).toEqual([expect.stringMatching(/^ids\/\d{5}\.json$/), expect.stringMatching(/^targets\/\d{5}\.json$/)]);
    }
    expect(await index.get("target.no-such-id")).toBeUndefined();
    expect(await index.get("constructor")).toBeUndefined();
  });

  it("gives the pages of a scan, for 200 draws of filters, words and offsets", async () => {
    const r = random("target-index-pages");
    const { index } = await open();
    const rows = targets.map((target) => ({ target, words: targetWords(target) }));
    for (let draw = 0; draw < 200; draw += 1) {
      const { target: sample, words: sampleWords } = r.pick(rows);
      const own = [...sampleWords];
      const words = Array.from({ length: r.below(4) }, () => r.pick(own)).join(" ");
      const filters = r.below(2) === 0 ? {} : { gap: sample.attrs.gap };
      const wanted = searchWords(words);
      const all = rows.filter((row) => (filters.gap === undefined || row.target.attrs.gap === filters.gap) && wanted.every((word) => row.words.has(word))).map((row) => row.target);
      const offset = r.below(all.length + 2);
      const limit = r.below(40);
      expect(await index.page({ filters, words, offset, limit })).toEqual({ total: all.length, targets: all.slice(offset, offset + limit) });
      expect(await index.count({ filters, words })).toBe(all.length);
    }
  });

  it("counts with no read of a target, and searches with one file for each word", async () => {
    const { index, plan } = await open();
    expect(await index.count()).toBe(targets.length);
    expect(plan).toEqual([]);
    await index.count({ filters: { state: "claimable" } });
    expect(plan.splice(0).map(({ path }) => path)).toEqual(["facets/state.json"]);
    expect(await index.count({ words: "Copy, COPY!" })).toBe(targets.filter((target) => targetWords(target).has("copy")).length);
    expect(plan.map(({ path }) => path)).toEqual([expect.stringMatching(/^words\//)]);
  });

  it("finds no target for a text with signs only, and each target for an empty text", async () => {
    const { index } = await open();
    expect(await index.count({ words: "->" })).toBe(0);
    expect(await index.count({ words: " " })).toBe(targets.length);
  });

  it("divides an id at each sign, and compares the search keys of the words", () => {
    expect(searchWords("function.is-record Is")).toEqual(["function", "is", "record"]);
    expect(searchWords("Cafe\u0301")).toEqual(searchWords("caf\u00e9"));
  });

  it("gets each file of words one time in a query with many words", async () => {
    const { index, plan } = await open();
    const words = targets.map((target) => [...targetWords(target)]).reduce((most, own) => (own.length > most.length ? own : most));
    expect(words.length).toBeGreaterThan(index.index.buckets ?? 0);
    expect(await index.count({ words: words.join(" ") })).toBeGreaterThan(0);
    const paths = plan.map(({ path }) => path);
    expect(paths).toEqual([...new Set(paths)]);
  });

  it("gets two chunks at most for a page of a chunk, at each offset", async () => {
    const { index, plan } = await open();
    for (let offset = 0; offset < targets.length; offset += 7) {
      plan.length = 0;
      expect((await index.page({ offset })).targets).toEqual(targets.slice(offset, offset + 16));
      expect(plan.length).toBeLessThanOrEqual(2);
    }
  });

  it("reads the pages of an index of an older version, and tells that it has no ids", async () => {
    const files = new Map(built);
    const { buckets: _none, ...old } = JSON.parse(files.get(TARGET_INDEX_FILE) ?? "") as TargetIndex;
    files.set(TARGET_INDEX_FILE, JSON.stringify(old));
    const { index } = await open(files);
    expect((await index.page({ limit: 1 })).targets).toEqual(targets.slice(0, 1));
    await expect(index.get(targets[0]?.id ?? "")).rejects.toThrow("older version");
  });

  it("finds no word in an index with no target", async () => {
    const { index } = await open(buildTargetIndex({ ...ontology, records: [] }));
    expect(await index.count({ words: "copy" })).toBe(0);
    expect(await index.get("target.any")).toBeUndefined();
  });
});

describe("the command index", () => {
  const folder = mkdtempSync(join(tmpdir(), "target-index-"));
  afterAll(() => rmSync(folder, { recursive: true, force: true }));
  const run = async (...args: readonly string[]): Promise<{ readonly code: number; readonly text: string }> => {
    let text = "";
    const sink = { write: (part: string): boolean => ((text += part), true) };
    return { code: await runCli(["index", ...args, "--root", root], createPrinter({ out: sink, err: sink }), root), text };
  };

  it("shows the size, writes the index, and finds each file that does not agree", { timeout: 20_000 }, async () => {
    expect(await run()).toMatchObject({ code: 0, text: expect.stringContaining(`${String(targets.length)} targets in `) as string });
    const out = join(folder, "index");
    expect((await run("--check", out)).code).toBe(1);
    expect((await run("--write", out)).code).toBe(0);
    expect((await run("--check", out)).code).toBe(0);
    const chunk = join(out, "targets", "00000.json");
    writeFileSync(chunk, readFileSync(chunk, "utf8").replace("target.", "TARGET."));
    const drift = await run("--check", out);
    expect(drift.code).toBe(1);
    expect(drift.text).toContain("targets/00000.json differs from a new build.");
  });

  it("removes the files of the old index that the new index does not have", async () => {
    const out = join(folder, "index");
    const path = join(out, TARGET_INDEX_FILE);
    const index = JSON.parse(readFileSync(path, "utf8")) as TargetIndex;
    writeFileSync(path, JSON.stringify({ ...index, files: { ...index.files, "targets/99999.json": "0" } }));
    writeFileSync(join(out, "targets", "99999.json"), "[]\n");
    expect((await run("--write", out)).code).toBe(0);
    expect((await run("--check", out)).code).toBe(0);
  });

  it("refuses a folder with other files, and arguments with no folder", async () => {
    writeFileSync(join(folder, "note.txt"), "A file of a person.");
    rmSync(join(folder, "index"), { recursive: true });
    expect((await run("--write", folder)).code).toBe(2);
    expect(readFileSync(join(folder, "note.txt"), "utf8")).toBe("A file of a person.");
    expect((await run("--write")).code).toBe(2);
    expect((await run("--other", folder)).code).toBe(2);
  });
});
