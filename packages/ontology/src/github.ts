// The API of the issues of a GitHub repository, for the target board. It sends each request through a REST client of
// @procedures/gh, which holds the limits of GitHub.
import { arrayOf, numberOf, readArray, recordOf, textOf, timeOf } from "@mark1russell7/optional/read";
import type { RestAnswer, RestClient, RestRequest } from "@procedures/gh";
import { type BoardIssue, type IssueApi, type IssueChange, type IssueText, TARGET_LABEL } from "./board.ts";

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
