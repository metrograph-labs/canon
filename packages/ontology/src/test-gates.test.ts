import type { HomeAnswer } from "@mark1russell7/conventions";
import { describe, expect, it } from "vitest";
import { checkOntology } from "./check.ts";
import { findRoot } from "./cli.ts";
import { pathOfId } from "./ids.ts";
import { readOntology } from "./load.ts";
import type { UrlAnswers } from "./polite.ts";
import { targetsOf } from "./targets.ts";
import { branchChecksOf, branchUrl, checkMatches, classicChecksOf, fileUrl, type GateRepository, gateRepositoriesOf, gatesOf, mergeRuleOf, readTestGates, rulesUrl, treeOf, treeUrl, withTestGates } from "./test-gates.ts";
import type { EntityRecord, TestGates } from "./types.ts";

// The answers below have the shapes of the recorded answers of GitHub: a git tree, the rules of a branch and raw files.

/** This function gives the answer of GitHub for a tree with the files `paths`. The content id of a file is its text. */
function treeAnswer(files: Readonly<Record<string, string>>, truncated = false): HomeAnswer {
  const tree = Object.entries(files).map(([path, sha]) => ({ path, mode: "100644", type: "blob", sha, size: 10, url: `https://api.github.com/x/${sha}` }));
  return { text: JSON.stringify({ sha: "0123", url: "https://api.github.com/x", tree: [{ path: ".github", mode: "040000", type: "tree", sha: "d1" }, ...tree], truncated }) } as HomeAnswer;
}

/** This function gives the answer of GitHub for the rules of a branch with the necessary checks `checks`. */
function rulesAnswer(checks: readonly string[]): HomeAnswer {
  const required = checks.map((context) => ({ context, integration_id: 15368 }));
  return {
    text: JSON.stringify([
      { type: "deletion", ruleset_source_type: "Repository", ruleset_source: "acme/x", ruleset_id: 1 },
      { type: "required_status_checks", parameters: { strict_required_status_checks_policy: false, do_not_enforce_on_create: false, required_status_checks: required }, ruleset_source_type: "Repository", ruleset_source: "acme/x", ruleset_id: 1 },
    ]),
  } as HomeAnswer;
}

/**
 * This function gives the answer of GitHub for a branch. With no checks, the branch has no classic protection. The
 * checks go half in the old field `contexts` and half in the field `checks`, as GitHub gives them.
 */
function branchAnswer(checks?: readonly string[], level = "non_admins"): HomeAnswer {
  if (checks === undefined) return { text: JSON.stringify({ name: "main", protected: true, protection: { enabled: false, required_status_checks: { enforcement_level: "off", contexts: [], checks: [] } } }) } as HomeAnswer;
  const half = Math.ceil(checks.length / 2);
  const required = { enforcement_level: level, contexts: checks.slice(0, half), checks: checks.slice(half).map((context) => ({ context, app_id: 15368 })) };
  return { text: JSON.stringify({ name: "main", protected: true, protection: { enabled: true, required_status_checks: required } }) } as HomeAnswer;
}

const ok = (text: string): HomeAnswer => ({ text }) as HomeAnswer;

const CI = `name: CI
on:
  pull_request:
jobs:
  ci:
    uses: mark1russell7/template/.github/workflows/reusable-ci.yml@0123abc # main
  ci-ok:
    name: CI OK
    if: \${{ !cancelled() }}
    needs: [ci]
    runs-on: ubuntu-latest
    steps:
      - uses: mark1russell7/template/.github/actions/gate-summary@0123abc # main
`;

const MUTATION_PR = `name: Mutation
on:
  pull_request:
jobs:
  mutation:
    uses: mark1russell7/template/.github/workflows/reusable-mutation.yml@0123abc # main
    with:
      changed: \${{ github.event.pull_request.number }}
  mutation-ok:
    name: Mutation OK
    needs: mutation
    runs-on: ubuntu-latest
`;

const MUTATION_WEEKLY = `on:
  schedule:
    - cron: "5 4 * * 1"
jobs:
  mutation:
    uses: mark1russell7/template/.github/workflows/reusable-mutation.yml@0123abc # main
    with:
      lane: tools/lane.json
`;

const SPEED = `name: Speed gate
on:
  pull_request:
jobs:
  bench:
    name: Speed gates \${{ matrix.rep }}
    strategy:
      matrix:
        rep: [1, 2]
    runs-on: ubuntu-latest
    steps:
      - run: pnpm --filter @acme/core run bench:gate | tee gates.txt
  speed-ok:
    name: Speed gate OK
    needs: [bench]
    runs-on: ubuntu-latest
    steps:
      - uses: mark1russell7/template/.github/actions/gate-summary@0123abc # main
        with:
          needs: \${{ toJSON(needs) }}
          gate: speed
`;

const RIGS = `on:
  pull_request:
jobs:
  rigs:
    uses: mark1russell7/template/.github/workflows/reusable-rigs.yml@0123abc # main
`;

const PACKAGE_ALL = JSON.stringify({ name: "@acme/core", devDependencies: { "fast-check": "^4.0.0", "@mark1russell7/rigor-bench": "^0.3.0" } });
const PACKAGE_NONE = JSON.stringify({ name: "@acme/none", dependencies: { "@mark1russell7/text": "^0.0.30" } });

const full: GateRepository = { owner: "acme", name: "full", branch: "main" };
const bare: GateRepository = { owner: "acme", name: "bare", branch: "main" };
const weekly: GateRepository = { owner: "acme", name: "weekly", branch: "trunk" };
const gone: GateRepository = { owner: "acme", name: "gone", branch: "main" };
const large: GateRepository = { owner: "acme", name: "large", branch: "main" };

/** The recorded answers of the five repositories, by URL. */
const ANSWERS: ReadonlyMap<string, HomeAnswer> = new Map([
  // A repository with each gate, and each gate is a necessary check.
  [treeUrl(full), treeAnswer({ "mutation.json": "l1", "docs/rigs.json": "r1", ".github/workflows/ci.yml": "ci", ".github/workflows/mutation.yml": "mp", ".github/workflows/speed.yml": "sp", ".github/workflows/rigs.yml": "rg", "package.json": "p0", "packages/core/package.json": "pa", "node_modules/fast-check/package.json": "nm", "packages/core/test/fixtures/package.json": "fx" })],
  [rulesUrl(full), rulesAnswer(["CI OK", "Mutation OK", "Speed gate OK", "rigs / Rig records"])],
  [branchUrl(full), branchAnswer()],
  [fileUrl(full, ".github/workflows/ci.yml"), ok(CI)],
  [fileUrl(full, ".github/workflows/mutation.yml"), ok(MUTATION_PR)],
  [fileUrl(full, ".github/workflows/speed.yml"), ok(SPEED)],
  [fileUrl(full, ".github/workflows/rigs.yml"), ok(RIGS)],
  [fileUrl(full, "package.json"), ok(PACKAGE_NONE)],
  [fileUrl(full, "packages/core/package.json"), ok(PACKAGE_ALL)],
  // A repository with no gate. Its ci.yml has the same content id as the ci.yml of full, so the read asks for it once.
  [treeUrl(bare), treeAnswer({ ".github/workflows/ci.yml": "ci", "package.json": "pn" })],
  [rulesUrl(bare), ok("[]")],
  [branchUrl(bare), branchAnswer(["Build"], "off")],
  [fileUrl(bare, "package.json"), ok(PACKAGE_NONE)],
  // A repository whose mutation gate is a weekly workflow, so no necessary check holds it. Its rules give a 404.
  [treeUrl(weekly), treeAnswer({ "tools/lane.json": "l2", ".github/workflows/mutation-weekly.yml": "mw", ".github/workflows/ci.yml": "ci", "package.json": "pw" })],
  [rulesUrl(weekly), { error: "HTTP 404" } as HomeAnswer],
  [branchUrl(weekly), branchAnswer()],
  [fileUrl(weekly, ".github/workflows/mutation-weekly.yml"), ok(MUTATION_WEEKLY)],
  [fileUrl(weekly, "package.json"), ok(PACKAGE_ALL)],
  // A repository whose tree gives a 404.
  [treeUrl(gone), { error: "HTTP 404" } as HomeAnswer],
  [rulesUrl(gone), { error: "HTTP 404" } as HomeAnswer],
  // A repository with a truncated tree, which has no mutation.json in the part that GitHub gave. Its classic protection
  // gives two more necessary checks.
  [treeUrl(large), treeAnswer({ ".github/workflows/ci.yml": "ci", "package.json": "pn" }, true)],
  [rulesUrl(large), rulesAnswer(["CI OK"])],
  [branchUrl(large), branchAnswer(["Lint", "CI OK", "Legacy"])],
]);

/** This function reads the test gates of the five repositories with a fake fetch, and keeps each list of URLs. */
async function readAll(): Promise<{ gates: ReadonlyMap<string, TestGates>; rounds: (readonly string[])[] }> {
  const rounds: (readonly string[])[] = [];
  const fetch = (urls: readonly string[]): UrlAnswers => {
    rounds.push(urls);
    return new Map(urls.map((url) => [url, ANSWERS.get(url) ?? ({ error: "HTTP 404" } as HomeAnswer)]));
  };
  const gates = await readTestGates([full, bare, weekly, gone, large], fetch, () => Date.UTC(2026, 11, 3, 12, 7, 41, 250));
  return { gates, rounds };
}

describe("readTestGates", () => {
  it("makes one tree, one rules and one branch request for each repository, then asks once for each content id", async () => {
    const { rounds } = await readAll();
    expect(rounds).toHaveLength(2);
    expect(rounds[0]).toHaveLength(15);
    expect(rounds[0]?.filter((url) => url.endsWith("/branches/main") || url.endsWith("/branches/trunk"))).toEqual([full, bare, weekly, gone, large].map(branchUrl));
    expect(rounds[0]?.filter((url) => url.includes("/git/trees/"))).toEqual([full, bare, weekly, gone, large].map(treeUrl));
    expect(rounds[0]?.[0]).toBe("https://api.github.com/repos/acme/full/git/trees/main?recursive=1");
    const second = rounds[1] ?? [];
    expect(second.filter((url) => url.endsWith("/ci.yml"))).toEqual([fileUrl(full, ".github/workflows/ci.yml")]);
    expect(second.some((url) => url.includes("node_modules") || url.includes("fixtures"))).toBe(false);
    expect(second.every((url) => url.startsWith("https://raw.githubusercontent.com/"))).toBe(true);
  });

  it("gives each gate of a repository with all gates, and each gate is necessary", async () => {
    const read = (await readAll()).gates.get("repository.acme.full");
    expect(read).toMatchObject({ read_at: "2026-12-03T12:07:41Z", branch: "main", necessary_checks: ["CI OK", "Mutation OK", "Speed gate OK", "rigs / Rig records"] });
    expect(read?.gates).toEqual({
      mutation: { exists: true, necessary: true, files: [".github/workflows/mutation.yml", "mutation.json"], checks: ["Mutation OK", "mutation / *"] },
      property: { exists: true, necessary: true, files: ["packages/core/package.json"], checks: ["CI OK", "ci / *"] },
      speed: { exists: true, necessary: true, files: [".github/workflows/speed.yml", "packages/core/package.json"], checks: ["Speed gate OK"] },
      rigs: { exists: true, necessary: true, files: [".github/workflows/rigs.yml", "docs/rigs.json"], checks: ["rigs / *"] },
    });
  });

  it("gives each gate of a repository with no gate as absent, with its missing parts", async () => {
    const read = (await readAll()).gates.get("repository.acme.bare");
    expect(read?.necessary_checks).toEqual([]);
    expect(read?.gates.mutation).toEqual({ exists: false, missing: ["the lane file `mutation.json`", "a job that calls `reusable-mutation.yml` of `mark1russell7/template`"] });
    expect(read?.gates.property).toEqual({ exists: false, missing: ["a package file that names `fast-check` or `@mark1russell7/rigor-testkit` in its dependencies"] });
    expect(read?.gates.speed).toMatchObject({ exists: false });
    expect(read?.gates.speed.missing).toHaveLength(2);
    expect(read?.gates.rigs).toMatchObject({ exists: false });
  });

  it("finds the lane of the input of the caller, and a rules 404 is a no read of necessary, not a false", async () => {
    const read = (await readAll()).gates.get("repository.acme.weekly");
    expect(read?.branch).toBe("trunk");
    expect(read?.necessary_checks).toBeUndefined();
    expect(read?.gates.mutation).toEqual({ exists: true, files: [".github/workflows/mutation-weekly.yml", "tools/lane.json"], checks: ["mutation / *"], no_read: "GitHub gave HTTP 404 for the rules of the branch." });
    expect(read?.gates.mutation.necessary).toBeUndefined();
  });

  it("gives a no read for each gate when the tree gives a 404 or a truncated tree, never absent", async () => {
    const { gates } = await readAll();
    for (const id of ["repository.acme.gone", "repository.acme.large"]) {
      for (const gate of Object.values(gates.get(id)?.gates ?? {})) {
        expect(gate.exists).toBeUndefined();
        expect(gate.no_read).toBeDefined();
      }
    }
    expect(gates.get("repository.acme.gone")?.gates.mutation.no_read).toBe("GitHub gave HTTP 404 for the tree of the branch.");
    expect(gates.get("repository.acme.large")?.gates.mutation.no_read).toMatch(/truncated tree/);
  });

  it("joins the checks of the rulesets and of the classic protection (C42)", async () => {
    const { gates } = await readAll();
    expect(gates.get("repository.acme.large")?.necessary_checks).toEqual(["CI OK", "Legacy", "Lint"]);
    expect(gates.get("repository.acme.bare")?.necessary_checks).toEqual([]);
  });

  it("writes the merge rule of the branch, and no field when there is no read of it (C50)", async () => {
    const { gates } = await readAll();
    expect(gates.get("repository.acme.full")?.merge_rule).toEqual({ pull_request: false, approvals: 0 });
    // The rules of weekly give a 404, and the branch of large has classic protection.
    for (const name of ["weekly", "large"]) expect(gates.get(`repository.acme.${name}`)).not.toHaveProperty("merge_rule");
  });
});

describe("classicChecksOf and branchChecksOf (C42)", () => {
  it("reads the old field contexts and the field checks of an enforced protection", () => {
    expect(classicChecksOf(branchAnswer(["typecheck", "lint", "test"]))).toEqual({ checks: ["lint", "test", "typecheck"] });
  });

  it("gives no check for a branch with no classic protection, or with checks that are not enforced", () => {
    expect(classicChecksOf(branchAnswer())).toEqual({ checks: [] });
    expect(classicChecksOf(branchAnswer(["ci status"], "off"))).toEqual({ checks: [] });
    expect(classicChecksOf(ok(JSON.stringify({ name: "main", protected: false })))).toEqual({ checks: [] });
  });

  it("gives a no read for an error or an answer that is not a JSON object, never no check", () => {
    expect(classicChecksOf({ error: "HTTP 404" } as HomeAnswer)).toHaveProperty("no_read");
    expect(classicChecksOf(ok("[]"))).toHaveProperty("no_read");
    expect(classicChecksOf(undefined)).toHaveProperty("no_read");
  });

  it("gives a no read when one of the two sources has no read", () => {
    expect(branchChecksOf({ checks: ["a"] }, { checks: ["b", "a"] })).toEqual({ checks: ["a", "b"] });
    expect(branchChecksOf({ no_read: "rules" }, { checks: ["b"] })).toEqual({ no_read: "rules" });
    expect(branchChecksOf({ checks: ["a"] }, { no_read: "branch" })).toEqual({ no_read: "branch" });
  });
});

describe("mergeRuleOf (C50)", () => {
  const pull = (approvals: number): unknown => ({ type: "pull_request", parameters: { required_approving_review_count: approvals, dismiss_stale_reviews_on_push: false } });
  const rules = (...list: readonly unknown[]): HomeAnswer => ok(JSON.stringify(list));

  it("reads the largest count of approvals of the rules for a pull request", () => {
    expect(mergeRuleOf(rules({ type: "deletion" }, pull(0)), branchAnswer())).toEqual({ pull_request: true, approvals: 0 });
    expect(mergeRuleOf(rules(pull(2), pull(1)), branchAnswer())).toEqual({ pull_request: true, approvals: 2 });
  });

  it("gives an open branch only when no protection can hide a rule", () => {
    expect(mergeRuleOf(rulesAnswer(["CI OK"]), branchAnswer())).toEqual({ pull_request: false, approvals: 0 });
    expect(mergeRuleOf(rules(), branchAnswer(["CI OK"]))).toEqual({ no_read: "The branch has classic protection, and its public read does not show a rule for a pull request." });
    expect(mergeRuleOf(rules(), ok(JSON.stringify({ name: "main" })))).toHaveProperty("no_read");
  });

  it("gives a no read for an answer with an error, never an open branch", () => {
    const gone = { error: "HTTP 404" } as HomeAnswer;
    expect(mergeRuleOf(gone, branchAnswer())).toHaveProperty("no_read");
    expect(mergeRuleOf(rules(), gone)).toHaveProperty("no_read");
    expect(mergeRuleOf(undefined, undefined)).toHaveProperty("no_read");
  });
});

describe("gatesOf", () => {
  const tree = treeOf(treeAnswer({ ".github/workflows/speed.yml": "sp", ".github/workflows/ci.yml": "ci", "mutation.json": "l1", "package.json": "pa" }));
  if ("no_read" in tree) throw new Error(tree.no_read);
  const rules = { checks: ["CI OK"] };

  it("gives a gate that exists but is not a necessary check", () => {
    const gates = gatesOf(tree, new Map([[".github/workflows/speed.yml", ok(SPEED)], [".github/workflows/ci.yml", ok(CI)], ["package.json", ok(PACKAGE_ALL)]]), rules);
    expect(gates.speed).toMatchObject({ exists: true, necessary: false });
    expect(gates.property).toMatchObject({ exists: true, necessary: true });
  });

  it("gives a no read for a file with a 404, or a workflow that is not YAML, never absent", () => {
    const missing = gatesOf(tree, new Map([[".github/workflows/speed.yml", { error: "HTTP 404" } as HomeAnswer], [".github/workflows/ci.yml", ok(CI)], ["package.json", ok(PACKAGE_ALL)]]), rules);
    expect(missing.mutation).toEqual({ no_read: "GitHub gave HTTP 404 for the file .github/workflows/speed.yml." });
    expect(missing.speed.exists).toBeUndefined();
    expect(missing.property).toMatchObject({ exists: true, files: ["package.json"] });
    expect(missing.property.necessary).toBeUndefined();
    const broken = gatesOf(tree, new Map([[".github/workflows/speed.yml", ok("jobs: [")], [".github/workflows/ci.yml", ok(CI)], ["package.json", ok("{")]]), rules);
    expect(broken.rigs.no_read).toMatch(/not valid YAML/);
    expect(broken.property.no_read).toMatch(/not a JSON object/);
  });

  describe("the marker gate: speed of the summary job (C41)", () => {
    const MARKED = `name: Bench
on:
  pull_request:
jobs:
  timing:
    runs-on: ubuntu-latest
    steps:
      - run: pnpm --filter @acme/core run timing
  bench-ok:
    name: Bench OK
    needs: [timing]
    runs-on: ubuntu-latest
    steps:
      - uses: mark1russell7/template/.github/actions/gate-summary@0123abc # main
        with:
          needs: \${{ toJSON(needs) }}
          gate: speed
`;
    // The release workflow has the word bench in a command, and it is not a speed gate.
    const RELEASE = `name: Release
on:
  push:
    branches: [main]
jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - run: pnpm -r run build --filter '!*-bench'
`;
    const marked = treeOf(treeAnswer({ ".github/workflows/bench.yml": "bn", ".github/workflows/release.yml": "rl", "package.json": "pa" }));
    if ("no_read" in marked) throw new Error(marked.no_read);
    const read = (bench: string): ReturnType<typeof gatesOf> =>
      gatesOf(marked, new Map([[".github/workflows/bench.yml", ok(bench)], [".github/workflows/release.yml", ok(RELEASE)], ["package.json", ok(PACKAGE_ALL)]]), { checks: ["Bench OK"] });

    it("takes the marked summary job as the check, and no job with the word bench", () => {
      expect(read(MARKED).speed).toEqual({ exists: true, necessary: true, files: [".github/workflows/bench.yml", "package.json"], checks: ["Bench OK"] });
    });

    it("finds no speed gate with no marker, although a job has the word bench (C61)", () => {
      const unmarked = MARKED.replace("          gate: speed\n", "").replace("run timing", "run bench:gate");
      expect(read(unmarked).speed).toEqual({ exists: false, files: ["package.json"], missing: ["a summary job with `gate: speed`, the marker of the action `gate-summary` of `mark1russell7/template`"] });
    });

    it("reads a marker of another kind, or a word that is not a gate, as no speed marker", () => {
      for (const word of ["rigs", "bench", "Speed"]) expect(read(MARKED.replace("gate: speed", `gate: ${word}`)).speed).toMatchObject({ exists: false });
    });

    it("reads the marker of the copy of the action in the template itself", () => {
      const local = MARKED.replace("mark1russell7/template/.github/actions/gate-summary@0123abc # main", "./.github/actions/gate-summary");
      expect(read(local).speed).toMatchObject({ checks: ["Bench OK"] });
    });
  });

  it("follows a call of a workflow of the same repository to the check that needs the call", () => {
    const PULL_REQUEST = `name: Pull request
on:
  pull_request:
jobs:
  ci:
    name: CI
    uses: ./.github/workflows/ci.yml
  arms:
    name: Rigs
    needs: ci
    uses: ./.github/workflows/rigs.yml
  ci-ok:
    name: CI OK
    needs: [ci, arms]
    runs-on: ubuntu-latest
`;
    const RIGS_CALL = `on:
  workflow_call:
jobs:
  rigs:
    uses: mark1russell7/template/.github/workflows/reusable-rigs.yml@0123abc # main
`;
    const paths = { ".github/workflows/pull-request.yml": "pr", ".github/workflows/rigs.yml": "rg", ".github/workflows/ci.yml": "ci", "docs/rigs.json": "r1", "package.json": "pa" };
    const called = treeOf(treeAnswer(paths));
    if ("no_read" in called) throw new Error(called.no_read);
    const answers = new Map([[".github/workflows/pull-request.yml", ok(PULL_REQUEST)], [".github/workflows/rigs.yml", ok(RIGS_CALL)], [".github/workflows/ci.yml", ok(CI)], ["package.json", ok(PACKAGE_ALL)]]);
    const gates = gatesOf(called, answers, rules);
    expect(gates.rigs).toEqual({ exists: true, necessary: true, files: [".github/workflows/pull-request.yml", ".github/workflows/rigs.yml", "docs/rigs.json"], checks: ["CI OK", "Rigs / *", "rigs / *"] });
    // The call of ci.yml, which has the test job, also gives the property gate its check `CI OK` through pull-request.yml.
    expect(gates.property.checks).toEqual(["CI / *", "CI OK", "Rigs / *", "ci / *"]);
    // A call of a workflow with no gate job gives no gate.
    const plain = gatesOf(called, new Map([...answers, [".github/workflows/rigs.yml", ok(CI.replace("reusable-ci.yml", "reusable-lint.yml"))]]), rules);
    expect(plain.rigs).toMatchObject({ exists: false });
  });

  it("reads the checks of the rules, and a full page or a bad answer is a no read", () => {
    expect(treeOf(undefined)).toEqual({ no_read: "GitHub gave no answer for the tree of the branch." });
    expect(treeOf(ok("{}"))).toEqual({ no_read: "The answer for the tree has no list of files." });
  });
});

describe("checkMatches", () => {
  it("matches a name, a call of a reusable workflow, an expression and the values of a matrix", () => {
    expect(checkMatches("CI OK", "CI OK")).toBe(true);
    expect(checkMatches("CI OK", "CI OK 2")).toBe(false);
    expect(checkMatches("mutation / *", "mutation / gate")).toBe(true);
    expect(checkMatches("mutation / *", "mutations / gate")).toBe(false);
    expect(checkMatches("Speed gates ${{ matrix.rep }}", "Speed gates 2")).toBe(true);
    expect(checkMatches("bench", "bench (ubuntu, 26)")).toBe(true);
    expect(checkMatches("a.b", "aXb")).toBe(false);
    expect(checkMatches("a * b * c", "a x b y b z c")).toBe(true);
    expect(checkMatches("a * b", "a b")).toBe(false);
    expect(checkMatches("*", "")).toBe(true);
    expect(checkMatches("test (${{ matrix.os }})", "test (ubuntu)")).toBe(true);
    expect(checkMatches("Speed ${{ x", "Speed ${{ x")).toBe(true);
    expect(checkMatches("Speed ${{ x", "Speed 2")).toBe(false);
  });

  // A pattern comes from the workflow file of another repository. CodeQL found that the regular expression of the first
  // version took polynomial time on "${{" again and again. Each input of this class gives an answer in linear time.
  it("gives an answer at once for a long pattern or name of repeated parts", () => {
    const started = performance.now();
    for (const text of ["${{".repeat(170), "*".repeat(500), "( (".repeat(170), "a ".repeat(250)]) {
      expect(checkMatches(text, text)).toBe(true);
      expect(checkMatches(text, `${text}!`)).toBe(text.startsWith("*"));
      expect(checkMatches(`x${text}y`, "x".repeat(511))).toBe(false);
    }
    expect(checkMatches("x".repeat(600), "x".repeat(600))).toBe(false);
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe("the records and the targets of the test gates", () => {
  const base = readOntology(findRoot(import.meta.dirname) ?? ".");
  const home = (name: string): EntityRecord => ({
    id: `repository.acme.${name}`,
    kind: "repository",
    attrs: { owner: "acme", name, url: `https://github.com/acme/${name}`, exists: true },
    edges: [{ type: "home-of", to: `area.${name}`, qualifiers: { state: "published" } }],
  });
  const areas = (...names: readonly string[]): EntityRecord[] => names.map((name) => ({ id: `area.${name}`, kind: "area", attrs: { title: `The area ${name}`, covers: name } }));

  it("gives the home repositories with their default branch", () => {
    const other: EntityRecord = { ...home("other"), edges: [] };
    expect(gateRepositoriesOf([home("full"), other, home("nobranch")], [{ owner: "Acme", name: "full", url: "", defaultBranch: "main" }, { owner: "acme", name: "other", url: "", defaultBranch: "main" }])).toEqual([full]);
  });

  it("writes records that the check accepts, and gives one stable target for each gap of a gate", async () => {
    const { gates } = await readAll();
    const records = withTestGates([...areas("full", "bare", "weekly", "gone", "large"), ...["full", "bare", "weekly", "gone", "large"].map(home)], gates);
    const ontology = { ...base, records: records.map((record) => ({ path: pathOfId(record.id), record })) };
    expect(checkOntology(ontology)).toEqual([]);
    const targets = targetsOf(ontology).filter((target) => target.attrs.gap === "test-gate");
    expect(targets.map((target) => target.id).sort()).toEqual([
      "target.test-gate.acme.bare.mutation",
      "target.test-gate.acme.bare.property",
      "target.test-gate.acme.bare.speed",
      "target.test-gate.acme.weekly.speed",
    ]);
    const byId = new Map(targets.map((target) => [target.id, target]));
    expect(byId.get("target.test-gate.acme.bare.mutation")?.attrs).toMatchObject({ home: "acme/bare", size: "M", claimable: true, title: "Add the mutation gate to acme/bare" });
    expect(byId.get("target.test-gate.acme.bare.property")?.attrs).toMatchObject({ size: "S", claimable: true });
    expect(byId.get("target.test-gate.acme.bare.speed")?.attrs).toMatchObject({ claimable: false });
    expect(byId.get("target.test-gate.acme.bare.mutation")?.attrs.why).toBe(
      "The read of acme/bare on the branch main does not find the lane file `mutation.json` and a job that calls `reusable-mutation.yml` of `mark1russell7/template`.",
    );
    expect(byId.get("target.test-gate.acme.weekly.speed")?.edges).toEqual([{ type: "about", to: "repository.acme.weekly" }]);
  });

  it("gives a target to make a gate necessary when a gate exists with no necessary check", () => {
    const read: TestGates = {
      read_at: "2026-12-03T12:07:41Z",
      branch: "main",
      necessary_checks: ["CI OK"],
      gates: {
        mutation: { exists: true, necessary: false, files: ["mutation.json"], checks: ["mutation / *"] },
        property: { exists: true, necessary: true, files: ["package.json"], checks: ["CI OK"] },
        speed: { no_read: "GitHub gave HTTP 500 for the file package.json." },
        rigs: { exists: false, missing: ["the file `docs/rigs.json`"] },
      },
    };
    const records = withTestGates([...areas("half"), home("half")], new Map([["repository.acme.half", read]]));
    const ontology = { ...base, records: records.map((record) => ({ path: pathOfId(record.id), record })) };
    expect(checkOntology(ontology)).toEqual([]);
    const targets = targetsOf(ontology).filter((target) => target.attrs.gap === "test-gate");
    expect(targets.map((target) => target.id)).toEqual(["target.test-gate.acme.half.mutation"]);
    expect(targets[0]?.attrs).toMatchObject({ title: "Make the mutation gate a necessary check of acme/half", size: "S", claimable: false });
    expect(targets[0]?.attrs.acceptance.checks).toContain("`gh api repos/acme/half/rules/branches/main` names the check `mutation / *`.");
  });

  it("keeps the earlier time of a read with the same facts, and takes the new time when a fact changes", async () => {
    const { gates } = await readAll();
    const read = gates.get("repository.acme.full");
    if (read === undefined) throw new Error("no read");
    const earlier = [{ path: "", record: { ...home("full"), attrs: { ...home("full").attrs, test_gates: { ...read, read_at: "2026-11-01T00:00:00Z" } } } }];
    expect(withTestGates([home("full")], gates, earlier)[0]?.attrs["test_gates"]).toMatchObject({ read_at: "2026-11-01T00:00:00Z" });
    const changed = [{ path: "", record: { ...home("full"), attrs: { ...home("full").attrs, test_gates: { ...read, branch: "old", read_at: "2026-11-01T00:00:00Z" } } } }];
    expect(withTestGates([home("full")], gates, changed)[0]?.attrs["test_gates"]).toMatchObject({ read_at: "2026-12-03T12:07:41Z" });
  });
});
