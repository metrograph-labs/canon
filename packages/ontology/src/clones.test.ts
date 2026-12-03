import type { Home, HomeAnswer, HomeFetch } from "@mark1russell7/conventions";
import { createPrinter } from "@mark1russell7/text/print";
import { describe, expect, it } from "vitest";
import { type Atlas, ATLAS_SCHEMA, ATLAS_URL, readAtlas } from "./atlas.ts";
import { findRoot, runCli } from "./cli.ts";
import { cloneGroups, cloneReport } from "./clones.ts";
import { type HomeFacts, recordsFromHomes } from "./homes.ts";

const ok = (text: string): HomeAnswer => ({ text }) as HomeAnswer;
const commit = (digit: string): string => digit.repeat(40);

const facts: HomeFacts = {
  repositories: [
    { owner: "metrograph-labs", name: "rigor", url: "https://github.com/metrograph-labs/rigor" },
    { owner: "mark1russell7", name: "app", url: "https://github.com/mark1russell7/app" },
    { owner: "mark1russell7", name: "client", url: "https://github.com/mark1russell7/client" },
    { owner: "mark1russell7", name: "tool", url: "https://github.com/mark1russell7/tool" },
    { owner: "mark1russell7", name: "copy", url: "https://github.com/mark1russell7/copy", fork: true },
  ],
  npm: new Map([["@procedures/peer", { published: true, repository: "mark1russell7/client" }]]),
  version: "1.0.0",
};

const homes: readonly Home[] = [
  { area: "statistics", title: "Statistics", covers: "code", packages: [], state: "published", words: [], repo: "mark1russell7/rigor" },
  { area: "service", title: "Services", covers: "code", packages: ["@procedures/peer"], state: "published", words: [], repo: "mark1russell7/rigor" },
];

const records = recordsFromHomes(homes, facts).records;

type Member = { readonly repo: string; readonly file: string; readonly line: number; readonly name: string; readonly test?: boolean };
const member = (repo: string, place: string, name: string, test = false): Member => {
  const [file = "", line = "1"] = place.split(":");
  return { repo, file, line: Number(line), name, test };
};

/** The frozen atlas of the tests. Each class shows one rule of the report. */
const atlasText = JSON.stringify({
  schema: ATLAS_SCHEMA,
  repos: [
    { repo: "app", owner: "mark1russell7", commit: commit("1") },
    { repo: "Tool", owner: "old-owner", commit: commit("2") },
    { repo: "copy", owner: "mark1russell7", commit: commit("3") },
    { repo: "rigor", owner: "mark1russell7", commit: commit("4") },
    { repo: "client", owner: "mark1russell7", commit: commit("5") },
  ],
  homed: [],
  classes: [
    { hash: "a1", nodes: 150, homes: [], members: [member("app", "src/cut.ts:3", "cut"), member("app", "src/cut.ts:20", "<anonymous>"), member("Tool", "lib/cut.ts:2", "cut"), member("app", "src/cut.test.ts:1", "cut", true)] },
    { hash: "b2", nodes: 400, homes: [], members: [member("app", "src/fit.ts:5", "fit"), member("rigor", "src/fit.ts:9", "fit")] },
    { hash: "c3", nodes: 250, homes: [], members: [member("Tool", "lib/trim.ts:1", "trim"), member("app", "src/trim.ts:1", "trim")] },
    { hash: "d4", nodes: 300, homes: [], members: [member("client", "s.ts:1", "retry"), member("app", "s.ts:4", "retry")] },
    { hash: "e5", nodes: 900, homes: ["statistics"], members: [member("app", "h.ts:1", "mean"), member("Tool", "h.ts:1", "mean")] },
    { hash: "f6", nodes: 50, homes: [], members: [member("app", "small.ts:1", "tiny"), member("Tool", "small.ts:1", "tiny")] },
    { hash: "g7", nodes: 900, homes: [], members: [member("app", "a.ts:1", "one"), member("app", "b.ts:1", "one")] },
    { hash: "h8", nodes: 900, homes: [], members: [member("app", "x.ts:1", "forked"), member("copy", "x.ts:1", "forked")] },
    { hash: "i9", nodes: 900, homes: [], members: [member("app", "y.ts:1", "tested"), member("Tool", "y.test.ts:1", "tested", true)] },
    { hash: "j0", nodes: 0, homes: [], members: [member("app", "z.ts:1", "bad"), member("Tool", "z.ts:1", "bad")] },
  ],
});

function atlasOf(text: string): Atlas {
  const read = readAtlas(ok(text));
  if (!("atlas" in read)) throw new Error(read.error);
  return read.atlas;
}

describe("cloneGroups", () => {
  const groups = cloneGroups(atlasOf(atlasText), records);

  it("groups the classes with no area by their repositories, the largest group first", () => {
    expect(groups.map((group) => [group.repositories.join(" "), group.copied, group.classes.map((clone) => clone.copied)])).toEqual([
      ["repository.mark1russell7.app repository.mark1russell7.tool", 550, [300, 250]],
      ["repository.mark1russell7.app repository.metrograph-labs.rigor", 400, [400]],
      ["repository.mark1russell7.app repository.mark1russell7.client", 300, [300]],
    ]);
  });

  it("leaves out a class with an area, a small class and a class in one repository, also after a fork and a test file", () => {
    const names = groups.flatMap((group) => group.classes.flatMap((clone) => clone.members.map((place) => place.name)));
    for (const name of ["mean", "tiny", "one", "forked", "tested", "bad"]) expect(names).not.toContain(name);
    expect(cloneGroups(atlasOf(atlasText), records, 50).flatMap((group) => group.classes.flatMap((clone) => clone.members.map((place) => place.name)))).toContain("tiny");
  });

  it("keeps a function with no name, and leaves out a function of a test file", () => {
    expect(groups[0]?.classes[0]?.members).toEqual([
      { repository: "repository.mark1russell7.app", file: "src/cut.ts", line: 3, name: "cut" },
      { repository: "repository.mark1russell7.app", file: "src/cut.ts", line: 20, name: "<anonymous>" },
      { repository: "repository.mark1russell7.tool", file: "lib/cut.ts", line: 2, name: "cut" },
    ]);
  });
});

describe("cloneReport", () => {
  it("names each repository with the areas of its code, and each file with its functions, with no hash", () => {
    const report = cloneReport(cloneGroups(atlasOf(atlasText), records), records);
    expect(report).toBe(
      [
        "# The cloned code with no home",
        "",
        "The duplication atlas finds 4 classes of cloned code that no area of the map of homes covers, in 3 groups.",
        "Each class has copies in two or more public repositories, and 200 or more copied syntax nodes.",
        "For each group, the maintainer chooses a home, or writes why the copies stay.",
        "",
        "## `mark1russell7/app` and `mark1russell7/tool`",
        "",
        "2 classes, 550 copied syntax nodes.",
        "",
        "- `mark1russell7/app`. It holds the code of no area.",
        "  - `src/cut.ts`: `cut` at line 3 and a function with no name at line 20.",
        "  - `src/trim.ts`: `trim` at line 1.",
        "- `mark1russell7/tool`. It holds the code of no area.",
        "  - `lib/cut.ts`: `cut` at line 2.",
        "  - `lib/trim.ts`: `trim` at line 1.",
        "",
        "## `mark1russell7/app` and `metrograph-labs/rigor`",
        "",
        "1 class, 400 copied syntax nodes.",
        "",
        "- `mark1russell7/app`. It holds the code of no area.",
        "  - `src/fit.ts`: `fit` at line 5.",
        "- `metrograph-labs/rigor`. It holds the code of the areas \"Services\" and \"Statistics\".",
        "  - `src/fit.ts`: `fit` at line 9.",
        "",
        "## `mark1russell7/app` and `mark1russell7/client`",
        "",
        "1 class, 300 copied syntax nodes.",
        "",
        "- `mark1russell7/app`. It holds the code of no area.",
        "  - `s.ts`: `retry` at line 4.",
        "- `mark1russell7/client`. It holds the code of the area \"Services\".",
        "  - `s.ts`: `retry` at line 1.",
      ].join("\n"),
    );
    expect(report).not.toMatch(/a1|b2|c3|d4/);
  });

  it("tells when no class is left", () => {
    expect(cloneReport([], records)).toBe("# The cloned code with no home\n\nThe duplication atlas finds no class of cloned code with no home, with 200 or more copied syntax nodes.");
  });
});

describe("runCli clones", () => {
  const root = findRoot(import.meta.dirname) ?? ".";

  async function run(fetch: HomeFetch, ...args: readonly string[]): Promise<{ readonly code: number; readonly out: string }> {
    let out = "";
    const sink = { write: (text: string) => (out += text) };
    const code = await runCli(["clones", ...args], createPrinter({ out: sink, err: sink }), root, { fetch });
    return { code, out };
  }

  it("fetches only the atlas, and writes the report", async () => {
    const asked: string[] = [];
    const { code, out } = await run((urls) => {
      asked.push(...urls);
      return new Map([[ATLAS_URL, ok(JSON.stringify({ schema: ATLAS_SCHEMA, repos: [], homed: [], classes: [] }))]]);
    });
    expect([code, asked]).toEqual([0, [ATLAS_URL]]);
    expect(out).toContain("finds no class of cloned code");
  });

  it("gives the reason and the exit code 1 when the read of the atlas fails, and 2 for a bad floor", async () => {
    const failed = await run(() => new Map());
    expect(failed.code).toBe(1);
    expect(failed.out).toContain("The fetch gave no answer for the atlas.");
    expect((await run(() => new Map(), "--floor", "-1")).code).toBe(2);
  });
});
