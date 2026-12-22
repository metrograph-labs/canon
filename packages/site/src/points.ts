/**
 * The points of canon (roadmap C69). A person gets one point for each target that a merged pull request closes. The build
 * counts the points from the ledger of the closed targets (roadmap C75), and the page reads them from one file. This module
 * has the types and the words of the list. It uses no API of a browser, so the tests read it with Node.js.
 */

/** The most people that the list shows. The words under the list count the others. */
export const POINTS_SHOWN = 10;

/** A target kind that the site derives: the start of the ids of its targets, and the login of its proposer (roadmap C110). */
export interface PointKind {
  readonly prefix: string;
  readonly proposer: string;
}

/** The points of one person. */
export interface PersonPoints {
  readonly login: string;
  readonly points: number;
}

/** The points of all people, from the ledger. */
export interface Points {
  /** The people with points: the most points first, then by login. */
  readonly people: readonly PersonPoints[];
  /** This count is the closed targets of the ledger. */
  readonly closed: number;
  /** This count is the targets that the team closed. The team gets no points. */
  readonly team: number;
  /** This count is the points that went to the proposers of target kinds. They are also in the counts of `people`. */
  readonly proposed: number;
  /** The accounts of the repositories of the map, for the link to the pull requests of a person. */
  readonly owners: readonly string[];
}

/** This function gives the URL of the search of the pull requests that name a target, so a reader can check each point. */
export function pointsSearchUrl(owners: readonly string[], author?: string): string {
  const words = ['"Target: target."', "in:body", "is:pr", "is:merged", "is:public", ...owners.map((owner) => `user:${owner}`), ...(author === undefined ? [] : [`author:${author}`])];
  return `https://github.com/search?type=pullrequests&q=${encodeURIComponent(words.join(" "))}`;
}

/** This function gives a count with its noun, for example "1 target" or "3 targets". */
function countOf(count: number, one: string, many: string): string {
  return `${count.toLocaleString("en")} ${count === 1 ? one : many}`;
}

/** This function gives the words under the list: the people that the list does not show, the team and the proposers. */
export function pointsWords(points: Points): string[] {
  const words: string[] = [];
  if (points.people.length === 0) words.push("No points yet. Close a target, and be the first.");
  const more = points.people.length - POINTS_SHOWN;
  if (more > 0) words.push(`${countOf(more, "more person has", "more people have")} points.`);
  if (points.team > 0) words.push(`The team closed ${countOf(points.team, "target", "targets")}. The team gets no points.`);
  if (points.proposed > 0) words.push(`${countOf(points.proposed, "point went", "points went")} to the proposers of target kinds.`);
  return words;
}
