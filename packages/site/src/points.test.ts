import type { ClosedTarget } from "@mark1russell7/canon-ontology";
import { describe, expect, it } from "vitest";
import { countedTargets, pointsOf } from "../scripts/points-data.ts";
import { type PointKind, type Points, pointsSearchUrl, pointsWords } from "./points.ts";

const KINDS: readonly PointKind[] = [
  { prefix: "target.kind.octocat.function-entry.", proposer: "Octocat" },
  { prefix: "target.kind.team-person.own.", proposer: "Team-Person" },
];
const TEAM = ["team-person"];

/** This function gives a closed target of the ledger. The id of a target of a kind gives its kind. */
function closed(target: string, author = "outside-one", association = "CONTRIBUTOR"): ClosedTarget {
  const [, , proposer = "", name = ""] = target.split(".");
  const kind = target.startsWith("target.kind.") ? { targetKind: `target-kind.${proposer}.${name}`, proposer } : {};
  return { target, title: "A gap", size: "S", gap: "find-copy", home: "acme/rigor", ...kind, pr: "https://github.com/acme/rigor/pull/1", author, association, mergedAt: "2026-12-09T10:00:00Z", left: { commit: "a".repeat(40), at: "2026-12-10T10:00:00Z" } };
}

const pointsFor = (...targets: readonly ClosedTarget[]): Points => pointsOf(targets, KINDS, ["acme"], TEAM);

describe("pointsOf", () => {
  it("gives one point for each closed target, the most points first, then by login", () => {
    const points = pointsFor(closed("target.a.1", "zed"), closed("target.a.2", "zed"), closed("target.a.3", "bob"), closed("target.a.4", "amy"));
    expect(points).toEqual({ people: [{ login: "zed", points: 2 }, { login: "amy", points: 1 }, { login: "bob", points: 1 }], closed: 4, team: 0, proposed: 0, owners: ["acme"] });
  });

  it("counts the team apart: an account of the team, and a member of the repository", () => {
    const points = pointsFor(closed("target.a.1", "Team-Person"), closed("target.a.2", "owner-login", "OWNER"), closed("target.a.3"));
    expect(points).toMatchObject({ people: [{ login: "outside-one", points: 1 }], closed: 3, team: 2 });
  });

  it("gives one point to the proposer of the kind, and counts a login in each case as one person", () => {
    const points = pointsFor(closed("target.find-copy.one", "octocat"), closed("target.kind.octocat.function-entry.acme.rigor.two", "amy"));
    expect(points).toMatchObject({ people: [{ login: "octocat", points: 2 }, { login: "amy", points: 1 }], proposed: 1 });
  });

  it("gives the proposer a point when the team closes a target of the kind", () => {
    expect(pointsFor(closed("target.kind.octocat.function-entry.acme.rigor.c", "team-person"))).toMatchObject({ people: [{ login: "Octocat", points: 1 }], team: 1, proposed: 1 });
  });

  it("gives the proposer no second point for an own target, and no point when the proposer is of the team", () => {
    const points = pointsFor(closed("target.kind.octocat.function-entry.acme.rigor.a", "octocat"), closed("target.kind.team-person.own.acme.rigor.b", "amy"));
    expect(points).toMatchObject({ people: [{ login: "amy", points: 1 }, { login: "octocat", points: 1 }], proposed: 0 });
  });

  it("gives nothing for a target of a kind that the site does not derive, for example a refused kind", () => {
    const refused = closed("target.kind.octocat.made-up.acme.rigor.median");
    expect(pointsFor(refused)).toMatchObject({ people: [], closed: 0 });
    expect(countedTargets([refused, closed("target.a.1")], KINDS).map((one) => one.target)).toEqual(["target.a.1"]);
  });
});

describe("pointsWords", () => {
  it("tells that nobody has points yet", () => {
    expect(pointsWords({ people: [], closed: 0, team: 0, proposed: 0, owners: [] })).toEqual(["No points yet. Close a target, and be the first."]);
  });

  it("tells the people that the list does not show, the team and the proposers", () => {
    const people = Array.from({ length: 12 }, (_, index) => ({ login: `person-${String(index)}`, points: 1 }));
    expect(pointsWords({ people, closed: 13, team: 1, proposed: 3, owners: [] })).toEqual([
      "2 more people have points.",
      "The team closed 1 target. The team gets no points.",
      "3 points went to the proposers of target kinds.",
    ]);
  });
});

describe("pointsSearchUrl", () => {
  it("gives the public merged pull requests of the accounts with a line Target:, also of one person", () => {
    const query = (url: string): string | null => new URL(url).searchParams.get("q");
    expect(query(pointsSearchUrl(["a-org", "b-org"]))).toBe('"Target: target." in:body is:pr is:merged is:public user:a-org user:b-org');
    expect(query(pointsSearchUrl(["a-org"], "amy"))).toMatch(/user:a-org author:amy$/);
  });
});
