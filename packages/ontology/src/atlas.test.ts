import type { Home, HomeAnswer } from "@mark1russell7/conventions";
import { describe, expect, it } from "vitest";
import { type Atlas, ATLAS_SCHEMA, ATLAS_SOURCE_ID, readAtlas, recordsFromAtlas } from "./atlas.ts";
import { checkOntology } from "./check.ts";
import { findRoot } from "./cli.ts";
import { type HomeFacts, recordsFromHomes } from "./homes.ts";
import { pathOfId } from "./ids.ts";
import { readOntology } from "./load.ts";

const base = readOntology(findRoot(import.meta.dirname) ?? ".");
const ok = (text: string): HomeAnswer => ({ text }) as HomeAnswer;
const commit = (digit: string): string => digit.repeat(40);

const facts: HomeFacts = {
  repositories: [
    { owner: "metrograph-labs", name: "rigor", url: "https://github.com/metrograph-labs/rigor" },
    { owner: "mark1russell7", name: "app", url: "https://github.com/mark1russell7/app" },
    { owner: "mark1russell7", name: "client", url: "https://github.com/mark1russell7/client" },
    { owner: "mark1russell7", name: "tool", url: "https://github.com/mark1russell7/tool" },
    { owner: "mark1russell7", name: "copy", url: "https://github.com/mark1russell7/copy", fork: true },
    { owner: "mark1russell7", name: "twin", url: "https://github.com/mark1russell7/twin" },
    { owner: "metrograph-labs", name: "twin", url: "https://github.com/metrograph-labs/twin" },
  ],
  npm: new Map([["@procedures/peer", { published: true, repository: "mark1russell7/client" }]]),
  version: "1.0.0",
};

const homes: readonly Home[] = [
  { area: "statistics", title: "Statistics", covers: "code", packages: [], state: "published", words: [], repo: "mark1russell7/rigor" },
  { area: "service", title: "Services", covers: "code", packages: ["@procedures/peer"], state: "published", words: [], repo: "mark1russell7/rigor" },
];

const mapRecords = recordsFromHomes(homes, facts).records;

/** The frozen atlas of the tests. Each copy shows one rule of the import. */
const atlasText = JSON.stringify({
  schema: ATLAS_SCHEMA,
  repos: [
    { repo: "app", owner: "mark1russell7", commit: commit("1"), files: 3 },
    { repo: "Tool", owner: "old-owner", commit: commit("2") },
    { repo: "copy", owner: "mark1russell7", commit: commit("3") },
    { repo: "rigor", owner: "metrograph-labs", commit: commit("4") },
    { repo: "client", owner: "mark1russell7", commit: commit("5") },
    { repo: "twin", owner: "old-owner", commit: commit("6") },
    { repo: "short", owner: "mark1russell7", commit: "abc" },
  ],
  homed: [
    {
      area: "statistics",
      copies: [
        { repo: "app", file: "src/b.ts", line: 9, name: "mean", exported: true, test: false },
        { repo: "app", file: "src/a.ts", line: 40, name: "median", test: false },
        { repo: "app", file: "src/a.ts", line: 3, name: "median", test: false },
        { repo: "app", file: "src/a.ts", line: 3, name: "median", test: false },
        { repo: "app", file: "src/a.test.ts", line: 1, name: "mean", test: true },
        { repo: "app", file: "src/a.ts", line: 50, name: "<anonymous>", test: false },
        { repo: "app", file: "src/a.ts", line: 0, name: "zero", test: false },
        { repo: "Tool", file: "lib/x.ts", line: 2, name: "quantile", test: false },
        { repo: "copy", file: "x.ts", line: 1, name: "mean", test: false },
        { repo: "rigor", file: "x.ts", line: 1, name: "mean", test: false },
        { repo: "twin", file: "x.ts", line: 1, name: "mean", test: false },
        { repo: "short", file: "x.ts", line: 1, name: "mean", test: false },
      ],
    },
    { area: "service", copies: [{ repo: "client", file: "s.ts", line: 1, name: "retry", test: false }] },
    { area: "nowhere", copies: [{ repo: "app", file: "n.ts", line: 1, name: "x", test: false }] },
  ],
});

function atlasOf(text: string): Atlas {
  const read = readAtlas(ok(text));
  if (!("atlas" in read)) throw new Error(read.error);
  return read.atlas;
}

describe("readAtlas", () => {
  it("gives the reason for a failed fetch, a text over the limit, a text that is not JSON and another schema", () => {
    expect(readAtlas(undefined)).toEqual({ error: "The fetch gave no answer for the atlas." });
    expect(readAtlas({ error: "HTTP 404" } as HomeAnswer)).toEqual({ error: "The fetch of the atlas gave the error HTTP 404." });
    expect(readAtlas(ok(atlasText), 10)).toEqual({ error: "The atlas has more than 10 characters." });
    expect(readAtlas(ok("<html>"))).toEqual({ error: "The atlas is not JSON." });
    expect(readAtlas(ok(JSON.stringify({ schema: "codeatlas/2", repos: [], homed: [] })))).toEqual({ error: `The atlas has the schema codeatlas/2, not ${ATLAS_SCHEMA}.` });
    expect(readAtlas(ok(JSON.stringify({ schema: ATLAS_SCHEMA, repos: [] })))).toEqual({ error: "The atlas has no list of repositories or no list of homed rows." });
  });

  it("drops a function of a test file, a function with no name, a bad line and a repository with no full commit", () => {
    const atlas = atlasOf(atlasText);
    expect(atlas.repositories.map((row) => row.repo)).toEqual(["app", "Tool", "copy", "rigor", "client", "twin"]);
    const names = atlas.rows[0]?.copies.map((copy) => `${copy.file}:${String(copy.line)}`);
    expect(names).not.toContain("src/a.test.ts:1");
    expect(names).not.toContain("src/a.ts:50");
    expect(names).not.toContain("src/a.ts:0");
  });
});

describe("recordsFromAtlas", () => {
  const result = recordsFromAtlas(atlasOf(atlasText), facts.repositories, mapRecords);
  const records = new Map(result.records.map((record) => [record.id, record]));

  it("gives records that agree with the grammar", () => {
    // A person writes the records of the spaces, so the import does not make them (roadmap C50).
    const spaces = base.records.map(({ record }) => record).filter(({ kind }) => kind === "space");
    const all = [...mapRecords, ...spaces, ...result.records];
    expect(checkOntology({ ...base, records: all.map((record) => ({ path: pathOfId(record.id), record })) })).toEqual([]);
  });

  it("gives each place once, in the order of the file and the line, with the commit that the atlas read", () => {
    expect(records.get("candidate.mark1russell7.app.statistics")).toMatchObject({
      attrs: {
        commit: commit("1"),
        places: [
          { file: "src/a.ts", line: 3, name: "median" },
          { file: "src/a.ts", line: 40, name: "median" },
          { file: "src/b.ts", line: 9, name: "mean" },
        ],
      },
      envelope: { source_ids: [ATLAS_SOURCE_ID] },
      edges: [
        { type: "about", to: "area.statistics" },
        { type: "about", to: "repository.mark1russell7.app" },
      ],
    });
  });

  it("finds a repository under the one owner of today that has its name, in any case", () => {
    expect(records.get("candidate.mark1russell7.tool.statistics")?.attrs).toEqual({ commit: commit("2"), places: [{ file: "lib/x.ts", line: 2, name: "quantile" }] });
  });

  it("leaves out a fork, a name of two owners, an unknown repository and an area that the map does not have, and tells each", () => {
    expect([...records.keys()].filter((id) => /copy|twin|short|nowhere/.test(id))).toEqual([]);
    expect(result.skipped).toEqual([
      "The atlas names the area nowhere, which the map of homes does not have.",
      "The atlas names the repository copy, but GitHub lists no public repository of that name that is not a fork and not archived.",
      "The atlas names the repository short, but the atlas has no commit for it.",
      "The atlas names the repository twin, but two owners have a repository of that name.",
    ]);
  });

  it("gives no candidate in the home of an area or in the repository of a package of the area", () => {
    expect(records.has("candidate.metrograph-labs.rigor.statistics")).toBe(false);
    expect(records.has("candidate.mark1russell7.client.service")).toBe(false);
  });

  it("gives the source of the atlas with its license", () => {
    expect(records.get(ATLAS_SOURCE_ID)).toMatchObject({ kind: "source", attrs: { version: ATLAS_SCHEMA, license: "MIT" } });
    expect(result.records.map((record) => record.id)).toEqual([...result.records.map((record) => record.id)].sort());
  });
});
