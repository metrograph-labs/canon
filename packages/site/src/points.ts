/**
 * The points of canon (roadmap C69). A person gets one point for each target that a merged pull request closes. This
 * module has the pure parts. They are the search of GitHub, the rules of a point, the stored copy of the last read and
 * the words of the list. It uses no API of a browser, so the tests read it with Node.js. The view is in `points-view.ts`.
 */
import { GITHUB_API, INSIDE_ASSOCIATIONS, LIVE_PAGE, LIVE_PAGES, teamLogins } from "@mark1russell7/canon-ontology/live";
import { arrayOf, booleanOf, numberOf, recordOf, textOf } from "@mark1russell7/optional/read";
import { type Canon, GAP_WORDS } from "./model.ts";

/** The key of the stored copy of the last read of the points in the storage of the browser. */
export const POINTS_STORE_KEY = "canon-points-1";

/** The most people that the list shows. The words under the list count the others. */
export const POINTS_SHOWN = 10;


/** A target kind that the site derives: the start of the ids of its targets, and the login of its proposer (roadmap C110). */
export interface PointKind {
  readonly prefix: string;
  readonly proposer: string;
}

/** The facts of the map that the rules of a point read. The build of the page gives them. */
export interface PointRules {
  /** The repositories of the map as owner/name. A pull request in another repository gives no point. */
  readonly repositories: readonly string[];
  /** The ids of the targets of the map. The gap of such a target is still open, so a pull request that names it gives no point yet. */
  readonly live: readonly string[];
  /**
   * The target kinds that the site derives. A target of the gap `kind` gives a point only when its id starts with the
   * prefix of one of them. The proposer of the kind also gets one point when another person closes the target.
   */
  readonly kinds?: readonly PointKind[];
  /** The logins of the team. A target that the team closes gives no point. */
  readonly team?: readonly string[];
}

/**
 * This function gives the rules of a point from the map. The rules are the repositories of the map as owner/name, the
 * ids of its targets and the target kinds that the build derives.
 */
export function pointRulesOf(canon: Canon, kinds: readonly PointKind[] = []): PointRules {
  const repositories = (canon.ofKind.get("repository") ?? []).flatMap((record) => {
    const owner = textOf(record.attrs, "owner");
    const name = textOf(record.attrs, "name");
    return owner !== undefined && name !== undefined ? [`${owner}/${name}`] : [];
  });
  return { repositories, live: canon.targets.map((target) => target.id), kinds };
}

/** This function gives the owners of the repositories of the map, in order, for the search of GitHub. */
export function ownersOf(repositories: readonly string[]): string[] {
  return [...new Set(repositories.map((repository) => repository.split("/")[0] ?? "").filter((owner) => owner !== ""))].sort();
}

/** This function gives the words of the search: a public merged pull request of an owner of the map, with a line `Target:`. */
export function pointsQuery(owners: readonly string[]): string {
  return ['"Target: target."', "in:body", "is:pr", "is:merged", "is:public", ...owners.map((owner) => `user:${owner}`)].join(" ");
}

/** This function gives the URL of one page of the search in the REST API of GitHub. The oldest pull request comes first. */
export function pointsUrl(owners: readonly string[], page: number): string {
  const query = new URLSearchParams({ q: pointsQuery(owners), sort: "created", order: "asc", per_page: String(LIVE_PAGE), page: String(page) });
  return `${GITHUB_API}/search/issues?${query.toString()}`;
}

/** This function gives the URL of the same search on the site of GitHub, so a reader can check each point. */
export function pointsSearchUrl(owners: readonly string[], author?: string): string {
  const words = [pointsQuery(owners), ...(author === undefined ? [] : [`author:${author}`])].join(" ");
  return `https://github.com/search?type=pullrequests&q=${encodeURIComponent(words)}`;
}

/** The items of the search, and if the search gave each item. */
export interface PointItems {
  readonly items: readonly unknown[];
  readonly complete: boolean;
}

/**
 * This function reads each page of the search until a page is not full, or until `LIVE_PAGES` pages. GitHub gives at most
 * 1,000 items of a search. The function `get` gives the parsed body of the answer to a URL, and it throws when GitHub
 * refuses the read.
 */
export async function readPoints(owners: readonly string[], get: (url: string) => Promise<unknown>): Promise<PointItems> {
  const items: unknown[] = [];
  let complete = true;
  for (let page = 1; page <= LIVE_PAGES; page += 1) {
    const answer = await get(pointsUrl(owners, page));
    if (booleanOf(answer, "incomplete_results") === true) complete = false;
    const got = arrayOf(answer, "items", (item) => item) ?? [];
    items.push(...got);
    if (got.length < LIVE_PAGE) return { items, complete };
  }
  return { items, complete: false };
}

/** The points of one person. */
export interface PersonPoints {
  readonly login: string;
  readonly points: number;
}

/** The points of all people, from one read of the search. */
export interface Points {
  /** The people with points: the most points first, then by login. */
  readonly people: readonly PersonPoints[];
  /** This count is the targets that the team closed. The team gets no points. */
  readonly team: number;
  /** This count is the merged pull requests that name a target that the map still has. */
  readonly waiting: number;
  /** This count is the points that went to the proposers of target kinds. They are also in the counts of `people`. */
  readonly proposed: number;
  /** This value is false when the search did not give each item, so a count can be low. */
  readonly complete: boolean;
}

/** The first line `Target: <id>` of a body, with a known gap. A line with an unknown gap is not a target. */
const TARGET_LINE = /^Target: (target\.([a-z0-9-]+)\.[a-z0-9.-]+)[ \t]*\r?$/m;

/** This function gives the id of the target that a body names, or undefined. */
export function targetOfBody(body: string | undefined): string | undefined {
  const match = TARGET_LINE.exec(body ?? "");
  const gap = match?.[2];
  return gap !== undefined && Object.hasOwn(GAP_WORDS, gap) ? match?.[1] : undefined;
}

/** The start of the id of each target of a target kind. */
const KIND_TARGET = "target.kind.";

/**
 * This function gives the kind of a target of the gap `kind`, or undefined for a target of another gap. A target of a
 * kind that the site does not derive gives `null`: it gives no point.
 */
function kindOfTarget(target: string, kinds: readonly PointKind[]): PointKind | null | undefined {
  if (!target.startsWith(KIND_TARGET)) return undefined;
  return kinds.find((kind) => target.startsWith(kind.prefix)) ?? null;
}

/** This function gives the repository of an item of the search as owner/name, from its `repository_url`. */
function repositoryOf(item: unknown): string | undefined {
  const url = textOf(item, "repository_url");
  const prefix = `${GITHUB_API}/repos/`;
  return url?.startsWith(prefix) ? url.slice(prefix.length).toLowerCase() : undefined;
}

/** A closed target: its id, its kind, the login of the person who closed it and the time of the merge. */
export interface ClosedTarget {
  readonly target: string;
  /** The target kind of a target of the gap `kind`, or undefined for a target of another gap. */
  readonly kind: PointKind | undefined;
  readonly login: string;
  /** This value is true when the team closed the target. */
  readonly team: boolean;
  /** The time of the merge, as ISO 8601. */
  readonly at: string;
}

/** The closed targets of one read of the search, and the merged pull requests that name a target of the map. */
export interface Closed {
  /** The closed targets, in the order of their merges. */
  readonly targets: readonly ClosedTarget[];
  /** This count is the merged pull requests that name a target that the map still has. */
  readonly waiting: number;
}

/**
 * This function gives the closed targets from the items of the search. One merged pull request closes at most one target:
 * the target of its first line `Target:`. The repository of the pull request is in the map, and the map no longer has the
 * target. One target has one closer: the author of the pull request that merged first. A bot closes no target.
 *
 * The team closed a target when its author is an account of the team, or has the association `OWNER`, `MEMBER` or
 * `COLLABORATOR`. A target of a target kind that the site does not derive is not in the list (roadmap C110).
 */
export function closedOf(read: PointItems, rules: PointRules): Closed {
  const repositories = new Set(rules.repositories.map((repository) => repository.toLowerCase()));
  const live = new Set(rules.live);
  const team = rules.team ?? teamLogins();
  const kinds = rules.kinds ?? [];
  const merged: { readonly target: string; readonly kind: PointKind | undefined; readonly at: string; readonly item: unknown }[] = [];
  for (const item of read.items) {
    const at = textOf(recordOf(item, "pull_request"), "merged_at");
    const repository = repositoryOf(item);
    const target = targetOfBody(textOf(item, "body"));
    if (at === undefined || repository === undefined || !repositories.has(repository) || target === undefined) continue;
    const kind = kindOfTarget(target, kinds);
    if (kind === null) continue;
    merged.push({ target, kind, at, item });
  }
  merged.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const closed = new Set<string>();
  const targets: ClosedTarget[] = [];
  let waiting = 0;
  for (const { target, kind, at, item } of merged) {
    if (live.has(target)) {
      waiting += 1;
      continue;
    }
    if (closed.has(target)) continue;
    const user = recordOf(item, "user");
    const login = textOf(user, "login");
    if (login === undefined || textOf(user, "type") === "Bot") continue;
    closed.add(target);
    const inside = isTeamOf(team, login) || INSIDE_ASSOCIATIONS.includes(textOf(item, "author_association") ?? "");
    targets.push({ target, kind, login, team: inside, at });
  }
  return { targets, waiting };
}

/** This function tells if a login is an account of the team. GitHub logins ignore case. */
function isTeamOf(team: readonly string[], login: string): boolean {
  return team.some((member) => member.toLowerCase() === login.toLowerCase());
}

/**
 * This function gives the points from the items of the search. Each closed target of `closedOf` gives one point to the
 * person who closed it. A target that the team closed counts for the team, and gives no point.
 *
 * A target of a target kind gives a point only when the site derives the kind (roadmap C110). When another person closes
 * it, the proposer of the kind also gets one point. A proposer of the team gets no point.
 */
export function pointsOf(read: PointItems, rules: PointRules): Points {
  const team = rules.team ?? teamLogins();
  const { targets, waiting } = closedOf(read, rules);
  // GitHub logins ignore case, so the counts go by the login in lower case. A person keeps the first form of the login.
  const counts = new Map<string, PersonPoints>();
  const add = (login: string): void => {
    const old = counts.get(login.toLowerCase());
    counts.set(login.toLowerCase(), { login: old?.login ?? login, points: (old?.points ?? 0) + 1 });
  };
  let teamCount = 0;
  let proposed = 0;
  for (const { kind, login, team: inside } of targets) {
    if (inside) teamCount += 1;
    else add(login);
    if (kind === undefined || kind.proposer.toLowerCase() === login.toLowerCase() || isTeamOf(team, kind.proposer)) continue;
    proposed += 1;
    add(kind.proposer);
  }
  const people = [...counts.values()].sort((a, b) => b.points - a.points || (a.login < b.login ? -1 : a.login > b.login ? 1 : 0));
  return { people, team: teamCount, waiting, proposed, complete: read.complete };
}

/** This function gives a count with its noun, for example "1 target" or "3 targets". */
function countOf(count: number, one: string, many: string): string {
  return `${count.toLocaleString("en")} ${count === 1 ? one : many}`;
}

/** This function gives the words under the list: the people that the list does not show, the team and the waiting pull requests. */
export function pointsWords(points: Points): string[] {
  const words: string[] = [];
  if (points.people.length === 0) words.push("No points yet. Close a target, and be the first.");
  const more = points.people.length - POINTS_SHOWN;
  if (more > 0) words.push(`${countOf(more, "more person has", "more people have")} points.`);
  if (points.team > 0) words.push(`The team closed ${countOf(points.team, "target", "targets")}. The team gets no points.`);
  if (points.proposed > 0) words.push(`${countOf(points.proposed, "point went", "points went")} to the proposers of target kinds.`);
  if (points.waiting > 0) words.push(`${countOf(points.waiting, "merged pull request names", "merged pull requests name")} a target that the map still has. The point comes when the map no longer has the target.`);
  if (!points.complete) words.push("GitHub gave only a part of the search, so a count can be low.");
  return words;
}

/** The stored copy of a read of the points: its time and its points. */
export interface StoredPoints {
  /** This time is the end of the read, in milliseconds since 1970. */
  readonly at: number;
  readonly points: Points;
}

/** This function reads the points of one person of a stored copy, or gives undefined. */
function personPointsOf(item: unknown): PersonPoints | undefined {
  const login = textOf(item, "login");
  const points = numberOf(item, "points");
  return login !== undefined && points !== undefined && Number.isInteger(points) && points > 0 ? { login, points } : undefined;
}

/** This function reads the stored copy of the points, or gives undefined for a text that is not a stored copy. */
export function storedPointsOf(text: string | null | undefined): StoredPoints | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text ?? "");
  } catch {
    return undefined;
  }
  const at = numberOf(value, "at");
  const points = recordOf(value, "points");
  const people = arrayOf(points, "people", (item) => item)?.map(personPointsOf);
  const team = numberOf(points, "team");
  const waiting = numberOf(points, "waiting");
  // A copy from before roadmap C110 has no count of the proposers.
  const proposed = numberOf(points, "proposed") ?? 0;
  const complete = booleanOf(points, "complete");
  const counts = [team, waiting, proposed].every((count) => count !== undefined && Number.isInteger(count) && count >= 0);
  if (at === undefined || !Number.isFinite(at) || people === undefined || !people.every((person) => person !== undefined) || !counts || complete === undefined) return undefined;
  return { at, points: { people: people as PersonPoints[], team: team ?? 0, waiting: waiting ?? 0, proposed, complete } };
}
