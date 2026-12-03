import type { Home, HomeAnswer } from "@mark1russell7/conventions";
import { describe, expect, it } from "vitest";
import { checkOntology } from "./check.ts";
import { findRoot } from "./cli.ts";
import { npmFactOf, repositoriesOfPages, repositoryPageUrls } from "./facts.ts";
import { GITHUB_SOURCE_ID, githubRepositoryOf, type HomeFacts, MAP_SOURCE_ID, publicText, recordsFromHomes } from "./homes.ts";
import { pathOfId } from "./ids.ts";
import { readOntology } from "./load.ts";
import type { EntityRecord } from "./types.ts";

const base = readOntology(findRoot(import.meta.dirname) ?? ".");

function home(fields: Partial<Home> & Pick<Home, "area" | "repo">): Home {
  return { title: `The area ${fields.area}`, covers: "code", packages: [], state: "published", words: [], ...fields };
}

const facts: HomeFacts = {
  repositories: [
    { owner: "metrograph-labs", name: "rigor", url: "https://github.com/metrograph-labs/rigor" },
    { owner: "mark1russell7", name: "app", url: "https://github.com/mark1russell7/app" },
    { owner: "mark1russell7", name: "client", url: "https://github.com/mark1russell7/client", description: " Procedures as data. " },
    { owner: "mark1russell7", name: "tool", url: "https://github.com/mark1russell7/tool", description: "A small tool." },
    { owner: "mark1russell7", name: "copy", url: "https://github.com/mark1russell7/copy", fork: true },
    { owner: "mark1russell7", name: "old", url: "https://github.com/mark1russell7/old", archived: true, description: "" },
  ],
  npm: new Map([
    ["@mark1russell7/rigor-statistics", { published: true, repository: "mark1russell7/rigor" }],
    ["@procedures/peer", { published: true, repository: "mark1russell7/client" }],
    ["@mark1russell7/new", { published: false }],
  ]),
  version: "1.0.0",
};

const homes: readonly Home[] = [
  home({ area: "statistics", repo: "mark1russell7/rigor", packages: ["@mark1russell7/rigor-statistics", "@mark1russell7/new"], pending: ["@mark1russell7/later"], alsoIn: ["mark1russell7/app", "mark1russell7/secret"] }),
  home({ area: "service", repo: "mark1russell7/rigor", packages: ["@procedures/peer"] }),
  home({ area: "private", repo: "mark1russell7/secret" }),
  home({ area: "names", repo: "mark1russell7/names", state: "planned", note: "It is planned (AL-240). Planned as item MD1." }),
];

const result = recordsFromHomes(homes, facts);
const records = new Map(result.records.map((record) => [record.id, record]));
const edgesOf = (id: string): readonly string[] => (records.get(id)?.edges ?? []).map((edge) => `${edge.type} ${edge.to}`);

describe("recordsFromHomes", () => {
  it("gives records that agree with the grammar", () => {
    expect(checkOntology({ ...base, records: result.records.map((record) => ({ path: pathOfId(record.id), record })) })).toEqual([]);
  });

  it("finds a repository under its owner of today, not under the owner of the map", () => {
    expect(edgesOf("repository.metrograph-labs.rigor")).toContain("home-of area.statistics");
    expect(records.has("repository.mark1russell7.rigor")).toBe(false);
  });

  it("gives each package the state of npm", () => {
    expect(records.get("package.npm.mark1russell7.rigor-statistics")?.attrs).toMatchObject({ state: "published", url: "https://www.npmjs.com/package/@mark1russell7/rigor-statistics" });
    expect(records.get("package.npm.mark1russell7.new")?.attrs).toMatchObject({ state: "unpublished" });
    expect(records.get("package.npm.mark1russell7.later")?.attrs).toMatchObject({ state: "planned" });
    expect(records.get("package.npm.mark1russell7.new")?.attrs["url"]).toBeUndefined();
  });

  it("puts a package in the repository that npm names", () => {
    expect(edgesOf("package.npm.procedures.peer")).toEqual(["covers area.service", "part-of repository.mark1russell7.client"]);
  });

  it("gives the relation holds-copy for each public repository of alsoIn", () => {
    expect(edgesOf("repository.mark1russell7.app")).toEqual(["holds-copy area.statistics"]);
  });

  it("leaves out each repository that is not public, and tells it", () => {
    expect([...records.keys()].filter((id) => id.includes("secret"))).toEqual([]);
    expect(records.has("area.private")).toBe(false);
    expect(result.skipped).toEqual(["The area statistics: a repository of alsoIn is not public.", "The area private: its repository is not public."]);
  });

  it("keeps the repository of a planned home that does not exist yet", () => {
    expect(records.get("repository.mark1russell7.names")?.attrs["exists"]).toBe(false);
    expect(edgesOf("repository.mark1russell7.names")).toEqual(["home-of area.names"]);
  });

  it("removes the ids of roadmap items from the notes", () => {
    expect(records.get("area.names")?.attrs["note"]).toBe("It is planned.");
  });

  it("names the map as the source of each record of the map", () => {
    const sourced = result.records.filter((record: EntityRecord) => record.kind !== "source" && record.id !== "repository.mark1russell7.tool");
    expect(sourced.every((record) => record.envelope?.source_ids?.includes(MAP_SOURCE_ID) === true)).toBe(true);
  });

  it("gives a record to each public repository that is not a fork and not archived, with its description", () => {
    expect(records.get("repository.mark1russell7.tool")).toMatchObject({ attrs: { exists: true, description: "A small tool." }, envelope: { source_ids: [GITHUB_SOURCE_ID] } });
    expect(records.get("repository.mark1russell7.tool")?.edges).toBeUndefined();
    expect(records.has("repository.mark1russell7.copy")).toBe(false);
    expect(records.has("repository.mark1russell7.old")).toBe(false);
    expect(records.get(GITHUB_SOURCE_ID)?.kind).toBe("source");
  });

  it("keeps the source of the map for a repository that the map also names, and trims its description", () => {
    expect(records.get("repository.mark1russell7.client")).toMatchObject({ attrs: { description: "Procedures as data." }, envelope: { source_ids: [MAP_SOURCE_ID] } });
    expect(records.get("repository.mark1russell7.names")?.attrs["description"]).toBeUndefined();
  });
});

describe("publicText", () => {
  it("removes the ids of roadmap items", () => {
    expect(publicText("Media documents (MD1) use it. Planned as item MD1.")).toBe("Media documents use it.");
    expect(publicText("It moves (AL-200). Nine parsers exist (10-25).")).toBe("It moves. Nine parsers exist.");
    expect(publicText("planned in the program S7 of acme/systems")).toBe("planned in the roadmap of acme/systems");
  });

  it("keeps the names of standards and products", () => {
    const text = "the S3 API (Backblaze B2 first), SHA-256, AES-256-GCM and RFC 8785";
    expect(publicText(text)).toBe(text);
  });
});

describe("githubRepositoryOf", () => {
  it("gives owner/name in lower case for each form of a GitHub URL", () => {
    expect(githubRepositoryOf("git+https://github.com/Mark1Russell7/Text.git")).toBe("mark1russell7/text");
    expect(githubRepositoryOf("git@github.com:acme/tool.git")).toBe("acme/tool");
    expect(githubRepositoryOf("https://github.com/acme/tool/tree/main/packages/a")).toBe("acme/tool");
    expect(githubRepositoryOf("git+https://github.com/acme/tool.git#main")).toBe("acme/tool");
  });

  it("gives undefined for a URL with no owner or no name", () => {
    expect(githubRepositoryOf("https://github.com/acme")).toBeUndefined();
    expect(githubRepositoryOf("https://github.com/")).toBeUndefined();
    expect(githubRepositoryOf("https://github.company.example/acme/tool")).toBeUndefined();
  });

  it("reads a long text with no backtracking, so a hostile URL cannot stop the import", () => {
    const hostile = `github.com/${"github.com:!".repeat(50_000)}`;
    const started = performance.now();
    githubRepositoryOf(hostile);
    publicText(`${" ".repeat(50_000)}x`);
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it("gives undefined for a repository that is not on GitHub", () => {
    expect(githubRepositoryOf("https://gitlab.com/acme/tool")).toBeUndefined();
  });
});

describe("the readers of the live facts", () => {
  const ok = (text: string): HomeAnswer => ({ text }) as HomeAnswer;

  it("reads a 404 of npm as a package that is not published, and throws on another error", () => {
    expect(npmFactOf("@acme/a", { error: "HTTP 404" } as HomeAnswer)).toEqual({ published: false });
    expect(() => npmFactOf("@acme/a", { error: "HTTP 500" } as HomeAnswer)).toThrow(/HTTP 500/);
    expect(() => npmFactOf("@acme/a", undefined)).toThrow(/no answer/);
    expect(npmFactOf("@acme/a", ok(JSON.stringify({ repository: { url: "git+https://github.com/Acme/A.git" } })))).toEqual({ published: true, repository: "acme/a" });
  });

  it("keeps only the public repositories, and throws when a page is missing", () => {
    const urls = repositoryPageUrls();
    const page = (items: readonly { name: string; private: boolean; fork?: boolean; description?: string | null }[], login: string): HomeAnswer =>
      ok(JSON.stringify(items.map((item) => ({ ...item, owner: { login }, html_url: `https://github.com/${login}/${item.name}` }))));
    const items = [{ name: "open", private: false, description: null }, { name: "closed", private: true }, { name: "fork", private: false, fork: true, description: "A fork." }];
    const answers = new Map(urls.filter((url) => url.endsWith("page=1")).map((url) => [url, page(items, url.split("/")[4] ?? "")]));
    const repositories = repositoriesOfPages(answers);
    expect(repositories.map((repository) => repository.name)).toEqual(["open", "fork", "open", "fork"]);
    expect(repositories[0]).toMatchObject({ description: undefined, fork: false, archived: false });
    expect(repositories[1]).toMatchObject({ description: "A fork.", fork: true });
    expect(() => repositoriesOfPages(new Map())).toThrow(/no list/);
  });
});
