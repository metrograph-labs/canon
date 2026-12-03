import { random } from "@mark1russell7/rigor-generators";
import { describe, expect, it } from "vitest";
import { boardNumbersOf, LIVE_PAGE, LIVE_PAGES, liveNumbersOf, liveUrl, MAINTAINERS, outsideNumbersOf, readLive, TEAM, teamLogins } from "./live.ts";

/** This function gives a user of GitHub. */
const user = (login: string, type = "User"): Record<string, unknown> => ({ login, type });

/** This function gives an item of the list of issues of the board. */
function issue(state: "open" | "closed", options: { assignees?: unknown[]; reason?: string | null; labels?: string[]; pull?: boolean } = {}): Record<string, unknown> {
  return {
    number: 1,
    title: "A target",
    state,
    state_reason: options.reason ?? null,
    labels: (options.labels ?? ["target"]).map((name) => ({ name })),
    assignees: options.assignees ?? [],
    ...(options.pull ? { pull_request: { url: "https://api.github.com/x" } } : {}),
  };
}

/** This function gives an item of the list of pull requests. */
function pull(login: string, association: string, state: "open" | "closed", merged = false, type = "User"): Record<string, unknown> {
  return { user: user(login, type), author_association: association, state, merged_at: merged ? "2026-12-03T10:00:00Z" : null };
}

describe("liveUrl", () => {
  it("reads the issues with the label target and each pull request, open and closed", () => {
    expect(liveUrl("issues", 2, "o/r")).toBe("https://api.github.com/repos/o/r/issues?labels=target&state=all&per_page=100&page=2");
    expect(liveUrl("pulls", 1, "o/r")).toBe("https://api.github.com/repos/o/r/pulls?state=all&per_page=100&page=1");
    expect(liveUrl("pulls", 1)).toContain("/repos/metrograph-labs/canon/pulls?");
  });
});

describe("readLive", () => {
  it("stops at the first page that is not full", async () => {
    const asked: string[] = [];
    const sizes = [LIVE_PAGE, LIVE_PAGE, 3];
    const got = await readLive("issues", async (url) => {
      asked.push(url);
      return Array.from({ length: sizes[asked.length - 1] ?? 0 }, () => ({}));
    }, "o/r");
    expect(asked.map((url) => new URL(url).searchParams.get("page"))).toEqual(["1", "2", "3"]);
    expect(got).toEqual({ items: Array.from({ length: 2 * LIVE_PAGE + 3 }, () => ({})), complete: true });
  });

  it("stops after the most pages, and tells that the list is not complete", async () => {
    let asked = 0;
    const got = await readLive("pulls", async () => {
      asked += 1;
      return Array.from({ length: LIVE_PAGE }, () => ({}));
    });
    expect(asked).toBe(LIVE_PAGES);
    expect(got.complete).toBe(false);
    expect(got.items).toHaveLength(LIVE_PAGES * LIVE_PAGE);
  });

  it("reads an answer that is not a list as an empty page", async () => {
    expect(await readLive("issues", async () => ({ message: "Not Found" }))).toEqual({ items: [], complete: true });
  });

  it("gives the error of a refused read to the caller", async () => {
    await expect(readLive("issues", async () => Promise.reject(new Error("rate limit")))).rejects.toThrow("rate limit");
  });
});

describe("boardNumbersOf", () => {
  it("counts the open, claimed and done targets, with the claimers that are not bots", () => {
    const numbers = boardNumbersOf([
      issue("open"),
      issue("open"),
      issue("open", { assignees: [user("bea")] }),
      issue("open", { assignees: [user("ann"), user("bea")] }),
      issue("open", { assignees: [user("renovate[bot]", "Bot")] }),
      issue("closed", { reason: "completed" }),
      issue("closed", { reason: "not_planned" }),
      issue("closed"),
    ]);
    expect(numbers).toEqual({ open: 2, claimed: 3, done: 1, claimers: ["ann", "bea"] });
  });

  it("skips pull requests, issues without the label target and items that are not issues", () => {
    expect(boardNumbersOf([issue("open", { pull: true }), issue("open", { labels: ["bug"] }), issue("open", { labels: [] }), null, 7, "x", { state: "open" }])).toEqual({
      open: 0,
      claimed: 0,
      done: 0,
      claimers: [],
    });
  });

  it("gives the same numbers for the items in any order", () => {
    const items = [
      issue("open"),
      issue("open", { assignees: [user("cy")] }),
      issue("closed", { reason: "completed" }),
      issue("closed", { reason: "not_planned" }),
      issue("open", { pull: true }),
    ];
    const expected = boardNumbersOf(items);
    const r = random("board numbers order");
    for (let round = 0; round < 50; round += 1) expect(boardNumbersOf(r.shuffle([...items, ...items]))).toEqual({ ...expected, open: 2, claimed: 2, done: 2 });
  });
});

describe("outsideNumbersOf", () => {
  it("counts the pull requests from outside by state, and keeps the authors from inside apart", () => {
    const numbers = outsideNumbersOf([
      pull("mark", "MEMBER", "closed", true),
      pull("owner", "OWNER", "open"),
      pull("helper", "COLLABORATOR", "closed"),
      pull("renovate[bot]", "CONTRIBUTOR", "closed", true, "Bot"),
      pull("ann", "CONTRIBUTOR", "closed", true),
      pull("ann", "CONTRIBUTOR", "open"),
      pull("bea", "FIRST_TIME_CONTRIBUTOR", "closed"),
      pull("cy", "NONE", "open"),
      { state: "open" },
    ]);
    expect(numbers).toEqual({ open: 2, merged: 1, closed: 1, authors: ["ann", "bea", "cy"], inside: ["helper", "mark", "owner"], bots: ["renovate[bot]"] });
  });

  // A read with no token gets CONTRIBUTOR for a member whose membership of the organization is private. On 2026-12-03,
  // this answer of GitHub gave 42 pull requests from outside in place of 1. Only the team file finds the team.
  it("keeps an account of the team inside when the read with no token gives CONTRIBUTOR", () => {
    const answer = [pull("mark1russell7", "CONTRIBUTOR", "closed", true), pull("mark1russell7", "CONTRIBUTOR", "open"), pull("ann", "CONTRIBUTOR", "closed", true)];
    expect(teamLogins()).toContain("mark1russell7");
    expect(outsideNumbersOf(answer)).toEqual({ open: 0, merged: 1, closed: 0, authors: ["ann"], inside: ["mark1russell7"], bots: [] });
    expect(outsideNumbersOf(answer, []).authors).toEqual(["ann", "mark1russell7"]);
    const claims = { items: [issue("open", { assignees: [user("mark1russell7")] })], complete: true };
    expect(liveNumbersOf(claims, { items: answer, complete: true }).agents).toEqual(["ann"]);
    expect(liveNumbersOf(claims, { items: [], complete: true }).agents).toEqual([]);
  });

  // The authors of the pull requests of canon on 2026-12-03, as the read with no token gave them. The site counted 1 pull
  // request and 1 agent from outside: #61, by the test account of the fork proof (C34). The true counts are 0 and 0.
  it("counts no pull request and no agent from outside in the answer of 2026-12-03, with the test account of C34", () => {
    const answer = [
      ...Array.from({ length: 45 }, (_, index) => pull("mark1russell7", "CONTRIBUTOR", "closed", index > 0)),
      pull("markservicemailbox-droid", "CONTRIBUTOR", "closed", true),
      ...Array.from({ length: 4 }, () => pull("github-actions[bot]", "CONTRIBUTOR", "closed", true, "Bot")),
      ...Array.from({ length: 4 }, () => pull("renovate[bot]", "CONTRIBUTOR", "open", false, "Bot")),
      pull("mark1russell7-release-train[bot]", "CONTRIBUTOR", "closed", true, "Bot"),
      pull("mark1russell7-version-pr[bot]", "NONE", "open", false, "Bot"),
    ];
    const claims = { items: [issue("open", { assignees: [user("markservicemailbox-droid")] }), issue("open")], complete: true };
    const numbers = liveNumbersOf(claims, { items: answer, complete: true });
    expect(numbers.outside).toEqual({
      open: 0,
      merged: 0,
      closed: 0,
      authors: [],
      inside: ["mark1russell7", "markservicemailbox-droid"],
      bots: ["github-actions[bot]", "mark1russell7-release-train[bot]", "mark1russell7-version-pr[bot]", "renovate[bot]"],
    });
    expect(numbers.agents).toEqual([]);
    // The list of 2026-12-03 had only the maintainer, and gave the wrong counts of the live page.
    const old = liveNumbersOf(claims, { items: answer, complete: true }, ["mark1russell7"]);
    expect([old.outside.merged, old.agents]).toEqual([1, ["markservicemailbox-droid"]]);
    expect(TEAM.find((account) => account.login === "markservicemailbox-droid")?.kind).toBe("test");
  });

  it("keeps each login of the team file once, with a reason", () => {
    expect(teamLogins()).toHaveLength(TEAM.length);
    expect(MAINTAINERS).toEqual(["mark1russell7"]);
    expect(TEAM.every((account) => account.why.length > 0 && account.login === account.login.trim())).toBe(true);
    expect(TEAM.filter((account) => account.kind === "app").every((account) => account.login.endsWith("[bot]"))).toBe(true);
  });
});

describe("liveNumbersOf", () => {
  it("counts each agent once: a claim or a pull request from outside, and no claimer from inside", () => {
    const issues = { items: [issue("open", { assignees: [user("ann")] }), issue("open", { assignees: [user("mark")] }), issue("open", { assignees: [user("dee")] })], complete: true };
    const pulls = { items: [pull("mark", "MEMBER", "closed", true), pull("ann", "CONTRIBUTOR", "open"), pull("bea", "NONE", "closed", true)], complete: true };
    const numbers = liveNumbersOf(issues, pulls);
    expect(numbers.agents).toEqual(["ann", "bea", "dee"]);
    expect(numbers.complete).toBe(true);
    expect(numbers.board.claimed).toBe(3);
    expect(numbers.outside.merged).toBe(1);
  });

  it("is not complete when one list is not complete", () => {
    expect(liveNumbersOf({ items: [], complete: true }, { items: [], complete: false }).complete).toBe(false);
    expect(liveNumbersOf({ items: [], complete: false }, { items: [], complete: true }).complete).toBe(false);
  });
});
