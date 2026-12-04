import { GITHUB_API, LIVE_PAGE } from "@mark1russell7/canon-ontology/live";
import { describe, expect, it } from "vitest";
import { canonOf } from "./model.ts";
import { closedOf, ownersOf, type PointRules, pointRulesOf, pointsOf, pointsQuery, pointsSearchUrl, pointsUrl, pointsWords, readPoints, storedPointsOf, targetOfBody } from "./points.ts";

const RULES: PointRules = {
  repositories: ["example-org/home", "example-org/other"],
  live: ["target.build-function.still-open", "target.kind.octocat.function-entry.acme.rigor.open"],
  kinds: [{ prefix: "target.kind.octocat.function-entry.", proposer: "Octocat" }, { prefix: "target.kind.team-person.own.", proposer: "Team-Person" }],
  team: ["team-person"],
};

interface ItemFacts {
  readonly login?: string;
  readonly type?: string;
  readonly association?: string;
  readonly repository?: string;
  readonly merged?: string | null;
  readonly body?: string;
}

/** This function gives one item of the search of GitHub, with the fields that the rules read. */
function item(facts: ItemFacts): unknown {
  return {
    user: { login: facts.login ?? "outside-one", type: facts.type ?? "User" },
    author_association: facts.association ?? "CONTRIBUTOR",
    repository_url: `${GITHUB_API}/repos/${facts.repository ?? "example-org/home"}`,
    pull_request: { merged_at: facts.merged === undefined ? "2026-12-01T10:00:00Z" : facts.merged },
    body: facts.body ?? "Target: target.build-function.done-one\n\nThe work.",
  };
}

function read(...items: unknown[]): { items: unknown[]; complete: boolean } {
  return { items, complete: true };
}

describe("targetOfBody", () => {
  it("gives the target of the first line Target: with a known gap", () => {
    expect(targetOfBody("Intro.\nTarget: target.move-copy.a.b-c\nTarget: target.find-copy.x")).toBe("target.move-copy.a.b-c");
    expect(targetOfBody("Target: target.test-gate.one  \r\nMore.")).toBe("target.test-gate.one");
  });

  it("gives no target for an unknown gap, a line with more words or no line", () => {
    expect(targetOfBody("Target: target.no-such-gap.one")).toBeUndefined();
    // A target of a proposal (canon#133) gives a point.
    expect(targetOfBody("Target: target.proposed.proposal.one")).toBe("target.proposed.proposal.one");
    // A target of a kind (canon#148) has no file, but the site derives it (roadmap C110).
    expect(targetOfBody("Target: target.kind.person.name.one")).toBe("target.kind.person.name.one");
    expect(targetOfBody("Target: target.build-function.one and more")).toBeUndefined();
    expect(targetOfBody("See Target: target.build-function.one")).toBeUndefined();
    expect(targetOfBody("Target: target.constructor.one")).toBeUndefined();
    expect(targetOfBody(undefined)).toBeUndefined();
  });
});

describe("pointsOf", () => {
  it("gives one point for each closed target, the most points first, then by login", () => {
    const points = pointsOf(
      read(
        item({ login: "zed", body: "Target: target.build-function.a" }),
        item({ login: "zed", body: "Target: target.find-copy.b" }),
        item({ login: "amy", body: "Target: target.move-copy.c" }),
        item({ login: "bob", body: "Target: target.move-copy.d" }),
      ),
      RULES,
    );
    expect(points.people).toEqual([
      { login: "zed", points: 2 },
      { login: "amy", points: 1 },
      { login: "bob", points: 1 },
    ]);
    expect(points).toMatchObject({ team: 0, waiting: 0, complete: true });
  });

  it("gives the point of a target to the first merge only", () => {
    const points = pointsOf(
      read(
        item({ login: "late", merged: "2026-12-03T00:00:00Z", body: "Target: target.find-home.same" }),
        item({ login: "early", merged: "2026-12-02T00:00:00Z", body: "Target: target.find-home.same" }),
      ),
      RULES,
    );
    expect(points.people).toEqual([{ login: "early", points: 1 }]);
  });

  it("counts a target of the map as waiting, not as a point", () => {
    const points = pointsOf(read(item({ body: "Target: target.build-function.still-open" })), RULES);
    expect(points.people).toEqual([]);
    expect(points.waiting).toBe(1);
  });

  it("counts the team apart, and gives nothing to a bot, an open pull request or another repository", () => {
    const points = pointsOf(
      read(
        item({ login: "team-person", body: "Target: target.correct-map.a" }),
        item({ login: "owner-login", association: "OWNER", body: "Target: target.correct-map.b" }),
        item({ login: "helper[bot]", type: "Bot", body: "Target: target.correct-map.c" }),
        item({ merged: null, body: "Target: target.correct-map.d" }),
        item({ repository: "someone-else/fork", body: "Target: target.correct-map.e" }),
        item({ repository: "Example-Org/Home", body: "Target: target.correct-map.f" }),
      ),
      RULES,
    );
    expect(points.team).toBe(2);
    expect(points.people).toEqual([{ login: "outside-one", points: 1 }]);
  });

  it("keeps the flag of an incomplete search", () => {
    expect(pointsOf({ items: [], complete: false }, RULES).complete).toBe(false);
  });

  it("gives a point for a target of a derived kind, and one point to the proposer of the kind", () => {
    const points = pointsOf(read(item({ login: "amy", body: "Target: target.kind.octocat.function-entry.acme.rigor.median" })), RULES);
    expect(points.people).toEqual([
      { login: "Octocat", points: 1 },
      { login: "amy", points: 1 },
    ]);
    expect(points.proposed).toBe(1);
  });

  it("counts a login in each case as one person", () => {
    const points = pointsOf(
      read(
        item({ login: "octocat", body: "Target: target.find-copy.one" }),
        item({ login: "amy", body: "Target: target.kind.octocat.function-entry.acme.rigor.two" }),
      ),
      RULES,
    );
    expect(points.people).toEqual([{ login: "octocat", points: 2 }, { login: "amy", points: 1 }]);
  });

  it("gives nothing for a target of a kind that the site does not derive, and waits for a target that the map still has", () => {
    const points = pointsOf(
      read(
        item({ body: "Target: target.kind.octocat.made-up.acme.rigor.median" }),
        item({ body: "Target: target.kind.octocat.function-entry.acme.rigor.open" }),
      ),
      RULES,
    );
    expect(points.people).toEqual([]);
    expect(points).toMatchObject({ waiting: 1, proposed: 0 });
  });

  it("gives the proposer no second point for an own target, and no point when the proposer is of the team", () => {
    const points = pointsOf(
      read(
        item({ login: "octocat", body: "Target: target.kind.octocat.function-entry.acme.rigor.a" }),
        item({ login: "amy", body: "Target: target.kind.team-person.own.acme.rigor.b" }),
      ),
      RULES,
    );
    expect(points.people).toEqual([
      { login: "amy", points: 1 },
      { login: "octocat", points: 1 },
    ]);
    expect(points.proposed).toBe(0);
  });

  it("gives the proposer a point when the team closes a target of the kind", () => {
    const points = pointsOf(read(item({ login: "Team-Person", body: "Target: target.kind.octocat.function-entry.acme.rigor.c" })), RULES);
    expect(points.people).toEqual([{ login: "Octocat", points: 1 }]);
    expect(points).toMatchObject({ team: 1, proposed: 1 });
  });
});

describe("closedOf", () => {
  it("gives each closed target once, at its first merge, with its login, its kind and the flag of the team", () => {
    const closed = closedOf(
      read(
        item({ login: "late", merged: "2026-12-03T00:00:00Z", body: "Target: target.find-home.same" }),
        item({ login: "early", merged: "2026-12-02T00:00:00Z", body: "Target: target.find-home.same" }),
        item({ login: "team-person", merged: "2026-12-04T00:00:00Z", body: "Target: target.kind.octocat.function-entry.acme.rigor.x" }),
      ),
      RULES,
    );
    expect(closed.targets).toEqual([
      { target: "target.find-home.same", kind: undefined, login: "early", team: false, at: "2026-12-02T00:00:00Z" },
      {
        target: "target.kind.octocat.function-entry.acme.rigor.x",
        kind: { prefix: "target.kind.octocat.function-entry.", proposer: "Octocat" },
        login: "team-person",
        team: true,
        at: "2026-12-04T00:00:00Z",
      },
    ]);
    expect(closed.waiting).toBe(0);
  });

  it("counts a target that the map still has as waiting, and skips a bot, an open pull request and another repository", () => {
    const closed = closedOf(
      read(
        item({ body: "Target: target.build-function.still-open" }),
        item({ login: "helper[bot]", type: "Bot", body: "Target: target.correct-map.c" }),
        item({ merged: null, body: "Target: target.correct-map.d" }),
        item({ repository: "someone-else/fork", body: "Target: target.correct-map.e" }),
      ),
      RULES,
    );
    expect(closed).toEqual({ targets: [], waiting: 1 });
  });

  it("gives the same people and the same team as the points", () => {
    const items = read(
      item({ login: "zed", body: "Target: target.build-function.a" }),
      item({ login: "owner-login", association: "OWNER", body: "Target: target.correct-map.b" }),
    );
    const closed = closedOf(items, RULES);
    const points = pointsOf(items, RULES);
    expect(closed.targets.filter((target) => target.team)).toHaveLength(points.team);
    expect(closed.targets.filter((target) => !target.team).map((target) => target.login)).toEqual(points.people.map((person) => person.login));
  });
});

describe("pointsWords", () => {
  it("tells that nobody has points yet", () => {
    expect(pointsWords({ people: [], team: 0, waiting: 0, proposed: 0, complete: true })).toEqual(["No points yet. Close a target, and be the first."]);
  });

  it("tells the people that the list does not show, the team, the waiting pull requests and a partial search", () => {
    const people = Array.from({ length: 12 }, (_, index) => ({ login: `person-${index}`, points: 1 }));
    expect(pointsWords({ people, team: 1, waiting: 2, proposed: 3, complete: false })).toEqual([
      "2 more people have points.",
      "The team closed 1 target. The team gets no points.",
      "3 points went to the proposers of target kinds.",
      "2 merged pull requests name a target that the map still has. The point comes when the map no longer has the target.",
      "GitHub gave only a part of the search, so a count can be low.",
    ]);
  });
});

describe("the search", () => {
  it("asks for the public merged pull requests of the owners with a line Target:", () => {
    expect(pointsQuery(["a-org", "b-org"])).toBe('"Target: target." in:body is:pr is:merged is:public user:a-org user:b-org');
    const url = new URL(pointsUrl(["a-org"], 2));
    expect(url.origin + url.pathname).toBe(`${GITHUB_API}/search/issues`);
    expect(url.searchParams.get("q")).toBe(pointsQuery(["a-org"]));
    expect(url.searchParams.get("page")).toBe("2");
    expect(url.searchParams.get("per_page")).toBe(String(LIVE_PAGE));
    expect(decodeURIComponent(pointsSearchUrl(["a-org"], "amy"))).toContain("user:a-org author:amy");
  });

  it("reads the pages until a page is not full, and keeps the flag of an incomplete answer", async () => {
    const pages = [Array.from({ length: LIVE_PAGE }, () => ({})), [{}]];
    const urls: string[] = [];
    const got = await readPoints(["a-org"], (url) => {
      urls.push(url);
      return Promise.resolve({ incomplete_results: urls.length === 2, items: pages[urls.length - 1] });
    });
    expect(urls).toHaveLength(2);
    expect(got.items).toHaveLength(LIVE_PAGE + 1);
    expect(got.complete).toBe(false);
  });

  it("gives the owners of the repositories once, in order", () => {
    expect(ownersOf(["b-org/x", "a-org/y", "b-org/z", "broken"])).toEqual(["a-org", "b-org", "broken"]);
  });

  it("takes the repositories and the target ids of the map", () => {
    const rules = pointRulesOf(
      canonOf([
        { id: "repository.example-org.home", kind: "repository", attrs: { owner: "example-org", name: "home" } },
        { id: "repository.no-name", kind: "repository", attrs: { owner: "example-org" } },
        { id: "target.find-home.x", kind: "target", attrs: { gap: "find-home", size: "S", claimable: true, home: "repository.example-org.home" } },
      ]),
    );
    expect(rules.repositories).toEqual(["example-org/home"]);
    expect(rules.live).toEqual(["target.find-home.x"]);
    expect(rules.kinds).toEqual([]);
  });
});

describe("storedPointsOf", () => {
  const STORED = { at: 1_000, points: { people: [{ login: "amy", points: 2 }], team: 1, waiting: 0, proposed: 1, complete: true } };

  it("reads a stored copy, also a copy from before the count of the proposers", () => {
    expect(storedPointsOf(JSON.stringify(STORED))).toEqual(STORED);
    const { proposed: _proposed, ...old } = STORED.points;
    expect(storedPointsOf(JSON.stringify({ ...STORED, points: old }))?.points.proposed).toBe(0);
  });

  it("refuses a text that is not a stored copy", () => {
    expect(storedPointsOf(null)).toBeUndefined();
    expect(storedPointsOf("{")).toBeUndefined();
    expect(storedPointsOf(JSON.stringify({ ...STORED, at: "now" }))).toBeUndefined();
    expect(storedPointsOf(JSON.stringify({ ...STORED, points: { ...STORED.points, people: [{ login: "amy", points: 0 }] } }))).toBeUndefined();
    expect(storedPointsOf(JSON.stringify({ ...STORED, points: { ...STORED.points, team: -1 } }))).toBeUndefined();
    expect(storedPointsOf(JSON.stringify({ ...STORED, points: { ...STORED.points, proposed: 0.5 } }))).toBeUndefined();
  });
});
