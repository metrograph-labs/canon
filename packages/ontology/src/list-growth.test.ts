// The growth of the lists of the ontology: a function that makes a list for each key reads its values a fixed count of times.
import { describe, expect, it } from "vitest";
import { type Atlas, type AtlasClass, repositoryFinder } from "./atlas.ts";
import { targetsByWork } from "./check.ts";
import { cloneGroups, cloneReport } from "./clones.ts";
import { cloneFacts, computationFacts } from "./fact-sources.ts";
import { valuesRead } from "./fixtures/values-read.ts";
import { resultTrustOf } from "./spaces.ts";
import { splitsOf } from "./split.ts";
import type { TargetRecord } from "./targets.ts";
import type { EntityRecord, Ontology } from "./types.ts";

/** The two rungs of the tests. The second rung has ten times the values. */
const RUNGS = [1_000, 10_000] as const;

/** The most growth of the count between the rungs. A list that is copied for each value gives 100 times the values. */
const MOST = 12;

const times = <T>(count: number, make: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => make(index));
const repository = (owner: string, name: string, edges: EntityRecord["edges"] = []): EntityRecord => ({ id: `repository.${owner}.${name}`, kind: "repository", attrs: { owner, name, exists: true, url: `https://github.com/${owner}/${name}` }, edges });

const PAIR = [repository("acme", "app"), repository("acme", "tool")];
/** This function gives an atlas in which each class has one copy in each of two repositories. */
const atlasOf = (count: number, file: (index: number) => string): Atlas => ({
  repositories: ["app", "tool"].map((repo) => ({ repo, owner: "acme", commit: "a".repeat(40) })),
  rows: [],
  classes: times(count, (index): AtlasClass => ({ nodes: 300, areas: [], members: ["app", "tool"].map((repo) => ({ repo, file: file(index), line: index + 1, name: `f${String(index)}` })) })),
});

/** Each case has the function and its input at a count of values, with all the values under one key. */
const CASES: readonly (readonly [name: string, input: (count: number) => () => unknown])[] = [
  ["the parts of one split", (count) => {
    const parts = times(count, (index): EntityRecord => ({ id: `proposal.a.p${String(index)}`, kind: "proposal", attrs: { splits: "target.large" }, edges: [] }));
    return () => splitsOf(parts);
  }],
  ["the repositories of one name", (count) => {
    const repositories = times(count, (index) => ({ owner: `o${String(index)}`, name: "tool", url: "" }));
    return () => repositoryFinder({ repositories: [], rows: [], classes: [] }, repositories);
  }],
  ["the targets of one work", (count) => {
    const targets = times(count, (index) => ({ id: `target.t${String(index)}`, attrs: { home: "acme/app", acceptance: { text: "It is there.", checks: ["one check"] } } }) as unknown as TargetRecord);
    return () => targetsByWork(targets);
  }],
  ["the areas of one repository in the report of the clones", (count) => {
    const areas = times(count, (index): EntityRecord => ({ id: `area.a${String(index)}`, kind: "area", attrs: { title: `Area ${String(index)}` }, edges: [] }));
    const records = [repository("acme", "app", areas.map((area) => ({ type: "home-of", to: area.id }))), repository("acme", "tool"), ...areas];
    const groups = cloneGroups(atlasOf(1, () => "src/a.ts"), records);
    return () => cloneReport(groups, records);
  }],
  ["the functions of one file in the report of the clones", (count) => {
    const groups = cloneGroups(atlasOf(count, () => "src/a.ts"), PAIR);
    return () => cloneReport(groups, PAIR);
  }],
  ["the relations of one function of a result", (count) => {
    const edges = times(count, (index) => ({ type: "depends-on", to: `package.npm.p${String(index)}` }));
    const records: EntityRecord[] = [...PAIR, { id: "function.acme.solve", kind: "function", attrs: {}, edges }, { id: "result.acme.run", kind: "result", attrs: { repository: "acme/app" }, edges: [{ type: "about", to: "function.acme.solve" }] }];
    const ontology = { grammar: { kinds: [], relations: [], facets: [] }, records: records.map((record) => ({ path: "", record })) } as unknown as Ontology;
    return () => resultTrustOf(ontology);
  }],
  ["the results of one problem", (count) => {
    const results = times(count, (index): EntityRecord => ({ id: `result.a.r${String(index)}`, kind: "result", attrs: { scope: { variable: "n", from: "1" } }, edges: [{ type: "about", to: "problem.a.b.c" }] }));
    return () => computationFacts(results, []);
  }],
  ["the clone classes that move alone", (count) => {
    const atlas = atlasOf(count, (index) => `src/f${String(index)}.ts`);
    return () => cloneFacts(atlas, PAIR);
  }],
  ["the clone classes of one file, which move together", (count) => {
    const atlas = atlasOf(count, () => "src/a.ts");
    return () => cloneFacts(atlas, PAIR);
  }],
];

describe("the lists of the ontology", () => {
  it.each(CASES)("reads each value a fixed count of times: %s", (name, input) => {
    const [small, large] = RUNGS.map((count) => valuesRead(input(count))) as [number, number];
    // A lower count shows an input that does not reach the list
    expect(small, name).toBeGreaterThanOrEqual(RUNGS[0]);
    expect(large, `${name}: ${String(small)} values at ${String(RUNGS[0])}, ${String(large)} at ${String(RUNGS[1])}`).toBeLessThanOrEqual(MOST * small);
  });
});
