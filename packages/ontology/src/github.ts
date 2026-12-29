// The API of the issues of a GitHub repository, for the target board, and the search of the merged pull requests that
// close the samples of a trial. It sends each request through a REST client of @procedures/gh, which holds the limits of GitHub.
import { arrayOf, booleanOf, numberOf, readArray, recordOf, textOf, timeOf } from "@mark1russell7/optional/read";
import type { RestAnswer, RestClient, RestRequest } from "@procedures/gh";
import { type BoardIssue, type IssueApi, type IssueChange, type IssueText, TARGET_LABEL } from "./board.ts";
import type { MergedPull } from "./closed.ts";
import { namesOf } from "./names.ts";
import type { TargetClose } from "./trials.ts";

/** The most items of one page of a list. */
const PAGE = 100;

/** The most pages of the list of issues: 1,000 issues. */
const MAX_PAGES = 10;

/** The colors of the labels of the board, by the start of their names. */
const LABEL_COLOR = { target: "0e8a16", gap: "c5def5" } as const;

/** This error tells that GitHub refused a request of the board. Its text has no token and no body of an answer. */
export class IssueApiError extends Error {
  override readonly name = "IssueApiError";
  /** This number is the status of the answer of GitHub. */
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** This function gives the issue of an item of the REST API, or undefined for a pull request or an item that is not an issue. */
export function issueOfItem(item: unknown): BoardIssue | undefined {
  const number = numberOf(item, "number");
  const title = textOf(item, "title");
  const state = textOf(item, "state");
  if (number === undefined || title === undefined || (state !== "open" && state !== "closed")) return undefined;
  if (recordOf(item, "pull_request") !== undefined) return undefined;
  return {
    number,
    title,
    body: textOf(item, "body") ?? "",
    state,
    labels: arrayOf(item, "labels", (label) => textOf(label, "name")) ?? [],
    assignees: arrayOf(item, "assignees", (user) => textOf(user, "login")) ?? [],
  };
}

/** This function gives the time of the last event that assigned one of the assignees, or undefined when there is none. */
export function claimTimeOf(events: unknown, assignees: readonly string[]): number | undefined {
  let last: number | undefined;
  for (const event of readArray(events, (value) => value) ?? []) {
    const at = timeOf(event, "created_at");
    const login = textOf(recordOf(event, "assignee"), "login");
    if (textOf(event, "event") === "assigned" && at !== undefined && login !== undefined && assignees.includes(login)) last = Math.max(last ?? at, at);
  }
  return last;
}

/** The body of a PATCH of an issue for a change. */
function patchOf(change: IssueChange): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (change.title !== undefined) body["title"] = change.title;
  if (change.body !== undefined) body["body"] = change.body;
  if (change.labels !== undefined) body["labels"] = change.labels;
  if (change.state !== undefined) body["state"] = change.state;
  if (change.stateReason !== undefined) body["state_reason"] = change.stateReason;
  if (change.assignees !== undefined) body["assignees"] = change.assignees;
  return body;
}

/**
 * This function gives the API of the issues of the repository `owner/name` through a REST client of GitHub. Each
 * request stops at `signal`. A status of 400 or more throws an `IssueApiError`.
 */
export function githubIssueApi(client: Pick<RestClient, "request">, repository: string, signal: AbortSignal): IssueApi {
  const base = `/repos/${repository}`;
  const send = async (request: RestRequest, what: string): Promise<RestAnswer> => {
    const answer = await client.request(request, signal);
    if (answer.status >= 400) throw new IssueApiError(`GitHub refused ${what} of ${repository} with the status ${String(answer.status)}.`, answer.status);
    return answer;
  };
  const issueAnswer = (answer: RestAnswer, what: string): BoardIssue => {
    const issue = issueOfItem(answer.body);
    if (issue === undefined) throw new IssueApiError(`GitHub gave no issue for ${what} of ${repository}.`, answer.status);
    return issue;
  };
  return {
    async issues() {
      const issues: BoardIssue[] = [];
      for (let page = 1; page <= MAX_PAGES; page += 1) {
        const query = { labels: TARGET_LABEL, state: "all", per_page: String(PAGE), page: String(page) };
        const items = readArray((await send({ method: "GET", path: `${base}/issues`, query }, "the list of issues")).body, (item) => item) ?? [];
        issues.push(...items.flatMap((item) => issueOfItem(item) ?? []));
        if (items.length < PAGE) break;
      }
      const claimed: BoardIssue[] = [];
      for (const issue of issues) {
        if (issue.state !== "open" || issue.assignees.length === 0) {
          claimed.push(issue);
          continue;
        }
        const events = await send({ method: "GET", path: `${base}/issues/${String(issue.number)}/events`, query: { per_page: String(PAGE) } }, "the events of an issue");
        claimed.push({ ...issue, claimedAt: claimTimeOf(events.body, issue.assignees) });
      }
      return claimed;
    },
    async hasOpenPull(targetId) {
      const answer = await send({ method: "GET", path: "/search/issues", query: { q: `"${targetId}" type:pr state:open`, per_page: String(PAGE) } }, "a search of pull requests");
      const items = arrayOf(answer.body, "items", (item) => textOf(item, "body")) ?? [];
      return items.some((body) => body.includes(targetId));
    },
    async ensureLabels(names) {
      const answer = await send({ method: "GET", path: `${base}/labels`, query: { per_page: String(PAGE) } }, "the list of labels");
      const have = new Set(readArray(answer.body, (label) => textOf(label, "name")) ?? []);
      for (const name of names.filter((label) => !have.has(label))) {
        const color = name === TARGET_LABEL ? LABEL_COLOR.target : LABEL_COLOR.gap;
        await send({ method: "POST", path: `${base}/labels`, body: { name, color } }, "a new label");
      }
    },
    async create(text: IssueText) {
      const answer = await send({ method: "POST", path: `${base}/issues`, body: { title: text.title, body: text.body, labels: text.labels } }, "a new issue");
      return issueAnswer(answer, "a new issue").number;
    },
    async update(number, change) {
      return issueAnswer(await send({ method: "PATCH", path: `${base}/issues/${String(number)}`, body: patchOf(change) }, "a change of an issue"), "a change of an issue");
    },
    async comment(number, text) {
      await send({ method: "POST", path: `${base}/issues/${String(number)}/comments`, body: { body: text } }, "a comment");
    },
  };
}

/** The most results that the search API of GitHub gives for one query. */
const SEARCH_MOST = 1_000;

/**
 * This function gives a close for each line `Target: <id>` of a merged pull request of the search API whose id starts
 * with `prefix`. A pull request that is not merged, or an item with a missing field, gives no close.
 */
export function closesOfItem(item: unknown, prefix: string): readonly TargetClose[] {
  const repositoryUrl = textOf(item, "repository_url") ?? "";
  const at = repositoryUrl.indexOf("/repos/");
  const repository = at < 0 ? "" : repositoryUrl.slice(at + "/repos/".length);
  const author = textOf(recordOf(item, "user"), "login");
  const mergedAt = textOf(recordOf(item, "pull_request"), "merged_at");
  const url = textOf(item, "html_url");
  if (!/^[^/\s]+\/[^/\s]+$/u.test(repository) || author === undefined || mergedAt === undefined || url === undefined) return [];
  return namesOf(textOf(item, "body") ?? "")
    .filter((name) => name.kind === "target" && name.id.startsWith(prefix))
    .map((name) => ({ target: name.id, repository, author, mergedAt, url }));
}

/** The search of the closes of the targets with an id prefix. With `targets`, it gives only their closes, each with its merger. */
export type CloseSearch = (prefix: string, targets?: ReadonlySet<string>) => Promise<readonly TargetClose[]>;

/**
 * This function reads each page of one search of pull requests. The text `name` names the search in an error. A search
 * with more results than the search API gives has its count and no items.
 */
async function searchPulls(client: Pick<RestClient, "request">, signal: AbortSignal, q: string, name: string): Promise<{ readonly total: number; readonly items: readonly unknown[] }> {
  const items: unknown[] = [];
  let total = 0;
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const answer = await client.request({ method: "GET", path: "/search/issues", query: { q, per_page: String(PAGE), page: String(page) } }, signal);
    if (answer.status >= 400) throw new IssueApiError(`GitHub refused a search of the pull requests of ${name} with the status ${String(answer.status)}.`, answer.status);
    if (booleanOf(answer.body, "incomplete_results") === true) throw new IssueApiError(`The search of the pull requests of ${name} timed out at GitHub, so its results are not complete.`, answer.status);
    total = numberOf(answer.body, "total_count") ?? 0;
    if (total > SEARCH_MOST) return { total, items: [] };
    const got = arrayOf(answer.body, "items", (item: unknown) => item) ?? [];
    items.push(...got);
    if (got.length < PAGE) break;
  }
  return { total, items };
}

/** The number of a pull request in its URL. */
const PULL_NUMBER = /\/pull\/(\d+)$/u;

/**
 * This function reads the account that merged each close. The search API does not give it, so each pull request is one
 * more read. A close of a deleted account has no merger. A pull request that does not exist throws. With the
 * argument `no merger`, its close has no merger.
 */
export async function withMergers(client: Pick<RestClient, "request">, signal: AbortSignal, closes: readonly TargetClose[], missing: "throw" | "no merger" = "throw"): Promise<readonly TargetClose[]> {
  const mergers = new Map<string, string | undefined>();
  for (const { url, repository } of closes) {
    const number = PULL_NUMBER.exec(url)?.[1];
    if (number === undefined || mergers.has(url)) continue;
    const answer = await client.request({ method: "GET", path: `/repos/${repository}/pulls/${number}` }, signal);
    if (missing === "no merger" && (answer.status === 404 || answer.status === 410)) {
      mergers.set(url, undefined);
      continue;
    }
    if (answer.status >= 400) throw new IssueApiError(`GitHub refused the read of ${url} with the status ${String(answer.status)}.`, answer.status);
    mergers.set(url, textOf(recordOf(answer.body, "merged_by"), "login"));
  }
  return closes.map((close) => {
    const mergedBy = mergers.get(close.url);
    return mergedBy === undefined ? close : { ...close, mergedBy };
  });
}

/**
 * This function gives the search of the merged pull requests that name a target with the id prefix `prefix`, in each
 * public repository. The search reads at most 10 pages. More results than the search API gives throw an
 * `IssueApiError`, because a part of the closes is not a valid read. With a set of targets, the search gives only
 * their closes, and it also reads the merger of each close.
 */
export function githubCloseSearch(client: Pick<RestClient, "request">, signal: AbortSignal): CloseSearch {
  return async (prefix, targets) => {
    const phrase = prefix.replace(/\.$/u, "");
    const { total, items } = await searchPulls(client, signal, `"${phrase}" in:body is:pr is:merged`, phrase);
    if (total > SEARCH_MOST) throw new IssueApiError(`The search of the pull requests of ${phrase} gives ${String(total)} results, more than the ${String(SEARCH_MOST)} that GitHub gives.`, 200);
    const closes = items.flatMap((item) => closesOfItem(item, prefix));
    return targets === undefined ? closes : withMergers(client, signal, closes.filter((close) => targets.has(close.target)));
  };
}

/** This function gives the merged pull request of an item of the search API. An open item, or one with no author, gives `undefined`. */
export function mergedPullOf(item: unknown): MergedPull | undefined {
  const repository = /\/repos\/([^/\s]+\/[^/\s]+)$/u.exec(textOf(item, "repository_url") ?? "")?.[1];
  const user = recordOf(item, "user");
  const author = textOf(user, "login");
  const mergedAt = textOf(recordOf(item, "pull_request"), "merged_at");
  const url = textOf(item, "html_url");
  if (repository === undefined || author === undefined || mergedAt === undefined || url === undefined) return undefined;
  return { repository, author, bot: textOf(user, "type") === "Bot" || author.endsWith("[bot]"), association: textOf(item, "author_association") ?? "NONE", mergedAt, url, body: textOf(item, "body") ?? "" };
}

/** The search of the merged pull requests with a line `Target:`, from the UTC date `from` to the UTC date `to`. */
export type PullSearch = (from: string, to: string) => Promise<readonly MergedPull[]>;

/** The milliseconds of one day. */
const DAY_MS = 86_400_000;

/**
 * This function gives the search of the public merged pull requests that name a target, in the repositories of the
 * accounts `owners`. The search API gives at most 1,000 results. So a time with more results becomes two shorter times,
 * and the search has no limit of its own. One day with more results throws an `IssueApiError`.
 */
export function githubPullSearch(client: Pick<RestClient, "request">, signal: AbortSignal, owners: readonly string[]): PullSearch {
  const users = owners.map((owner) => ` user:${owner}`).join("");
  const read = async (from: number, to: number): Promise<readonly MergedPull[]> => {
    const [first, last] = [from, to].map((day) => new Date(day * DAY_MS).toISOString().slice(0, 10)) as [string, string];
    const q = `"Target: target." in:body is:pr is:merged is:public merged:${first}..${last}${users}`;
    const { total, items } = await searchPulls(client, signal, q, `the time from ${first} to ${last}`);
    if (total <= SEARCH_MOST) return items.flatMap((item) => mergedPullOf(item) ?? []);
    if (from >= to) throw new IssueApiError(`The search of the pull requests of ${first} gives ${String(total)} results, more than the ${String(SEARCH_MOST)} that GitHub gives.`, 200);
    const middle = Math.floor((from + to) / 2);
    return [...(await read(from, middle)), ...(await read(middle + 1, to))];
  };
  return (from, to) => read(Math.floor(Date.parse(from) / DAY_MS), Math.floor(Date.parse(to) / DAY_MS));
}
