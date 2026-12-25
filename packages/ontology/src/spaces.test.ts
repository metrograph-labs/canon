import { readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createPrinter } from "@mark1russell7/text/print";
import { afterAll, describe, expect, it } from "vitest";
import { checkOntology } from "./check.ts";
import { findRoot, runCli } from "./cli.ts";
import { smallOntology } from "./fixtures/small-ontology.ts";
import { pathOfId } from "./ids.ts";
import { readOntology } from "./load.ts";
import {
  commonGuards,
  CORE_SPACE_ID,
  dependencyVerdict,
  type Guard,
  type GuardGap,
  guardGapsOf,
  GUARDS,
  importPoliciesOf,
  importPolicyOf,
  isAtLeastAsStrict,
  MERGE_RULES,
  missingGuards,
  resultTrustOf,
  spaceOf,
  spaceOfRepositories,
  spacesOf,
  vetsOf,
} from "./spaces.ts";
import type { BranchMergeRule, EdgeRecord, EntityRecord, Ontology } from "./types.ts";

const root = findRoot(import.meta.dirname) ?? ".";
const base = readOntology(root);
// The commands read a copy with few rows in each fact set. No space comes from a fact set.
const small = smallOntology(root, "canon-spaces");
afterAll(() => rmSync(small, { recursive: true, force: true }));

function ontologyOf(...records: readonly EntityRecord[]): Ontology {
  return { ...base, records: records.map((record) => ({ path: pathOfId(record.id), record })) };
}

function space(name: string, merge: string, guards: readonly string[], accounts?: readonly string[]): EntityRecord {
  return { id: `space.${name}`, kind: "space", attrs: { title: name, summary: `The space ${name}.`, merge, guards, ...(accounts === undefined ? {} : { accounts }) } };
}

function repository(owner: string, name: string, inSpace?: string, attrs: Readonly<Record<string, unknown>> = {}): EntityRecord {
  const edges: readonly EdgeRecord[] = inSpace === undefined ? [] : [{ type: "in-space", to: `space.${inSpace}` }];
  return { id: `repository.${owner}.${name}`, kind: "repository", attrs: { owner, name, url: `https://github.com/${owner}/${name}`, exists: true, ...attrs }, edges };
}

function npmPackage(name: string, repositoryId: string, dependsOn: readonly string[] = []): EntityRecord {
  return {
    id: `package.npm.${name}`,
    kind: "package",
    attrs: { name, registry: "npm", purl: `pkg:npm/${name}`, state: "published" },
    edges: [{ type: "part-of", to: repositoryId }, ...dependsOn.map((to) => ({ type: "depends-on", to: `package.npm.${to}` }))],
  };
}

const SHA = "a".repeat(64);

function vet(name: string, version: string, guards: readonly Guard[], about = `package.npm.${name}`): EntityRecord {
  return {
    id: `vet.npm.${name}`,
    kind: "vet",
    attrs: { purl: `pkg:npm/${name}${version === "" ? "" : `@${version}`}`, sha256: SHA, guards: guards.map((guard) => ({ guard, evidence: "https://github.com/acme/runs/actions/runs/1" })) },
    edges: [{ type: "about", to: about }],
  };
}

function result(repositoryName: string, about: readonly string[], attrs: Readonly<Record<string, unknown>> = {}): EntityRecord {
  return {
    id: "result.acme.run",
    kind: "result",
    attrs: { summary: "A run.", repository: repositoryName, commit: "0".repeat(40), runtime: "node-26", run: ["node", "main.js"], limitSeconds: 60, output: { sha256: SHA, bytes: 1 }, check: ["node", "check.js"], ...attrs },
    edges: about.map((to) => ({ type: "about", to })),
  };
}

const messagesOf = (...records: readonly EntityRecord[]): readonly string[] => checkOntology(ontologyOf(...records)).map((problem) => problem.message);

/** Each set of the first `count` guards. The tests read each case, so they need no random input. */
const guardSets = (count: number): readonly (readonly Guard[])[] => Array.from({ length: 2 ** count }, (_, bits) => GUARDS.slice(0, count).filter((_guard, at) => ((bits >> at) & 1) === 1));
const asStrict = (a: readonly Guard[], b: readonly Guard[]): boolean => isAtLeastAsStrict({ guards: a }, { guards: b });

describe("the order of strictness", () => {
  it("is a partial order on the sets of guards", () => {
    const sets = guardSets(4);
    let failures = 0;
    for (const a of sets) {
      if (!asStrict(a, a)) failures++;
      for (const b of sets) {
        if (asStrict(a, b) && asStrict(b, a) && a !== b) failures++;
        for (const c of sets) if (asStrict(a, b) && asStrict(b, c) && !asStrict(a, c)) failures++;
      }
    }
    expect(failures).toBe(0);
    expect(asStrict(["ci"], ["speed"]) || asStrict(["speed"], ["ci"])).toBe(false);
  });

  it("gives a path the largest set of guards that each space of it has", () => {
    const sets = guardSets(4);
    let failures = 0;
    for (const a of sets) {
      for (const b of sets) {
        const common = commonGuards([a, b]);
        if (!asStrict(a, common) || !asStrict(b, common)) failures++;
        for (const c of sets) if (asStrict(a, c) && asStrict(b, c) && !asStrict(common, c)) failures++;
      }
    }
    expect(failures).toBe(0);
  });

  it("lets a package use a space with no more checks only when that space is as strict", () => {
    const sets = guardSets(5);
    for (const from of sets) {
      for (const to of sets) {
        const verdict = dependencyVerdict({ guards: from }, { guards: to }, { package: "package.npm.a" }, []);
        expect(verdict).toEqual({ verdict: asStrict(to, from) ? "as-strict" : "missing", missing: missingGuards(from, to) });
      }
    }
  });

  it("makes each merge rule stricter than the one before it", () => {
    expect(isAtLeastAsStrict({ guards: MERGE_RULES.review }, { guards: MERGE_RULES.checks })).toBe(true);
    expect(isAtLeastAsStrict({ guards: MERGE_RULES.checks }, { guards: MERGE_RULES.open })).toBe(true);
    expect(isAtLeastAsStrict({ guards: MERGE_RULES.open }, { guards: MERGE_RULES.checks })).toBe(false);
    expect(isAtLeastAsStrict({ guards: MERGE_RULES.checks }, { guards: MERGE_RULES.review })).toBe(false);
  });

  it("gives no trust to a path with no repository", () => {
    expect(commonGuards([])).toEqual([]);
  });
});

describe("spaceOf", () => {
  it("adds the guards of the merge rule, in the order of the guards", () => {
    expect(spaceOf(space("strict", "review", ["speed", "ci"]))?.guards).toEqual(["ci", "speed", "pull-request", "review"]);
    expect(spaceOf(space("open", "open", []))?.guards).toEqual([]);
  });

  it("gives undefined for a different kind and for a rule that is not a merge rule", () => {
    expect(spaceOf(repository("acme", "code"))).toBeUndefined();
    expect(spaceOf(space("odd", "toString", []))).toBeUndefined();
  });

  it("has the guards and the merge rules of the grammar", () => {
    const properties = base.grammar.kinds.find((kind) => kind.name === "space")?.attributes["properties"] as Readonly<Record<string, { readonly enum?: readonly string[] }>>;
    expect(base.grammar.$defs["guard"]?.["enum"]).toEqual([...GUARDS]);
    expect(properties["merge"]?.enum).toEqual(Object.keys(MERGE_RULES));
  });
});

describe("the vet of a dependency", () => {
  const strict = { guards: ["ci", "security", "pull-request"] as const };
  const pin = { version: "1.2.3", sha256: SHA };
  const vets = vetsOf(ontologyOf(vet("loose", "1.2.3", ["ci", "security"])));

  it("covers the exact version and hash that it names, and no other", () => {
    const verdict = (more: Partial<typeof pin>, name = "package.npm.loose"): string => dependencyVerdict(strict, undefined, { package: name, pin: { ...pin, ...more } }, vets).verdict;
    expect(verdict({})).toBe("vetted");
    expect(verdict({ version: "1.2.4" })).toBe("missing");
    expect(verdict({ sha256: "b".repeat(64) })).toBe("missing");
    expect(verdict({}, "package.npm.other")).toBe("missing");
    expect(dependencyVerdict(strict, undefined, { package: "package.npm.loose" }, vets).verdict).toBe("missing");
  });

  it("does not cover a guard that it did not run", () => {
    expect(dependencyVerdict({ guards: [...strict.guards, "review"] }, undefined, { package: "package.npm.loose", pin }, vets)).toEqual({ verdict: "missing", missing: ["ci", "security", "pull-request", "review"] });
  });
});

describe("the check of the spaces", () => {
  const strict = space("strict", "checks", ["ci"], ["Acme"]);
  const open = space("open", "open", []);

  it("accepts a repository of an account of the space, and each account in a space with no list", () => {
    expect(messagesOf(strict, open, repository("acme", "code", "strict"), repository("person", "own", "open"))).toEqual([]);
  });

  it("refuses a repository of a different account, and a repository in two spaces", () => {
    expect(messagesOf(strict, repository("person", "own", "strict")).join()).toMatch(/The account person is not an account of space\.strict/);
    const two = { ...repository("acme", "code"), edges: [{ type: "in-space", to: "space.strict" }, { type: "in-space", to: "space.open" }] };
    expect(messagesOf(strict, open, two).join()).toMatch(/has the same from/);
  });

  it("refuses a list of guards that names a guard of the merge rules", () => {
    expect(messagesOf(space("odd", "open", ["ci", "review"])).join()).toMatch(/gives the guard review/);
  });

  it("refuses a package that depends on a less strict space, until a vet covers it", () => {
    const records = [strict, open, repository("acme", "code", "strict"), repository("person", "own", "open"), npmPackage("tool", "repository.acme.code", ["loose"]), npmPackage("loose", "repository.person.own")];
    expect(messagesOf(...records).join()).toMatch(/package\.npm\.loose is not in a space with the guards ci, pull-request of space\.strict/);
    expect(messagesOf(...records, vet("loose", "1.2.3", ["security"])).join()).toMatch(/is not in a space with the guards/);
    expect(messagesOf(...records, vet("loose", "1.2.3", ["ci"]))).toEqual([]);
  });

  it("accepts a package that depends on a stricter space", () => {
    expect(messagesOf(strict, open, repository("acme", "code", "strict"), repository("person", "own", "open"), npmPackage("tool", "repository.acme.code"), npmPackage("loose", "repository.person.own", ["tool"]))).toEqual([]);
  });

  it("refuses a vet with no exact version, and a vet about a different package", () => {
    const records = [repository("person", "own"), npmPackage("loose", "repository.person.own"), npmPackage("other", "repository.person.own")];
    expect(messagesOf(...records, vet("loose", "", ["ci"])).join()).toMatch(/no exact version/);
    expect(messagesOf(...records, vet("loose", "1.2.3", ["ci"], "package.npm.other")).join()).toMatch(/A vet is about one package/);
  });
});

describe("the certificate of a result", () => {
  const code = repository("acme", "code");
  const certificate = { url: "https://github.com/acme/code/releases/download/v1/ledger.txt", searchSeconds: 551 };

  it("is a release file of the repository of the code, with a check command", () => {
    const messages = (attrs: Readonly<Record<string, unknown>>): string => messagesOf(code, npmPackage("tool", code.id), result("acme/code", [code.id], attrs)).join();
    expect(messages({ certificate })).toBe("");
    expect(messages({ certificate, check: undefined })).toMatch(/no check command/);
    expect(messages({ certificate: { ...certificate, url: "https://github.com/other/code/releases/download/v1/ledger.txt" } })).toMatch(/not a file of a release of acme\/code/);
    expect(messages({ certificate: { ...certificate, url: "https://example.org/ledger.txt" } })).toMatch(/pattern/);
  });
});

describe("importPolicyOf", () => {
  const INTEGRITY = `sha512-${"A".repeat(86)}==`;
  const strict = space("strict", "checks", ["ci", "security"]);
  const free = space("free", "open", ["ci"]);
  const records = [strict, free, repository("acme", "code", "strict"), repository("acme", "lab", "free"), repository("person", "own"), npmPackage("code", "repository.acme.code"), npmPackage("lab", "repository.acme.lab"), npmPackage("own", "repository.person.own")];
  const withIntegrity = (record: EntityRecord): EntityRecord => ({ ...record, attrs: { ...record.attrs, integrity: INTEGRITY } });

  it("gives the guards of each space, the space of each package and the space of the repository", () => {
    const planned = npmPackage("later", "repository.acme.lab");
    const policy = importPolicyOf(ontologyOf(...records, { ...planned, attrs: { ...planned.attrs, state: "planned" } }), "Acme/Code");
    expect(policy).toEqual({
      space: "space.strict",
      guards: { "space.free": ["ci"], "space.strict": ["ci", "security", "pull-request"] },
      packages: { code: "space.strict", lab: "space.free", own: null },
      vets: [],
    });
    expect(importPolicyOf(ontologyOf(...records), "person/own")).toBeUndefined();
    expect(importPolicyOf(ontologyOf(...records), "")).toBeUndefined();
  });

  it("gives a vet with the hash of a lockfile, and leaves out a vet with no such hash", () => {
    const vetted = withIntegrity(vet("lab", "1.2.0", ["security"]));
    expect(messagesOf(...records, vetted)).toEqual([]);
    expect(importPolicyOf(ontologyOf(...records, vetted), "Acme/Code")?.vets).toEqual([{ package: "lab", version: "1.2.0", integrity: INTEGRITY, guards: ["security", "pull-request"] }]);
    expect(importPolicyOf(ontologyOf(...records, vet("lab", "1.2.0", ["security"])), "Acme/Code")?.vets).toEqual([]);
    const bad = { ...vetted, attrs: { ...vetted.attrs, integrity: "sha1-abc" } };
    expect(messagesOf(...records, bad).join("\n")).toMatch(/integrity/);
  });
});

describe("resultTrustOf", () => {
  const strict = space("strict", "checks", ["ci", "speed"]);
  const loose = space("loose", "open", ["ci"]);

  it("has the guards of the weakest space on the path of the result", () => {
    const records = [strict, loose, repository("acme", "code", "strict"), repository("person", "own", "loose"), npmPackage("tool", "repository.acme.code", ["part"]), npmPackage("part", "repository.person.own")];
    const f: EntityRecord = { id: "function.acme.solve", kind: "function", attrs: {}, edges: [{ type: "part-of", to: "package.npm.tool" }] };
    expect(resultTrustOf(ontologyOf(...records, result("Acme/Code", [])))[0]).toMatchObject({ guards: ["ci", "speed", "pull-request"], spaces: ["space.strict"] });
    expect(resultTrustOf(ontologyOf(...records, f, result("Acme/Code", [f.id])))[0]).toEqual({
      result: "result.acme.run",
      repositories: ["repository.acme.code", "repository.person.own"],
      spaces: ["space.loose", "space.strict"],
      guards: ["ci"],
      outside: [],
    });
  });

  it("gives no guard to a result with a repository in no space, and names the repository", () => {
    expect(resultTrustOf(ontologyOf(strict, result("person/own", [])))[0]).toMatchObject({ guards: [], outside: ["person/own"] });
  });
});

describe("guardGapsOf", () => {
  const strict = space("strict", "review", ["ci", "security", "speed"]);
  const read = (necessary: boolean, rule?: BranchMergeRule): Readonly<Record<string, unknown>> => ({
    test_gates: { necessary_checks: ["CI OK", "Security OK"], ...(rule === undefined ? {} : { merge_rule: rule }), gates: { speed: { exists: true, necessary } } },
  });
  const gapsOf = (...repositories: readonly EntityRecord[]): readonly GuardGap[] => guardGapsOf(ontologyOf(strict, ...repositories));

  it("names each guard that the last read does not show, and tells when there is no read", () => {
    const reviewed = { pull_request: true, approvals: 1 };
    expect(gapsOf(repository("acme", "whole", "strict", read(true, reviewed)), repository("acme", "part", "strict", read(false, reviewed)), repository("acme", "new", "strict"), repository("acme", "out"))).toEqual([
      { repository: "repository.acme.new", space: "space.strict", guards: ["ci", "security", "speed", "pull-request", "review"], noRead: true },
      { repository: "repository.acme.part", space: "space.strict", guards: ["speed"], noRead: false },
    ]);
  });

  it("compares the merge rule of the branch with the merge rule of the space", () => {
    const guardsFor = (rule: BranchMergeRule): readonly string[] => gapsOf(repository("acme", "code", "strict", read(true, rule))).flatMap((gap) => gap.guards);
    expect(guardsFor({ pull_request: true, approvals: 2 })).toEqual([]);
    expect(guardsFor({ pull_request: true, approvals: 0 })).toEqual(["review"]);
    expect(guardsFor({ pull_request: false, approvals: 0 })).toEqual(["pull-request", "review"]);
  });

  it("gives a second row for the merge rule when only the checks have a read", () => {
    expect(gapsOf(repository("acme", "code", "strict", read(false)))).toEqual([
      { repository: "repository.acme.code", space: "space.strict", guards: ["speed"], noRead: false },
      { repository: "repository.acme.code", space: "space.strict", guards: ["pull-request", "review"], noRead: true },
    ]);
  });
});

describe("importPoliciesOf", () => {
  const INTEGRITY = `sha512-${"A".repeat(86)}==`;
  const strict = space("strict", "checks", ["ci", "security"]);
  const free = space("free", "open", ["ci"]);
  const packages = [npmPackage("code", "repository.acme.Code"), npmPackage("lab", "repository.acme.lab"), npmPackage("own", "repository.person.own")];
  const records = [strict, free, repository("acme", "Code", "strict"), repository("acme", "lab", "free"), repository("person", "own"), ...packages];

  it("names only the packages that each repository cannot import without a vet", () => {
    const policies = importPoliciesOf(ontologyOf(...records));
    expect(Object.keys(policies)).toEqual(["acme/code", "acme/lab"]);
    expect(policies["acme/code"]).toMatchObject({ space: "space.strict", packages: { lab: "space.free", own: null }, vets: [] });
    expect(policies["acme/lab"]).toMatchObject({ space: "space.free", packages: { own: null }, vets: [] });
  });

  it("keeps the vet of a less strict package, and changes for no package of an equal space", () => {
    const vetted = vet("lab", "1.2.0", ["security"]);
    const withVet = [...records, { ...vetted, attrs: { ...vetted.attrs, integrity: INTEGRITY } }];
    const policies = importPoliciesOf(ontologyOf(...withVet));
    expect(Object.values(policies).map((policy) => policy.vets.map((each) => each.package))).toEqual([["lab"], []]);
    expect(importPoliciesOf(ontologyOf(...withVet, npmPackage("more", "repository.acme.Code")))).toEqual(policies);
  });

  it("reads the records a fixed number of times, for any count of repositories", () => {
    const readsFor = (count: number): number => {
      const ontology = ontologyOf(...records, ...Array.from({ length: count }, (_, at) => repository("acme", `more-${String(at)}`, "strict")));
      let reads = 0;
      const counted = { get records() { reads += 1; return ontology.records; } };
      expect(Object.keys(importPoliciesOf(counted))).toHaveLength(count + 2);
      return reads;
    };
    expect(readsFor(40)).toBe(readsFor(1));
  });

  it("gives each home of canon its policy, with a reason for each package that it names", () => {
    const policies = importPoliciesOf(base);
    expect(Object.keys(policies)).toHaveLength(spaceOfRepositories(base).size);
    for (const [slug, policy] of Object.entries(policies)) {
      const full = importPolicyOf(base, slug);
      expect(full).toMatchObject(policy);
      for (const [name, own] of Object.entries(full?.packages ?? {})) expect([slug, name, Object.hasOwn(policy.packages, name)]).toEqual([slug, name, own !== CORE_SPACE_ID]);
    }
  });
});

describe("the spaces of the repository", () => {
  it("puts each home that exists in the core, and no other repository", () => {
    const homes = base.records.filter(({ record }) => record.kind === "repository" && record.attrs["exists"] === true && record.edges?.some((edge) => edge.type === "home-of") === true).map(({ record }) => record.id);
    expect(homes.length).toBeGreaterThan(0);
    expect([...spaceOfRepositories(base)].map(([id, own]) => `${id} ${own.id}`).sort()).toEqual(homes.map((id) => `${id} ${CORE_SPACE_ID}`).sort());
    expect(spacesOf(base).get(CORE_SPACE_ID)?.merge).toBe("checks");
  });

  // A search runs on the runners of its own account. A runner label of a different account in a workflow breaks that rule.
  it("sends no job of canon to a runner of a different account", () => {
    const folder = join(root, ".github/workflows");
    const labels = readdirSync(folder).flatMap((name) => [...readFileSync(join(folder, name), "utf8").matchAll(/^\s*runs-on:\s*(.+?)\s*$/gm)].map((match) => match[1]));
    expect(labels.length).toBeGreaterThan(0);
    expect([...new Set(labels)]).toEqual(["ubuntu-latest"]);
  });

  it("shows the spaces and the trust of each result in the command line", async () => {
    let out = "";
    const sink = { write: (text: string) => (out += text) };
    expect(await runCli(["spaces"], createPrinter({ out: sink, err: sink }), small)).toBe(0);
    expect(out).toContain(CORE_SPACE_ID);
    out = "";
    expect(await runCli(["spaces", "--json"], createPrinter({ out: sink, err: sink }), small)).toBe(0);
    const json = JSON.parse(out) as { readonly spaces: readonly { readonly id: string; readonly repositories: readonly string[] }[]; readonly trust: readonly unknown[] };
    expect(json.spaces[0]?.repositories.length).toBe(spaceOfRepositories(base).size);
    expect(json.trust).toEqual(resultTrustOf(base));
  });

  it("gives the import policy of a home in the command line, and fails for a repository in no space", async () => {
    let out = "";
    const sink = { write: (text: string) => (out += text) };
    const printer = createPrinter({ out: sink, err: sink });
    expect(await runCli(["spaces", "--policy", "mark1russell7/collections"], printer, small)).toBe(0);
    const policy = JSON.parse(out) as { readonly space: string; readonly packages: Readonly<Record<string, string | null>> };
    expect(policy.space).toBe(CORE_SPACE_ID);
    expect(policy.packages["@mark1russell7/collections"]).toBe(CORE_SPACE_ID);
    out = "";
    expect(await runCli(["spaces", "--policy", "nobody/none"], printer, small)).toBe(2);
    expect(out).toContain("nobody/none is in no space of canon");
    expect(await runCli(["spaces", "--policy"], printer, small)).toBe(2);
  });
});
