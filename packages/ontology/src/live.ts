// The live numbers of canon (roadmap C23): the targets of the board that are open, claimed and done, the pull requests
// from outside, and the agents. The reads of GitHub are data, and the counts are pure functions of the answers. The site
// sends each read with `fetch` in the browser, and a test gives fixtures. This module uses no API of Node.js.
import { arrayOf, readArray, recordOf, textOf } from "@mark1russell7/optional/read";
import { TARGET_LABEL } from "./board.ts";
import { ONTOLOGY_REPOSITORY } from "./targets.ts";
import { TEAM, teamLogins } from "./team.ts";

export { KIND_NOTICE_TITLE, type KindNotice, kindNoticeCommand, kindNoticeText, readKindNotice, readKindNotices, TARGET_CHECK } from "./kind-notice.ts";
export { TEAM, type TeamAccount, type TeamKind, teamLogins } from "./team.ts";

/** The logins of the people of `TEAM`, in order. A test account and an app of the team are not in this list. */
export const MAINTAINERS: readonly string[] = teamLogins(TEAM.filter((account) => account.kind === "person"));

/** The base of the REST API of GitHub. */
export const GITHUB_API = "https://api.github.com";

/** The most items of one page of a list of GitHub. */
export const LIVE_PAGE = 100;

/** The most pages of one list: 1,000 items. A longer list gives a count with `complete: false`. */
export const LIVE_PAGES = 10;

/** The associations of an author with the repository that are not from outside. */
export const INSIDE_ASSOCIATIONS: readonly string[] = ["OWNER", "MEMBER", "COLLABORATOR"];

/** The two lists that the live numbers read: the issues of the board, and the pull requests. */
export type LiveList = "issues" | "pulls";

/**
 * This function gives the URL of one page of a list. The issues are the issues with the label `target`, open and closed.
 * The pull requests are open and closed, the newest first.
 *
 * @param list - The list.
 * @param page - The page, from 1.
 * @param repository - The repository as owner/name. The default is the repository of the ontology.
 */
export function liveUrl(list: LiveList, page: number, repository: string = ONTOLOGY_REPOSITORY): string {
  const query = new URLSearchParams({ ...(list === "issues" ? { labels: TARGET_LABEL } : {}), state: "all", per_page: String(LIVE_PAGE), page: String(page) });
  return `${GITHUB_API}/repos/${repository}/${list}?${query.toString()}`;
}

/** The items of a list, and if the list ended before the most pages. */
export interface LiveItems {
  readonly items: readonly unknown[];
  readonly complete: boolean;
}

/**
 * This function reads each page of a list until a page is not full, or until `LIVE_PAGES` pages. The function `get`
 * gives the parsed body of the answer to a URL, and it throws when GitHub refuses the read.
 *
 * @param list - The list.
 * @param get - The read of one URL, for example `fetch` and `json()` in the browser.
 * @param repository - The repository as owner/name.
 */
export async function readLive(list: LiveList, get: (url: string) => Promise<unknown>, repository: string = ONTOLOGY_REPOSITORY): Promise<LiveItems> {
  const items: unknown[] = [];
  for (let page = 1; page <= LIVE_PAGES; page += 1) {
    const got = readArray(await get(liveUrl(list, page, repository)), (item) => item) ?? [];
    items.push(...got);
    if (got.length < LIVE_PAGE) return { items, complete: true };
  }
  return { items, complete: false };
}

/** The counts of the target board. */
export interface BoardNumbers {
  /** This count is the open issues with no assignee. */
  readonly open: number;
  /** This count is the open issues with an assignee: a claim. */
  readonly claimed: number;
  /** This count is the issues that the board closed because the target query does not give their targets: the gap is closed. */
  readonly done: number;
  /** The logins of the assignees of the open issues that are not bots, in order. */
  readonly claimers: readonly string[];
}

/** This function gives the login of a user of GitHub that is not a bot, or undefined. */
function personOf(user: unknown): string | undefined {
  const login = textOf(user, "login");
  return login !== undefined && textOf(user, "type") !== "Bot" ? login : undefined;
}

/** This function gives the sorted list of the different texts. */
function sortedSet(texts: Iterable<string>): string[] {
  return [...new Set(texts)].sort();
}

/**
 * This function gives the counts of the target board from the items of the list of issues. It skips each pull request,
 * and each item without the label `target`. A closed issue with the reason `not_planned` waits for other targets, so it
 * is not done.
 */
export function boardNumbersOf(items: readonly unknown[]): BoardNumbers {
  let open = 0;
  let claimed = 0;
  let done = 0;
  const claimers: string[] = [];
  for (const item of items) {
    if (recordOf(item, "pull_request") !== undefined) continue;
    if (!(arrayOf(item, "labels", (label) => textOf(label, "name")) ?? []).includes(TARGET_LABEL)) continue;
    const state = textOf(item, "state");
    if (state === "closed") {
      if (textOf(item, "state_reason") === "completed") done += 1;
      continue;
    }
    if (state !== "open") continue;
    const assignees = arrayOf(item, "assignees", (user) => user) ?? [];
    if (assignees.length === 0) open += 1;
    else claimed += 1;
    claimers.push(...assignees.flatMap((user) => personOf(user) ?? []));
  }
  return { open, claimed, done, claimers: sortedSet(claimers) };
}

/** The counts of the pull requests from outside. */
export interface OutsideNumbers {
  readonly open: number;
  readonly merged: number;
  /** This count is the closed pull requests that did not merge. */
  readonly closed: number;
  /** The logins of the authors, in order. */
  readonly authors: readonly string[];
  /** The logins of the authors from inside, in order. A claim by one of them is not from an agent of outside. */
  readonly inside: readonly string[];
  /** The logins of the bots that wrote pull requests, in order, for example `renovate[bot]`. */
  readonly bots: readonly string[];
}

/**
 * This function gives the counts of the pull requests from outside. An author from outside is not a bot and not an
 * account of `TEAM`. Also, the association of the author with the repository is not `OWNER`, `MEMBER` or `COLLABORATOR`.
 */
export function outsideNumbersOf(items: readonly unknown[], team: readonly string[] = teamLogins()): OutsideNumbers {
  let open = 0;
  let merged = 0;
  let closed = 0;
  const authors: string[] = [];
  const inside: string[] = [];
  const bots: string[] = [];
  for (const item of items) {
    const user = recordOf(item, "user");
    const author = personOf(user);
    if (author === undefined) {
      const login = textOf(user, "login");
      if (login !== undefined) bots.push(login);
      continue;
    }
    if (team.includes(author) || INSIDE_ASSOCIATIONS.includes(textOf(item, "author_association") ?? "")) {
      inside.push(author);
      continue;
    }
    const state = textOf(item, "state");
    if (state === "open") open += 1;
    else if (state === "closed" && textOf(item, "merged_at") !== undefined) merged += 1;
    else if (state === "closed") closed += 1;
    else continue;
    authors.push(author);
  }
  return { open, merged, closed, authors: sortedSet(authors), inside: sortedSet(inside), bots: sortedSet(bots) };
}

/** The live numbers of canon. */
export interface LiveNumbers {
  readonly board: BoardNumbers;
  readonly outside: OutsideNumbers;
  /** The logins of the agents: each account from outside with a claim or a pull request, in order. */
  readonly agents: readonly string[];
  /** This value is false when a list had more than `LIVE_PAGES` pages, so a count can be low. */
  readonly complete: boolean;
}

/**
 * This function gives the live numbers from the two lists. An agent is an account with a claim or a pull request from
 * outside. An account of `TEAM`, and a claimer that wrote a pull request from inside, is not an agent.
 */
export function liveNumbersOf(issues: LiveItems, pulls: LiveItems, team: readonly string[] = teamLogins()): LiveNumbers {
  const board = boardNumbersOf(issues.items);
  const outside = outsideNumbersOf(pulls.items, team);
  const inside = new Set([...outside.inside, ...team]);
  const agents = sortedSet([...board.claimers.filter((login) => !inside.has(login)), ...outside.authors]);
  return { board, outside, agents, complete: issues.complete && pulls.complete };
}
