import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { closedRecord, importPoliciesOf, leanKey, problemIdOf, readOntology, type TargetRecord } from "@mark1russell7/canon-ontology";
import { describe, expect, it } from "vitest";
import { kindDataOf, siteRecordsOf } from "../scripts/kind-data.ts";
import { type SiteData, siteDataOf } from "../scripts/site-data.ts";
import { type Canon, canonOf, type Detail, detailOf, rowOf, workOf } from "./model.ts";
import { groupsOf, wholeDetail } from "../scripts/test-site.ts";
import type { Points } from "./points.ts";
import { buildScene } from "./scene.ts";
import { findRecord, POINTS_FILE, type RecordEntry, type RecordFile, recordFileCount, RECORDS_PER_FILE, recordPath, type RowFile, rowPath, ROWS_PER_FILE, SPACES_FILE } from "./site-files.ts";

const ontology = readOntology(fileURLToPath(new URL("../../../", import.meta.url)));
const kinds = kindDataOf(ontology);
const records = siteRecordsOf(ontology, kinds);
const canon = canonOf(records);
const built = buildScene(canon);
const data = siteDataOf(canon, built, kinds.kinds);

/** The parsed record files of each site. A test reads each record, and one file holds many records. */
const parsed = new WeakMap<SiteData, Map<string, RecordFile>>();

/** This function finds the record of a link in the files of `site`, and counts the files that it reads. */
async function find(site: SiteData, linked: string): Promise<{ readonly entry: RecordEntry | undefined; readonly files: number }> {
  const paths = new Set<string>();
  const read = parsed.get(site) ?? new Map<string, RecordFile>();
  parsed.set(site, read);
  const entry = await findRecord(linked, site.summary.recordFiles, (path) => {
    paths.add(path);
    const text = site.files.get(path);
    if (text === undefined) return Promise.reject(new Error(`no file ${path}`));
    const file = read.get(path) ?? (JSON.parse(text) as RecordFile);
    read.set(path, file);
    return Promise.resolve(file);
  });
  return { entry, files: paths.size };
}

/** The limit of the targets that the test of the growth copies. A target kind gives the map thousands of targets, and the test needs only a mix. */
const GROWTH_BASE = 100;

/** This function gives the model with at most `GROWTH_BASE` targets of the map, in even steps, and with `copies` more copies of each one. */
function grown(copies: number): Canon {
  const step = Math.max(1, Math.ceil(canon.targets.length / GROWTH_BASE));
  const kept = canon.targets.filter((_, at) => at % step === 0);
  const more = kept.flatMap((target) => Array.from({ length: copies }, (_, n): TargetRecord => ({ ...target, id: `${target.id}-c${String(n)}` })));
  return canonOf([...records.filter((record) => record.kind !== "target"), ...kept, ...more]);
}

describe("the file of the spaces", () => {
  it("gives the template sync the import policy of each home (roadmap C50)", () => {
    const policies = JSON.parse(data.files.get(SPACES_FILE) ?? "{}") as ReturnType<typeof importPoliciesOf>;
    expect(policies).toEqual(importPoliciesOf(ontology));
    expect(policies["mark1russell7/collections"]?.space).toBe("space.core");
  });
});

/** The most targets that the test of the record files reads. The kinds give thousands of targets, and one function makes the row of each of them. */
const DETAIL_TARGETS = 1_000;

describe("the record files of the site", () => {
  it("give the details of each record, and the text of the row of each target, from one file", async () => {
    // Each kind of record is in the test with all its records, and the targets are in it in even steps.
    const targets = new Map(canon.targets.map((target) => [target.id, target]));
    const step = Math.max(1, Math.ceil(canon.targets.length / DETAIL_TARGETS));
    const skipped = new Set(canon.targets.filter((_, at) => at % step !== 0).map((target) => target.id));
    for (const id of canon.byId.keys()) {
      if (skipped.has(id)) continue;
      const { entry, files } = await find(data, id);
      if (entry === undefined) throw new Error(`The files have no record ${id}.`);
      const before = JSON.parse(JSON.stringify(detailOf(canon, id))) as Detail;
      const { relations, ...facts } = wholeDetail(data.files, entry);
      expect({ ...facts, relations: groupsOf(relations) }, id).toEqual({ ...before, relations: groupsOf(before.relations) });
      const target = targets.get(id);
      expect(entry.work, id).toEqual(target === undefined ? undefined : workOf(canon, target));
      expect(files).toBe(1);
    }
  });

  it("find a problem by the full Lean name of its statement, as the read of a problem does (roadmap C12)", async () => {
    const names = (canon.ofKind.get("problem") ?? []).flatMap((record) => (typeof record.attrs["formal"] === "string" ? [record.attrs["formal"]] : []));
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      for (const linked of [name, ` ${name} `, leanKey(name)]) expect((await find(data, linked)).entry?.detail.id, linked).toBe(problemIdOf(records, linked));
    }
  });

  it("give no record for an unknown id, also for the name of a property of each object", async () => {
    for (const linked of ["target.no-such-id", "", "constructor", "__proto__", "toString"]) expect((await find(data, linked)).entry, linked).toBeUndefined();
  });

  it("have one file for each bucket, so a link to no record is not a failed read", () => {
    for (let n = 0; n < data.summary.recordFiles; n += 1) expect(data.files.has(`data/records/${String(data.summary.recordFiles)}/${String(n)}.json`)).toBe(true);
    expect(recordPath("any", data.summary.recordFiles)).toMatch(new RegExp(`^data/records/${String(data.summary.recordFiles)}/\\d+\\.json$`));
  });

  it("grow in count and not in size", () => {
    for (const [count, files] of [[0, 1], [1, 1], [RECORDS_PER_FILE, 1], [RECORDS_PER_FILE + 1, 2], [1_000_000, 32_768]] as const) expect(recordFileCount(count), String(count)).toBe(files);
  });
});

describe("the row files of the site", () => {
  it("give the row of each open target at its place in the scene", () => {
    for (const [at, target] of built.rows.entries()) {
      const file = JSON.parse(data.files.get(rowPath(data.scene.rows, at)) ?? "[]") as RowFile;
      expect(file[at % ROWS_PER_FILE], target.id).toEqual(rowOf(target));
    }
  });

  it("go into a new folder when a row changes, so a page of an older build does not show the wrong target", () => {
    const small = grown(0);
    const scene = buildScene(small);
    const [first, ...rest] = scene.rows;
    if (first === undefined) throw new Error("The map has no open target.");
    const before = siteDataOf(small, scene, kinds.kinds);
    const changed = siteDataOf(small, { ...scene, rows: [{ ...first, attrs: { ...first.attrs, title: "Another title" } }, ...rest] }, kinds.kinds);
    expect(changed.scene.rows).not.toBe(before.scene.rows);
    expect(siteDataOf(small, scene, kinds.kinds).scene.rows).toBe(before.scene.rows);
  });
});

describe("the data in the scripts of the site", () => {
  it("does not grow with the targets: a map with 20 times the targets adds only digits (roadmap C122)", () => {
    const [one, more] = [grown(0), grown(19)].map((model) => siteDataOf(model, buildScene(model), kinds.kinds)) as [SiteData, SiteData];
    expect(one.summary.targets.total).toBeGreaterThan(0);
    expect(more.summary.targets.total).toBe(20 * one.summary.targets.total);
    const sizeOf = (site: SiteData): number => JSON.stringify(site.scene).length + JSON.stringify(site.summary).length;
    expect(sizeOf(more) - sizeOf(one)).toBeLessThan(500);
    // The files that a page reads for one record or one part of the rows also keep their size.
    const largest = (site: SiteData, folder: string): number => Math.max(...[...site.files].filter(([path]) => path.startsWith(folder)).map(([, text]) => text.length));
    expect(largest(more, "data/rows/")).toBeLessThan(ROWS_PER_FILE * 400);
  });

  it("has the counts of the records, and one count of the closed targets for the points and the done number (roadmap C75)", () => {
    for (const [kind, list] of canon.ofKind) expect(data.summary.counts[kind], kind).toBe(list.length);
    const ledger = ["a", "b"].map((name, at) =>
      closedRecord({ target: `target.find-copy.${name}`, title: name, size: "S", gap: "find-copy", home: "acme/rigor", pr: `https://github.com/acme/rigor/pull/${String(at)}`, author: "octocat", association: "NONE", mergedAt: "2026-12-09T10:00:00Z", left: { commit: "a".repeat(40), at: "2026-12-10T10:00:00Z" } }),
    );
    // The ledger of the repository is not in the count of the test
    const model = canonOf([...[...grown(0).byId.values()].filter((record) => record.kind !== "closed"), ...ledger]);
    const site = siteDataOf(model, buildScene(model), kinds.kinds);
    const points = JSON.parse(site.files.get(POINTS_FILE) ?? "") as Points;
    expect(points).toMatchObject({ people: [{ login: "octocat", points: 2 }], closed: 2, team: 0 });
    expect(points.owners).toContain("metrograph-labs");
    expect(site.summary.closed).toBe(points.closed);
  });

  it("has no import of a record in the source of the page", () => {
    for (const name of ["record-panel", "views-panel", "scene-panel", "home-scene", "site-data", "page-scene"]) {
      expect(readFileSync(new URL(`./${name}.ts`, import.meta.url), "utf8"), name).not.toMatch(/import\.meta\.glob|ontology\/\*\*/);
    }
  });
});
