import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { checkOntology } from "./check.ts";
import { findRoot } from "./cli.ts";
import { pathOfId } from "./ids.ts";
import { readOntology } from "./load.ts";
import { compareTargets, GAPS, ONTOLOGY_REPOSITORY, PLACES_SHOWN, type TargetRecord, targetId, targetsOf } from "./targets.ts";
import type { EdgeRecord, EntityRecord, Envelope, Ontology } from "./types.ts";

const base = readOntology(findRoot(import.meta.dirname) ?? ".");

/** This function gives an ontology with the grammar of the repository and the records `records` only. */
function ontologyOf(records: readonly EntityRecord[]): Ontology {
  return { ...base, records: records.map((record) => ({ path: pathOfId(record.id), record })) };
}

const acceptance = { text: "The function exists.", checks: ["A test calls it."] };

/** A result record about `about`, with the fields that the grammar needs and the scope `scope`. */
function resultAbout(name: string, about: readonly string[], scope?: unknown, envelope?: Envelope): EntityRecord {
  return {
    id: `result.acme.${name}`,
    kind: "result",
    attrs: {
      summary: `The result ${name}.`,
      ...(scope === undefined ? {} : { scope }),
      repository: "acme/rigor",
      commit: "0".repeat(40),
      runtime: "node-26",
      run: ["node", "main.js"],
      limitSeconds: 60,
      output: { sha256: "0".repeat(64), bytes: 1 },
      check: ["node", "check.js", JSON.stringify(scope ?? {})],
    },
    ...(envelope === undefined ? {} : { envelope }),
    edges: about.map((to) => ({ type: "about", to })),
  };
}


function repository(name: string, exists: boolean, edges: readonly EdgeRecord[] = []): EntityRecord {
  return { id: `repository.acme.${name}`, kind: "repository", attrs: { owner: "acme", name, url: `https://github.com/acme/${name}`, exists }, edges };
}

function areaOf(name: string): EntityRecord {
  return { id: `area.${name}`, kind: "area", attrs: { title: `The area ${name}`, covers: name } };
}

const records: readonly EntityRecord[] = [
  areaOf("statistics"),
  repository("rigor", true, [{ type: "home-of", to: "area.statistics", qualifiers: { state: "published" } }]),
  {
    id: "package.npm.acme.stats",
    kind: "package",
    attrs: { name: "@acme/stats", registry: "npm", purl: "pkg:npm/%40acme/stats", state: "published" },
    edges: [
      { type: "covers", to: "area.statistics" },
      { type: "part-of", to: "repository.acme.rigor" },
    ],
  },
  {
    id: "function.acme.rigor.median",
    kind: "function",
    attrs: { name: "median", summary: "The median of a list.", state: "planned", size: "S", acceptance },
    edges: [
      { type: "covers", to: "area.statistics" },
      { type: "planned-in", to: "package.npm.acme.stats" },
    ],
  },
  repository("app", true, [{ type: "holds-copy", to: "area.statistics" }]),
  {
    id: "function.acme.app.median",
    kind: "function",
    attrs: { name: "the median of the app", summary: "A copy.", state: "exists", size: "XS", acceptance },
    edges: [
      { type: "depends-on", to: "function.acme.rigor.median" },
      { type: "holds-copy", to: "area.statistics" },
      { type: "part-of", to: "repository.acme.app" },
    ],
  },
  repository("tool", true, [{ type: "holds-copy", to: "area.statistics" }]),
  areaOf("primes"),
  {
    id: "problem.acme.twin-primes",
    kind: "problem",
    attrs: { title: "the twin primes to 10^12", statement: "Count the twin primes.", status: "open", computation: "a sieve", certificate: "ledger" },
    edges: [{ type: "needs", to: "area.primes" }],
  },
  {
    id: "problem.acme.mean-bound",
    kind: "problem",
    attrs: { title: "a mean bound", statement: "Find a witness.", status: "open", computation: "a search" },
    edges: [{ type: "needs", to: "area.statistics" }],
  },
];

const byId = (list: readonly TargetRecord[]): ReadonlyMap<string, TargetRecord> => new Map(list.map((target) => [target.id, target]));

describe("targetsOf", () => {
  const ontology = ontologyOf(records);
  const targets = byId(targetsOf(ontology));

  it("uses records that agree with the grammar", () => {
    expect(checkOntology(ontology)).toEqual([]);
  });

  it("makes no new key text for a relation: the keys of the indexes are the texts of the records", () => {
    const groupBy = vi.spyOn(Map, "groupBy");
    try {
      targetsOf(ontology);
      const made: unknown[] = [];
      let relations = 0;
      for (const [items, keyOf] of groupBy.mock.calls as readonly (readonly [Iterable<unknown>, (item: unknown, index: number) => unknown])[]) {
        for (const item of items) {
          if (typeof item !== "object" || item === null || !("qualifiers" in item)) continue;
          relations += 1;
          const key = keyOf(item, 0);
          if (!Object.values(item).includes(key)) made.push(key);
        }
      }
      expect(relations).toBeGreaterThan(0);
      expect(made).toEqual([]);
    } finally {
      groupBy.mockRestore();
    }
  });

  it("gives a claimable target for a planned function in a repository that exists", () => {
    const target = targets.get("target.build-function.acme.rigor.median");
    expect(target?.attrs).toMatchObject({ gap: "build-function", home: "acme/rigor", size: "S", claimable: true, acceptance });
  });

  it("gives no claimable target for a planned function in a repository that does not exist", () => {
    const moved = records.map((record) => (record.id === "repository.acme.rigor" ? { ...record, attrs: { ...record.attrs, exists: false } } : record));
    expect(byId(targetsOf(ontologyOf(moved))).get("target.build-function.acme.rigor.median")?.attrs.claimable).toBe(false);
  });

  it("puts a copy after the function of the home that it waits on", () => {
    const target = targets.get("target.move-copy.acme.app.median");
    expect(target?.attrs).toMatchObject({ gap: "move-copy", home: "acme/app", claimable: false, after: [targetId("build-function", "function.acme.rigor.median")] });
  });

  it("gives no find-copy target for a repository whose copy has a finer record", () => {
    expect([...targets.keys()].filter((id) => id.startsWith("target.find-copy.acme.app"))).toEqual([]);
  });

  it("gives a find-copy target to the ontology for a repository with no finer record", () => {
    const target = targets.get("target.find-copy.acme.tool.statistics");
    expect(target?.attrs).toMatchObject({ gap: "find-copy", home: ONTOLOGY_REPOSITORY, claimable: true });
    expect(target?.edges?.map((edge) => edge.to)).toEqual(["repository.acme.tool", "area.statistics"]);
  });

  it("gives a correct-map target in place of the find-copy target when a finding refutes the copy", () => {
    const finding: EntityRecord = {
      id: "finding.acme.tool.statistics",
      kind: "finding",
      attrs: { claim: "holds-copy", result: "refuted", commit: "0".repeat(40), summary: "No code of statistics.", checks: ["A search for median finds nothing."] },
      edges: [
        { type: "about", to: "repository.acme.tool" },
        { type: "about", to: "area.statistics" },
      ],
    };
    const ontology = ontologyOf([...records, finding]);
    expect(checkOntology(ontology)).toEqual([]);
    const after = byId(targetsOf(ontology));
    expect(after.has("target.find-copy.acme.tool.statistics")).toBe(false);
    expect(after.get("target.correct-map.acme.tool.statistics")?.attrs).toMatchObject({ gap: "correct-map", claimable: false, size: "XS" });
    const confirmed = { ...finding, attrs: { ...finding.attrs, result: "confirmed" } };
    expect(byId(targetsOf(ontologyOf([...records, confirmed]))).has("target.find-copy.acme.tool.statistics")).toBe(true);
    const retired = { ...finding, envelope: { retired_from: "repository.acme.tool" } };
    expect(byId(targetsOf(ontologyOf([...records, retired]))).has("target.find-copy.acme.tool.statistics")).toBe(true);
  });

  describe("the candidates of the duplication atlas", () => {
    const source: EntityRecord = { id: "source.codeatlas", kind: "source", attrs: { title: "The atlas", url: "https://example.com/atlas" } };
    const candidate = (name: string, count: number): EntityRecord => ({
      id: `candidate.acme.${name}.statistics`,
      kind: "candidate",
      attrs: { commit: "a".repeat(40), places: Array.from({ length: count }, (_, index) => ({ file: "src/stats.ts", line: index + 1, name: `mean${String(index)}` })) },
      envelope: { source_ids: [source.id] },
      edges: [
        { type: "about", to: "area.statistics" },
        { type: "about", to: `repository.acme.${name}` },
      ],
    });
    const refuted = (name: string): EntityRecord => ({
      id: `finding.acme.${name}.statistics`,
      kind: "finding",
      attrs: { claim: "holds-copy", result: "refuted", commit: "0".repeat(40), summary: "No code of statistics.", checks: ["A search finds nothing."] },
      edges: [
        { type: "about", to: `repository.acme.${name}` },
        { type: "about", to: "area.statistics" },
      ],
    });
    const run = (...more: readonly EntityRecord[]): ReadonlyMap<string, TargetRecord> => {
      const ontology = ontologyOf([...records, source, repository("lib", true), ...more]);
      expect(checkOntology(ontology)).toEqual([]);
      return byId(targetsOf(ontology));
    };

    it("gives a find-copy target for a candidate with no claim of the map, with a size from the number of places", () => {
      expect(run(candidate("lib", 1)).get("target.find-copy.acme.lib.statistics")?.attrs).toMatchObject({ gap: "find-copy", home: ONTOLOGY_REPOSITORY, size: "XS", claimable: true });
      expect(run(candidate("lib", PLACES_SHOWN)).get("target.find-copy.acme.lib.statistics")?.attrs.size).toBe("S");
      const many = run(candidate("lib", PLACES_SHOWN + 2)).get("target.find-copy.acme.lib.statistics");
      expect(many?.attrs.size).toBe("M");
      expect(many?.attrs.acceptance.checks).toContain(
        "The read examines each place of candidate.acme.lib.statistics: `src/stats.ts:1` mean0, `src/stats.ts:2` mean1, `src/stats.ts:3` mean2, `src/stats.ts:4` mean3, `src/stats.ts:5` mean4 and 2 more places.",
      );
      expect(many?.attrs.why).toBe("The duplication atlas finds 7 functions with the names of the area statistics in acme/lib at the commit aaaaaaaaaaaa. A match of names is not a proof of a copy, so an agent reads the code.");
    });

    it("gives one target for a claim of the map and a candidate of the same pair", () => {
      const targets = run(candidate("tool", 2));
      expect([...targets.keys()].filter((id) => id.includes("acme.tool"))).toEqual(["target.find-copy.acme.tool.statistics"]);
      expect(targets.get("target.find-copy.acme.tool.statistics")?.attrs).toMatchObject({ size: "S", why: expect.stringContaining("The map of homes names acme/tool for the area statistics, and the duplication atlas finds 2 functions") });
    });

    it("gives no target for a candidate that a finding refutes, and no correct-map target", () => {
      const targets = run(candidate("lib", 1), refuted("lib"));
      expect([...targets.keys()].filter((id) => id.includes("acme.lib"))).toEqual([]);
    });

    it("gives no find-copy target for a candidate of a repository with a finer record, or of the home itself", () => {
      const targets = run(candidate("app", 2), candidate("rigor", 1));
      expect([...targets.keys()].filter((id) => id.startsWith("target.find-copy.acme.app") || id.startsWith("target.find-copy.acme.rigor"))).toEqual([]);
    });
  });

  it("gives a find-home target for an area with no home, and only the maintainer can close it", () => {
    expect(targets.get("target.find-home.primes")?.attrs).toMatchObject({ gap: "find-home", claimable: false });
  });

  // A title of an area in the map can start with a word that is also a private name. A small first letter inside a
  // sentence keeps that word out of the derived texts, and it is the usual form of a title inside a sentence.
  it("writes the title of an area with a small first letter inside a sentence, except an acronym", () => {
    expect(targets.get("target.find-copy.acme.tool.statistics")?.attrs.title).toBe("Find the code of the area statistics in acme/tool");
    expect(targets.get("target.find-home.primes")?.attrs).toMatchObject({ title: "Choose a home for the area primes", why: "The area primes has no home. Only the maintainer chooses a home." });
    const acronym = records.map((record) => (record.id === "area.primes" ? { ...record, attrs: { ...record.attrs, title: "CI runners" } } : record));
    expect(byId(targetsOf(ontologyOf(acronym))).get("target.find-home.primes")?.attrs.title).toBe("Choose a home for CI runners");
  });

  it("puts a problem after the home of each area that it needs", () => {
    const target = targets.get("target.compute-problem.acme.twin-primes");
    expect(target?.attrs).toMatchObject({ gap: "compute-problem", claimable: false, after: ["target.find-home.primes"] });
    expect(target?.attrs.acceptance.checks.join(" ")).toMatch(/ledger/);
  });

  it("gives a claimable problem in the home of the area that it needs", () => {
    expect(targets.get("target.compute-problem.acme.mean-bound")?.attrs).toMatchObject({ home: "acme/rigor", claimable: true });
  });

  it("lists the live results of another scope on a compute-problem target, and keeps the target open", () => {
    const all = { variable: "n", from: "3" };
    const scoped = records.map((record) => (record.id === "problem.acme.mean-bound" ? { ...record, attrs: { ...record.attrs, scope: all } } : record));
    const withResults = ontologyOf([
      ...scoped,
      resultAbout("up-to-1000", ["problem.acme.mean-bound"], { ...all, to: "1000" }),
      resultAbout("each-n", ["problem.acme.mean-bound"], all),
      resultAbout("old", ["problem.acme.mean-bound"], { ...all, to: "100" }, { superseded_by: "result.acme.up-to-1000" }),
    ]);
    expect(checkOntology(withResults)).toEqual([]);
    const target = byId(targetsOf(withResults)).get("target.compute-problem.acme.mean-bound");
    expect(target?.attrs.partial).toEqual(["result.acme.up-to-1000"]);
    // The computation text has no full stop, so the why gives one before the next sentence.
    expect(target?.attrs.why).toMatch(/a search\. 1 result settles only a part of its scope\.$/);
    expect(targets.get("target.compute-problem.acme.mean-bound")?.attrs).not.toHaveProperty("partial");
  });

  it("puts a problem after the first package of each area with a planned home, in any order of its needs", () => {
    const solvers: readonly EntityRecord[] = [
      areaOf("solvers"),
      repository("client", true, [{ type: "home-of", to: "area.solvers", qualifiers: { state: "planned" } }]),
      {
        id: "package.npm.acme.sat",
        kind: "package",
        attrs: { name: "@acme/sat", registry: "npm", purl: "pkg:npm/%40acme/sat", state: "planned" },
        edges: [
          { type: "covers", to: "area.solvers" },
          { type: "part-of", to: "repository.acme.client" },
        ],
      },
    ];
    const needs = ["area.statistics", "area.solvers"];
    for (const order of [needs, [...needs].reverse()]) {
      const problem: EntityRecord = {
        id: "problem.acme.cover",
        kind: "problem",
        attrs: { title: "a cover", statement: "Find a cover.", status: "open", computation: "a SAT search" },
        edges: order.map((to) => ({ type: "needs", to })),
      };
      const ontology = ontologyOf([...records, ...solvers, problem]);
      expect(checkOntology(ontology)).toEqual([]);
      const list = byId(targetsOf(ontology));
      expect(list.get("target.compute-problem.acme.cover")?.attrs).toMatchObject({ claimable: false, after: ["target.first-package.solvers"] });
      expect(list.get("target.first-package.solvers")?.attrs.gap).toBe("first-package");
    }
  });

  it("puts a copy of an area with a planned home after the first package of that home", () => {
    const solvers: readonly EntityRecord[] = [
      areaOf("solvers"),
      repository("client", true, [{ type: "home-of", to: "area.solvers", qualifiers: { state: "planned" } }]),
      {
        id: "package.npm.acme.sat",
        kind: "package",
        attrs: { name: "@acme/sat", registry: "npm", purl: "pkg:npm/%40acme/sat", state: "planned" },
        edges: [
          { type: "covers", to: "area.solvers" },
          { type: "part-of", to: "repository.acme.client" },
        ],
      },
      {
        id: "function.acme.app.dimacs",
        kind: "function",
        attrs: { name: "writeDimacs", summary: "A writer of DIMACS CNF.", state: "exists", size: "XS", acceptance },
        edges: [
          { type: "holds-copy", to: "area.solvers" },
          { type: "part-of", to: "repository.acme.app" },
        ],
      },
    ];
    const ontology = ontologyOf([...records, ...solvers]);
    expect(checkOntology(ontology)).toEqual([]);
    const list = byId(targetsOf(ontology));
    expect(list.get("target.move-copy.acme.app.dimacs")?.attrs).toMatchObject({ gap: "move-copy", claimable: false, after: ["target.first-package.solvers"] });
    expect(list.get("target.first-package.solvers")?.attrs.gap).toBe("first-package");
  });

  it("gives a first-release target for a package that npm does not have", () => {
    const unpublished = records.map((record) => (record.kind === "package" ? { ...record, attrs: { ...record.attrs, state: "unpublished" } } : record));
    expect(byId(targetsOf(ontologyOf(unpublished))).get("target.first-release.npm.acme.stats")?.attrs.claimable).toBe(false);
  });

  it("gives each target in the order of compareTargets: the claimable targets first, then the smaller", () => {
    const list = targetsOf(ontology);
    expect([...list].sort(compareTargets)).toEqual(list);
    expect(list.findIndex((target) => !target.attrs.claimable)).toBeGreaterThan(list.findLastIndex((target) => target.attrs.claimable));
  });

  it("does not read the records of kind target, so a second run gives the same targets", () => {
    const first = targetsOf(ontology);
    expect(targetsOf(ontologyOf([...records, ...first]))).toEqual(first);
  });

  it("gives targets that agree with the grammar", () => {
    expect(checkOntology(ontologyOf([...records, ...targetsOf(ontology)]))).toEqual([]);
  });

  describe("the proposals of contributors", () => {
    /** A proposal of the contributor Octocat for the home acme/rigor, about the area statistics. */
    const proposal = (name: string, attrs: Readonly<Record<string, unknown>> = {}, envelope?: Envelope): EntityRecord => ({
      id: `proposal.octocat.${name}`,
      kind: "proposal",
      attrs: { title: `The work ${name}`, home: "acme/rigor", size: "S", acceptance: { text: `The work ${name} exists.`, checks: ["A test calls it."] }, why: "A need.", proposer: "Octocat", ...attrs },
      ...(envelope === undefined ? {} : { envelope }),
      edges: [{ type: "about", to: "area.statistics" }],
    });
    const run = (...more: readonly EntityRecord[]): ReadonlyMap<string, TargetRecord> => {
      const ontology = ontologyOf([...records, ...more]);
      expect(checkOntology(ontology)).toEqual([]);
      return byId(targetsOf(ontology));
    };

    it("gives a claimable target with the work of a live proposal, about the proposal and its area", () => {
      const target = run(proposal("weights")).get("target.proposed.octocat.weights");
      expect(target?.attrs).toEqual({
        title: "The work weights",
        gap: "proposed",
        home: "acme/rigor",
        area: "area.statistics",
        size: "S",
        claimable: true,
        acceptance: { text: "The work weights exists.", checks: ["A test calls it."] },
        why: "A need.",
        proposer: "Octocat",
      });
      expect(target?.edges?.map((edge) => edge.to)).toEqual(["proposal.octocat.weights", "area.statistics"]);
    });

    it("finds the repository of the home with no regard to the case of the letters", () => {
      const moved = records.map((record) => (record.id === "repository.acme.rigor" ? { ...record, attrs: { ...record.attrs, exists: false } } : record));
      const ontology = ontologyOf([...moved, proposal("weights", { home: "Acme/Rigor" })]);
      expect(byId(targetsOf(ontology)).get("target.proposed.octocat.weights")?.attrs.claimable).toBe(false);
    });

    it("gives a claimable target for a proposal to the ontology, which has no repository record", () => {
      const target = run({ ...proposal("reads", { home: ONTOLOGY_REPOSITORY }), edges: [] }).get("target.proposed.octocat.reads");
      expect(target?.attrs).toMatchObject({ home: ONTOLOGY_REPOSITORY, claimable: true });
      expect(target?.attrs.area).toBeUndefined();
    });

    it("gives no target for a proposal with a pull request that does its work, or a proposal that is not live", () => {
      const closed = proposal("weights", { closed_by: "https://github.com/acme/rigor/pull/7" });
      expect(run(closed).has("target.proposed.octocat.weights")).toBe(false);
      const retired = proposal("weights", {}, { retired_from: "repository.acme.rigor" });
      expect(run(retired).has("target.proposed.octocat.weights")).toBe(false);
    });

    it("keeps only the open targets of the list after, and makes the target claimable when none is open", () => {
      const first = targetId("build-function", "function.acme.rigor.median");
      const gone = targetId("build-function", "function.acme.rigor.mode");
      const waits = run(proposal("weights", { after: [first, gone] })).get("target.proposed.octocat.weights");
      expect(waits?.attrs).toMatchObject({ claimable: false, after: [first] });
      const free = run(proposal("weights", { after: [gone] })).get("target.proposed.octocat.weights");
      expect(free?.attrs.claimable).toBe(true);
      expect(free?.attrs.after).toBeUndefined();
    });

    describe("the split of a large target", () => {
      const large = "target.proposed.octocat.large";
      const split = "target.split-target.proposed.octocat.large";
      const whole = proposal("large", { size: "L", acceptance: { text: "All of it exists.", checks: ["Check one.", "Check two."] } });
      const part = (name: string, checks: readonly string[], attrs: Readonly<Record<string, unknown>> = {}): EntityRecord =>
        proposal(name, { splits: large, acceptance: { text: `The part ${name} exists.`, checks }, ...attrs });

      it("is a target of canon when the large target is claimable and has no split", () => {
        const targets = run(whole, proposal("small"));
        expect(targets.get(large)?.attrs.claimable).toBe(true);
        expect(targets.get(split)?.attrs).toMatchObject({ gap: "split-target", home: ONTOLOGY_REPOSITORY, area: "area.statistics", size: "S", claimable: true });
        expect([...targets.values()].filter((target) => target.attrs.gap === "split-target")).toHaveLength(1);
        expect(run(proposal("first"), { ...whole, attrs: { ...whole.attrs, after: ["target.proposed.octocat.first"] } }).has(split)).toBe(false);
      });

      it("makes the large target wait for its open parts, and the target of the split closes", () => {
        const targets = run(whole, part("one", ["Check one."]), part("two", ["check  two"], { after: ["target.proposed.octocat.one"] }));
        expect(targets.has(split)).toBe(false);
        expect(targets.get(large)?.attrs).toMatchObject({ claimable: false, after: ["target.proposed.octocat.one", "target.proposed.octocat.two"] });
        expect(targets.get("target.proposed.octocat.one")?.attrs.claimable).toBe(true);
        expect(targets.get("target.proposed.octocat.two")?.attrs.claimable).toBe(false);
      });

      it("makes the large target claimable again when each part has its pull request", () => {
        const closed = { closed_by: "https://github.com/acme/rigor/pull/7" };
        const half = run(whole, part("one", ["Check one."], closed), part("two", ["Check two."]));
        expect(half.get(large)?.attrs).toMatchObject({ claimable: false, after: ["target.proposed.octocat.two"] });
        const all = run(whole, part("one", ["Check one."], closed), part("two", ["Check two."], closed));
        expect(all.get(large)?.attrs.claimable).toBe(true);
        expect(all.get(large)?.attrs.after).toBeUndefined();
        expect(all.has(split)).toBe(false);
      });

      it("gives no target for an open part of a large target that is not open", () => {
        const done = { ...whole, attrs: { ...whole.attrs, closed_by: "https://github.com/acme/rigor/pull/9" } };
        const targets = run(done, part("one", ["Check one."]), part("two", ["Check two."]));
        expect([...targets.keys()].filter((id) => id.startsWith("target.proposed."))).toEqual([]);
      });
    });

    it("gives proposed targets that agree with the grammar, and a second run gives the same targets", () => {
      const ontology = ontologyOf([...records, proposal("weights"), proposal("ranks")]);
      const first = targetsOf(ontology);
      expect(checkOntology(ontologyOf([...records, proposal("weights"), proposal("ranks"), ...first]))).toEqual([]);
      expect(targetsOf(ontologyOf([...records, proposal("weights"), proposal("ranks"), ...first]))).toEqual(first);
    });
  });
});

/** This function gives each enum of a field `gap` in a JSON value, with its path. */
function gapEnums(value: unknown, path = ""): [string, unknown[]][] {
  if (Array.isArray(value)) return value.flatMap((item, index) => gapEnums(item, `${path}/${index}`));
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, item]): [string, unknown[]][] => {
    const own: [string, unknown[]][] = key === "gap" && typeof item === "object" && item !== null && Array.isArray((item as { enum?: unknown }).enum) ? [[`${path}/gap`, (item as { enum: unknown[] }).enum]] : [];
    return [...own, ...gapEnums(item, `${path}/${key}`)];
  });
}

describe("the kinds of gap", () => {
  it("are one list with no repeat", () => {
    expect(new Set(GAPS).size).toBe(GAPS.length);
  });

  it("are the kinds of the gap enum of the grammar and of each file that the engine makes from it", () => {
    const root = findRoot(import.meta.dirname) ?? ".";
    for (const file of ["schema/grammar.json", "schema/engine/jsonschema.json", "schema/engine/registry.json"]) {
      const enums = gapEnums(JSON.parse(readFileSync(join(root, file), "utf8")));
      expect(enums.length, file).toBe(1);
      for (const [path, kinds] of enums) expect([...kinds].sort(), `${file}${path}`).toEqual([...GAPS].sort());
    }
  });
});
