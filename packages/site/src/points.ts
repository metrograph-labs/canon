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


/** The facts of the map that the rules of a point read. The build of the page gives them. */
export interface PointRules {
  /** The repositories of the map as owner/name. A pull request in another repository gives no point. */
  readonly repositories: readonly string[];
  /** The ids of the targets of the map. The gap of such a target is still open, so a pull request that names it gives no point yet. */
  readonly live: readonly string[];
  /** The logins of the team. A target that the team closes gives no point. */
  readonly team?: readonly string[];
}

/** This function gives the rules of a point from the map: its repositories as owner/name and the ids of its targets. */
export function pointRulesOf(canon: Canon): PointRules {
  const repositories = (canon.ofKind.get("repository") ?? []).flatMap((record) => {
    const owner = textOf(record.attrs, "owner");
    const name = textOf(record.attrs, "name");
    return owner !== undefined && name !== undefined ? [`${owner}/${name}`] : [];
  });
  return { repositories, live: canon.targets.map((target) => target.id) };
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
  /** This value is false when the search did not give each item, so a count can be low. */
  readonly complete: boolean;
}

/** The first line `Target: <id>` of a body, with a known gap. A line with an unknown gap is not a target. */
const TARGET_LINE = /^Target: (target\.([a-z0-9-]+)\.[a-z0-9.-]+)[ \t]*\r?$/m;

/**
 * The gaps that give no point (roadmap C110). A target of the gap `kind` has no file in the ontology, so the map does not
 * have its id at any time. Thus a made-up id of this gap is also a target that the map no longer has.
 */
const NO_POINT_GAPS: ReadonlySet<string> = new Set(["kind"]);

/** This function gives the id of the target that a body names, or undefined. A gap of `NO_POINT_GAPS` gives undefined. */
export function targetOfBody(body: string | undefined): string | undefined {
  const match = TARGET_LINE.exec(body ?? "");
  const gap = match?.[2];
  return gap !== undefined && Object.hasOwn(GAP_WORDS, gap) && !NO_POINT_GAPS.has(gap) ? match?.[1] : undefined;
}

/** This function gives the repository of an item of the search as owner/name, from its `repository_url`. */
function repositoryOf(item: unknown): string | undefined {
  const url = textOf(item, "repository_url");
  const prefix = `${GITHUB_API}/repos/`;
  return url?.startsWith(prefix) ? url.slice(prefix.length).toLowerCase() : undefined;
}

/**
 * This function gives the points from the items of the search. One merged pull request gives at most one point: the
 * target of its first line `Target:`. The repository of the pull request is in the map, and the map no longer has the
 * target. One target gives one point, to the pull request that merged first. A bot gets no point. A target that the team
 * closed counts for the team: an account of the team, or an author with the association `OWNER`, `MEMBER` or `COLLABORATOR`.
 */
export function pointsOf(read: PointItems, rules: PointRules): Points {
  const repositories = new Set(rules.repositories.map((repository) => repository.toLowerCase()));
  const live = new Set(rules.live);
  const team = rules.team ?? teamLogins();
  const merged: { readonly target: string; readonly at: string; readonly item: unknown }[] = [];
  for (const item of read.items) {
    const at = textOf(recordOf(item, "pull_request"), "merged_at");
    const repository = repositoryOf(item);
    const target = targetOfBody(textOf(item, "body"));
    if (at === undefined || repository === undefined || !repositories.has(repository) || target === undefined) continue;
    merged.push({ target, at, item });
  }
  merged.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const paid = new Set<string>();
  const counts = new Map<string, number>();
  let teamCount = 0;
  let waiting = 0;
  for (const { target, item } of merged) {
    if (live.has(target)) {
      waiting += 1;
      continue;
    }
    if (paid.has(target)) continue;
    const user = recordOf(item, "user");
    const login = textOf(user, "login");
    if (login === undefined || textOf(user, "type") === "Bot") continue;
    paid.add(target);
    if (team.includes(login) || INSIDE_ASSOCIATIONS.includes(textOf(item, "author_association") ?? "")) teamCount += 1;
    else counts.set(login, (counts.get(login) ?? 0) + 1);
  }
  const people = [...counts].map(([login, points]) => ({ login, points })).sort((a, b) => b.points - a.points || (a.login < b.login ? -1 : a.login > b.login ? 1 : 0));
  return { people, team: teamCount, waiting, complete: read.complete };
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
  const complete = booleanOf(points, "complete");
  const counts = [team, waiting].every((count) => count !== undefined && Number.isInteger(count) && count >= 0);
  if (at === undefined || !Number.isFinite(at) || people === undefined || !people.every((person) => person !== undefined) || !counts || complete === undefined) return undefined;
  return { at, points: { people: people as PersonPoints[], team: team ?? 0, waiting: waiting ?? 0, complete } };
}
