/**
 * The live numbers of the home page (roadmap C23). This module has the pure parts. They are the tiles, the page of
 * GitHub that gives each number, the stored copy of the last read and the words of each state. It uses no API of a browser, so the
 * tests read it with Node.js. The view is in `live-view.ts`.
 */
import type { LiveNumbers } from "@mark1russell7/canon-ontology/live";
import { ONTOLOGY_REPOSITORY } from "@mark1russell7/canon-ontology/targets";
import { arrayOf, booleanOf, numberOf, recordOf } from "@mark1russell7/optional/read";
import { agoOf } from "@mark1russell7/text/english";

/**
 * This function gives the line that tells why the board has fewer targets than the map. The map has each claimable
 * target, and the board keeps only a part of them open. The count of the board is the open issues, with a claim or not.
 */
export function boardWords(numbers: LiveNumbers | undefined, claimable: number): string {
  const room = "A closed target makes room for the next one.";
  if (!numbers) return `The board shows a part of the ${claimable} claimable targets of the map. ${room}`;
  const on = numbers.board.open + numbers.board.claimed;
  return `${on} of the ${claimable} claimable targets of the map ${on === 1 ? "is" : "are"} on the board now. ${room}`;
}

/** The key of the stored copy of the last read in the storage of the browser. */
export const STORE_KEY = "canon-live-1";

/** The age in milliseconds after which the page reads GitHub again: 10 minutes. */
export const READ_AGAIN_MS = 10 * 60_000;

/** One tile of the live numbers. */
export interface Tile {
  readonly key: "open" | "claimed" | "done" | "outside" | "agents";
  /** The number as text, for example "20" or "1,000+". */
  readonly value: string;
  readonly label: string;
  readonly detail: string;
  /** The page of GitHub that gives the number, so a reader can check it. */
  readonly url: string;
}

/** This function gives a count as text. A count from a list that is not complete is a lower bound, so it ends with "+". */
function countText(count: number, complete: boolean): string {
  return `${count.toLocaleString("en")}${complete ? "" : "+"}`;
}

/** This function gives the URL of a search of the issues or the pull requests of the repository. */
export function searchUrl(list: "issues" | "pulls", words: readonly string[], repository: string = ONTOLOGY_REPOSITORY): string {
  return `https://github.com/${repository}/${list}?q=${encodeURIComponent(words.join(" "))}`;
}

/** This function gives the words of a search that leave out an author. A bot `name[bot]` is the author `app/name`. */
function notAuthor(login: string): string {
  const bot = /^(.+)\[bot\]$/.exec(login);
  return `-author:${bot ? `app/${bot[1] ?? ""}` : login}`;
}

/**
 * This function gives the tile of the closed targets. The count `closed` comes from the ledger of the ontology (roadmap
 * C75), as the points do, and not from the issues of the board. A map with no ledger gives a dash.
 */
export function doneTile(closed: number, repository: string = ONTOLOGY_REPOSITORY): Tile {
  const start = closed === 0;
  return {
    key: "done",
    value: start ? "–" : closed.toLocaleString("en"),
    label: "done",
    detail: start ? "the daily import counts the closed targets" : "a merged pull request closed the target",
    url: start ? `https://github.com/${repository}` : `https://github.com/${repository}/tree/main/ontology/closed`,
  };
}

/** This function gives the five tiles of the live numbers. The count `closed` is the closed targets of the ledger. */
export function tilesOf(numbers: LiveNumbers, closed: number, repository: string = ONTOLOGY_REPOSITORY): Tile[] {
  const { board, outside, agents, complete } = numbers;
  const target = ["is:issue", "label:target"];
  const pulls = outside.merged + outside.open + outside.closed;
  return [
    { key: "open", value: countText(board.open, complete), label: "open targets", detail: "on the board, with no claim", url: searchUrl("issues", [...target, "is:open", "no:assignee"], repository) },
    { key: "claimed", value: countText(board.claimed, complete), label: "claimed", detail: "a claim ends after 48 hours with no pull request", url: searchUrl("issues", [...target, "is:open", "assignee:*"], repository) },
    doneTile(closed, repository),
    {
      key: "outside",
      value: countText(pulls, complete),
      label: pulls === 1 ? "pull request from outside" : "pull requests from outside",
      detail: `${outside.merged.toLocaleString("en")} merged, ${outside.open.toLocaleString("en")} open, ${outside.closed.toLocaleString("en")} closed`,
      url: searchUrl("pulls", ["is:pr", ...[...outside.inside, ...outside.bots].map(notAuthor)], repository),
    },
    {
      key: "agents",
      value: countText(agents.length, complete),
      label: agents.length === 1 ? "agent" : "agents",
      detail: "from outside, with a claim or a pull request",
      url: agents.length === 0 ? searchUrl("issues", ["is:issue", "label:target"], repository) : searchUrl("pulls", ["is:pr", ...agents.map((login) => `author:${login}`)], repository),
    },
  ];
}

/** The stored copy of a read: its time and its numbers. */
export interface StoredRead {
  /** This time is the end of the read, in milliseconds since 1970. */
  readonly at: number;
  readonly numbers: LiveNumbers;
}

/** This function reads a list of texts, or gives undefined when the list has an item that is not a text. */
function textsOf(value: unknown, key: string): string[] | undefined {
  const items = arrayOf(value, key, (item) => item);
  return items?.every((item) => typeof item === "string") ? [...(items as readonly string[])] : undefined;
}

/** This function reads the counts of a record, or gives undefined when one is not a number. */
function countsOf<K extends string>(value: unknown, keys: readonly K[]): Record<K, number> | undefined {
  const counts = {} as Record<K, number>;
  for (const key of keys) {
    const count = numberOf(value, key);
    if (count === undefined || !Number.isInteger(count) || count < 0) return undefined;
    counts[key] = count;
  }
  return counts;
}

/** This function reads the stored copy of a read, or gives undefined for a text that is not a stored read. */
export function storedOf(text: string | null | undefined): StoredRead | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text ?? "");
  } catch {
    return undefined;
  }
  const at = numberOf(value, "at");
  const numbers = recordOf(value, "numbers");
  const board = recordOf(numbers, "board");
  const outside = recordOf(numbers, "outside");
  const boardCounts = countsOf(board, ["open", "claimed", "done"] as const);
  const outsideCounts = countsOf(outside, ["open", "merged", "closed"] as const);
  const claimers = textsOf(board, "claimers");
  const authors = textsOf(outside, "authors");
  const inside = textsOf(outside, "inside");
  const bots = textsOf(outside, "bots");
  const agents = textsOf(numbers, "agents");
  const complete = booleanOf(numbers, "complete");
  if (at === undefined || !Number.isFinite(at) || !boardCounts || !outsideCounts || !claimers || !authors || !inside || !bots || !agents || complete === undefined) return undefined;
  return { at, numbers: { board: { ...boardCounts, claimers }, outside: { ...outsideCounts, authors, inside, bots }, agents, complete } };
}

/** A stored read of any kind: it has the time of the end of the read, in milliseconds since 1970. */
export interface Dated {
  readonly at: number;
}

/** The state of a read of GitHub, with its stored copy. */
export type LiveState<S extends Dated = StoredRead> =
  | { readonly kind: "reading"; readonly stored?: S | undefined }
  | { readonly kind: "read"; readonly stored: S }
  | {
      readonly kind: "refused";
      readonly stored?: S | undefined;
      /** This time is the end of the limit of GitHub for this browser, in milliseconds since 1970, when GitHub gives it. */
      readonly until?: number | undefined;
    };

/** This function gives a time of the day of the reader, for example "14:05". */
function clockOf(at: number): string {
  return new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

/** This function gives the words of the state, with the age of the numbers. */
export function stateWords(state: LiveState<Dated>, now: number): string {
  const age = state.stored ? `Read from GitHub ${agoOf(state.stored.at, now)}.` : "";
  if (state.kind === "read") return age;
  if (state.kind === "reading") return state.stored ? `${age} Reading again.` : "Reading GitHub.";
  const refused = state.until !== undefined && state.until > now ? `GitHub limits the reads of this browser until ${clockOf(state.until)}.` : "GitHub did not answer the read.";
  return state.stored ? `${refused} These numbers are from ${agoOf(state.stored.at, now)}.` : `${refused} The board is on GitHub.`;
}

/** The facts that tell if the page reads GitHub again. */
export interface ReadClock {
  readonly stored?: Dated | undefined;
  /** This time is the start of the last read, also a refused read, in milliseconds since 1970. */
  readonly lastTry?: number | undefined;
  /** This time is the end of the limit of GitHub for this browser, in milliseconds since 1970. */
  readonly until?: number | undefined;
}

/**
 * This function tells if the page reads GitHub again. It does not read before the end of the limit of GitHub, or less
 * than `READ_AGAIN_MS` after its last read. Else it reads when it has no stored read, or when the stored read is old.
 */
export function readsAgain(clock: ReadClock, now: number): boolean {
  if (clock.until !== undefined && clock.until > now) return false;
  if (clock.lastTry !== undefined && now - clock.lastTry < READ_AGAIN_MS) return false;
  return clock.stored === undefined || now - clock.stored.at >= READ_AGAIN_MS;
}

/** The commit of the map: its full id and its time as ISO 8601. The build sets it, and a build with no git has none. */
export interface MapCommit {
  readonly sha: string;
  readonly at: string;
}

/** This function gives the words of the age of the map, for example "The map is from commit abc1234 of 2 h ago." */
export function mapAgeWords(commit: MapCommit | null, now: number): string {
  if (commit === null) return "The map is from a local build.";
  const ago = agoOf(Date.parse(commit.at), now);
  return `The map is from commit ${commit.sha.slice(0, 7)}${ago ? ` of ${ago}` : ""}.`;
}

/** This function gives the URL of the commit of the map. */
export function commitUrl(commit: MapCommit, repository: string = ONTOLOGY_REPOSITORY): string {
  return `https://github.com/${repository}/commit/${commit.sha}`;
}
