import { createPrinter } from "@mark1russell7/text/print";
import { describe, expect, it } from "vitest";
import { findRoot, runCli } from "./cli.ts";
import { closedRecord } from "./closed.ts";
import { GITHUB_API } from "./live.ts";
import { outsidePullQuery, outsideUseOf, outsideWords, readOutsideUse } from "./outside.ts";
import type { UrlFetch } from "./polite.ts";
import type { EntityRecord } from "./types.ts";

const none = { items: [], complete: true };
const user = (login: string, type = "User"): object => ({ login, type });
const pull = (login: string, state: "open" | "closed", mergedAt?: string, association = "NONE"): object => ({
  user: user(login),
  state,
  author_association: association,
  pull_request: { merged_at: mergedAt ?? null },
});
const closed = (author: string, association = "NONE"): EntityRecord =>
  closedRecord({
    target: `target.find-copy.${author.toLowerCase()}`,
    title: "A copy",
    size: "S",
    gap: "find-copy",
    home: "acme/rigor",
    pr: "https://github.com/acme/rigor/pull/9",
    author,
    association,
    mergedAt: "2026-12-09T10:00:00Z",
    left: { commit: "a".repeat(40), at: "2026-12-10T10:00:00Z" },
  });
const home = (owner: string, type = "home-of"): EntityRecord => ({
  id: `repository.${owner}.tool`,
  kind: "repository",
  attrs: { owner, name: "tool", url: `https://github.com/${owner}/tool`, exists: true },
  edges: [{ type, to: "area.statistics", qualifiers: { state: "published" } }],
});

/** This function gives a fetch of fixed answers by the path of the URL. It records each URL. */
function answersOf(bodies: Readonly<Record<string, unknown>>, seen: string[] = []): UrlFetch {
  return (urls) =>
    new Map(
      urls.map((url) => {
        seen.push(url);
        const body = bodies[new URL(url).pathname];
        return [url, body === undefined ? { error: "HTTP 403" } : { text: JSON.stringify(body) }];
      }),
    );
}

const CANON = "/repos/metrograph-labs/canon";
const EMPTY = { [`${CANON}/stargazers`]: [], "/search/issues": { total_count: 0, items: [] }, [`${CANON}/issues`]: [], [`${CANON}/pulls`]: [] };

describe("outsideUseOf", () => {
  it("counts the stars, the pull requests, the closers and the homes of outside, and not those of the team", () => {
    const use = outsideUseOf(
      {
        ...{ issues: none, canonPulls: none },
        stars: { items: [user("zed"), user("Mark1Russell7"), user("amy")], complete: true },
        pulls: { items: [pull("amy", "closed", "2026-12-20T10:00:00Z"), pull("amy", "closed"), pull("bob", "open"), pull("carl", "open", undefined, "MEMBER")], complete: true },
      },
      [closed("amy"), closed("dora", "OWNER"), home("acme"), home("mark1russell7"), home("other", "needs")],
    );
    expect(use).toMatchObject({ stars: ["amy", "zed"], pulls: { open: 1, merged: 1, closed: 1, authors: ["amy", "bob"] }, closers: ["amy"], closed: 1, homes: ["acme/tool"], complete: true });
    expect(outsideWords(use)).toBe("People from outside opened 3 pull requests, and 1 of them merged.");
  });

  it("tells to examine the plan when nobody from outside opened a pull request, and tells of a list that is not complete", () => {
    const reads = { stars: none, pulls: none, issues: none, canonPulls: none };
    expect(outsideWords(outsideUseOf(reads, []))).toBe("No person from outside opened a pull request. Examine the plan of the launch again.");
    expect(outsideWords(outsideUseOf({ ...reads, pulls: { items: [], complete: false } }, []))).toMatch(/so a count can be low\.$/u);
  });
});

describe("readOutsideUse", () => {
  it("searches the pull requests that no account and no app of the team wrote", async () => {
    const seen: string[] = [];
    await readOutsideUse(answersOf(EMPTY, seen), []);
    const search = seen.find((url) => url.startsWith(`${GITHUB_API}/search/issues`)) ?? "";
    expect(new URL(search).searchParams.get("q")).toBe(outsidePullQuery());
    expect(outsidePullQuery()).toMatch(/^is:pr is:public user:.* -author:mark1russell7 .*-author:app\/renovate -author:app\/dependabot -author:app\/github-actions$/u);
    expect(seen).toHaveLength(4);
  });

  it("reads each page of the stars, and marks a search with more results than its items", async () => {
    const page = Array.from({ length: 100 }, (_, index) => user(`person-${String(index)}`));
    const fetch: UrlFetch = (urls) => {
      const url = new URL(urls[0] ?? "");
      if (url.pathname.endsWith("/stargazers")) return new Map([[url.href, { text: JSON.stringify(url.searchParams.get("page") === "1" ? page : [user("last")]) }]]);
      return answersOf({ ...EMPTY, "/search/issues": { total_count: 2, items: [pull("amy", "open")] } })(urls);
    };
    const use = await readOutsideUse(fetch, []);
    expect(use.stars).toHaveLength(101);
    expect(use).toMatchObject({ pulls: { open: 1 }, complete: false });
  });

  it("throws when GitHub refuses a read, so a refused read is not a zero", async () => {
    const { [`${CANON}/pulls`]: _pulls, ...rest } = EMPTY;
    await expect(readOutsideUse(answersOf(rest), [])).rejects.toThrow(/HTTP 403/u);
  });
});

describe("canon outside", () => {
  const root = findRoot(import.meta.dirname) ?? ".";
  async function start(args: readonly string[], fetch: UrlFetch): Promise<{ readonly code: number; readonly out: string; readonly err: string }> {
    let out = "";
    let err = "";
    const printer = createPrinter({ out: { write: (text: string) => (out += text) }, err: { write: (text: string) => (err += text) } });
    const code = await runCli(["outside", ...args, "--root", root], printer, root, { fetch });
    return { code, out, err };
  }

  it("shows each count with the logins, and gives them as JSON", async () => {
    const fetch = answersOf({ ...EMPTY, [`${CANON}/stargazers`]: [user("amy")] });
    const shown = await start([], fetch);
    expect(shown.code).toBe(0);
    expect(shown.out).toMatch(/stars\s+1\s+amy/u);
    expect(shown.out).toContain("Examine the plan of the launch again.");
    expect(JSON.parse((await start(["--json"], fetch)).out)).toMatchObject({ stars: ["amy"], pulls: { merged: 0 } });
  });

  it("gives the exit code 1 when GitHub refuses a read", async () => {
    expect((await start([], answersOf({}))).code).toBe(1);
  });
});
