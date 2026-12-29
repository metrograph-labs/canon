// The sample of the closes of public repositories. No target of canon is 30 days old at the time of the first record, so
// the sample reads the public work that is most like a claimable target: an open issue with a label that asks for help,
// and with no assignee. The plan below fixes the frame, the day and the seed before the read, so nobody chooses the
// repositories by their result.
import { type CloseSample, type CloseSampleRow, type MergerClass, mergerClassOf } from "@mark1russell7/canon-ontology";
import { arrayOf, booleanOf, numberOf, readArray, recordOf, textOf, timeOf } from "@mark1russell7/optional/read";
import type { RestClient } from "@procedures/gh";
import { drawSample } from "./kind-review.ts";

/** The milliseconds of one day. */
const DAY_MS = 86_400_000;

/** The plan of a sample: what it reads, before the read. */
export interface CloseSamplePlan {
  /** The search of GitHub that gives the repositories to draw from. */
  readonly frame: string;
  /** The labels that ask for help. An issue needs one of them. */
  readonly labels: readonly string[];
  /** The UTC date of the count. */
  readonly day: string;
  /** The days after the count in which an issue can close. */
  readonly days: number;
  /** This text seeds the draw of the repositories and the draw of the issues of each repository. */
  readonly seed: string;
  /** The count of the repositories to draw. */
  readonly repositories: number;
  /** The most issues of one repository. So one large repository cannot decide the share. */
  readonly each: number;
}

/** The plan of the sample of today. The language is the language of the homes of the map. */
export const CLOSE_SAMPLE_PLAN: CloseSamplePlan = {
  frame: "stars:>=500 archived:false fork:false is:public language:TypeScript help-wanted-issues:>=10",
  labels: ["help wanted", "good first issue"],
  day: "2026-11-28",
  days: 30,
  seed: "close-sample/2026-11-28",
  repositories: 40,
  each: 20,
};

/** The most items of one page of a search of repositories, and of a search of issues with their events. */
const PAGE = { repositories: 100, issues: 50 } as const;

/** The most results that a search of GitHub gives. */
const SEARCH_MOST = 1_000;

/** The most events of one issue that the read takes. The state of an issue with more events is not known, so the row counts it as skipped. */
const EVENTS_MOST = 100;

/** The part of the REST client that the sample needs. */
type Client = Pick<RestClient, "request">;

/** This function reads each repository of the frame, in the order of their names. */
export async function readFrame(client: Client, frame: string, signal: AbortSignal): Promise<readonly string[]> {
  const names: string[] = [];
  for (let page = 1; page <= SEARCH_MOST / PAGE.repositories; page += 1) {
    const answer = await client.request({ method: "GET", path: "/search/repositories", query: { q: frame, sort: "stars", per_page: String(PAGE.repositories), page: String(page) } }, signal);
    if (answer.status >= 400) throw new Error(`GitHub refused the search of the repositories with the status ${String(answer.status)}.`);
    const total = numberOf(answer.body, "total_count") ?? 0;
    if (total > SEARCH_MOST) throw new Error(`The frame has ${String(total)} repositories, more than the ${String(SEARCH_MOST)} that a search gives.`);
    const got = arrayOf(answer.body, "items", (item) => textOf(item, "full_name")) ?? [];
    names.push(...got);
    if (got.length < PAGE.repositories) break;
  }
  return [...new Set(names)].sort();
}

/**
 * This function gives the text of the search of the issues that can be claimable on the day of the plan. The search reads
 * the labels of today. So it does not find an issue that lost its label after the day.
 */
export function issueSearchOf(repository: string, { labels, day }: Pick<CloseSamplePlan, "labels" | "day">): string {
  return `repo:${repository} is:issue label:${labels.map((label) => `"${label}"`).join(",")} created:<${day} -closed:<${day}`;
}

/** This function gives the page of GitHub that shows the search of a row: the source of its counts. */
export function sourceOf(search: string): string {
  return `https://github.com/search?q=${encodeURIComponent(search)}&type=issues`;
}

const ACTOR = "__typename login";
const PULL = `mergedAt author { ${ACTOR} } mergedBy { ${ACTOR} } repository { owner { login } }`;

/** The query of one page of the issues, each with the events that give its state on a day. */
export const ISSUES_QUERY: string = `query($q: String!, $after: String) {
  search(query: $q, type: ISSUE, first: ${String(PAGE.issues)}, after: $after) {
    issueCount
    pageInfo { hasNextPage endCursor }
    nodes { ... on Issue {
      number
      createdAt
      timelineItems(first: ${String(EVENTS_MOST)}, itemTypes: [LABELED_EVENT, UNLABELED_EVENT, ASSIGNED_EVENT, UNASSIGNED_EVENT, CLOSED_EVENT, REOPENED_EVENT]) {
        totalCount
        nodes {
          __typename
          ... on LabeledEvent { createdAt label { name } }
          ... on UnlabeledEvent { createdAt label { name } }
          ... on AssignedEvent { createdAt assignee { ... on User { login } ... on Bot { login } ... on Mannequin { login } } }
          ... on UnassignedEvent { createdAt assignee { ... on User { login } ... on Bot { login } ... on Mannequin { login } } }
          ... on ReopenedEvent { createdAt }
          ... on ClosedEvent { createdAt closer {
            __typename
            ... on PullRequest { ${PULL} }
            ... on Commit { associatedPullRequests(first: 1) { nodes { ${PULL} } } }
          } }
        }
      }
    } }
  }
}`;

/** The state of one issue of the sample at the end of its days. `open`: no pull request that a person merged closed it. */
export type IssueEnd = "open" | "no-pull" | "unknown" | MergerClass;

/** One issue as the sample reads it. */
export interface SampledIssue {
  readonly number: number;
  /** This field is `true` when the issue was open on the day, with a label of the plan and with no assignee. */
  readonly claimable: boolean;
  readonly end: IssueEnd;
  /** This field is `true` when the issue has more events than the read takes. Its state on the day is not known. */
  readonly skipped: boolean;
}

/** This function gives the login of an actor. The API gives the login of a bot with no suffix, so the function adds `[bot]`. */
function loginOf(actor: unknown): string | undefined {
  const login = textOf(actor, "login");
  return login !== undefined && textOf(actor, "__typename") === "Bot" && !login.endsWith("[bot]") ? `${login}[bot]` : login;
}

/** This function gives the end of an issue from the event that closed it. */
function endOf(event: unknown): IssueEnd {
  const closer = recordOf(event, "closer");
  const pull = textOf(closer, "__typename") === "Commit" ? (arrayOf(recordOf(closer, "associatedPullRequests"), "nodes", (node: unknown) => node) ?? [])[0] : closer;
  if (textOf(pull, "mergedAt") === undefined) return "no-pull";
  const owner = textOf(recordOf(recordOf(pull, "repository"), "owner"), "login") ?? "";
  return mergerClassOf({ author: loginOf(recordOf(pull, "author")), mergedBy: loginOf(recordOf(pull, "mergedBy")), owner }) ?? "unknown";
}

/** This function reads one issue of the query. It gives `undefined` for a node that is not an issue. */
export function sampledIssueOf(node: unknown, { labels, day, days }: Pick<CloseSamplePlan, "labels" | "day" | "days">): SampledIssue | undefined {
  const number = numberOf(node, "number");
  const created = timeOf(node, "createdAt");
  const timeline = recordOf(node, "timelineItems");
  if (number === undefined || created === undefined) return undefined;
  if ((numberOf(timeline, "totalCount") ?? EVENTS_MOST + 1) > EVENTS_MOST) return { number, claimable: false, end: "open", skipped: true };
  const start = Date.parse(`${day}T00:00:00Z`);
  const stop = start + days * DAY_MS;
  const wanted = new Set(labels.map((label) => label.toLowerCase()));
  const has = new Set<string>();
  const assignees = new Set<string>();
  let open = true;
  let claimable = created < start;
  let end: IssueEnd = "open";
  const settle = (): void => {
    claimable &&= open && has.size > 0 && assignees.size === 0;
  };
  let settled = false;
  for (const event of arrayOf(timeline, "nodes", (one: unknown) => one) ?? []) {
    const at = timeOf(event, "createdAt");
    if (at === undefined || at >= stop) continue;
    if (at >= start && !settled) {
      settle();
      settled = true;
    }
    const type = textOf(event, "__typename");
    const label = textOf(recordOf(event, "label"), "name")?.toLowerCase();
    // An account that does not exist now has no login. It still held the issue.
    const assignee = textOf(recordOf(event, "assignee"), "login") ?? "ghost";
    if (type === "LabeledEvent" && label !== undefined && wanted.has(label)) has.add(label);
    if (type === "UnlabeledEvent" && label !== undefined) has.delete(label);
    if (type === "AssignedEvent") assignees.add(assignee);
    if (type === "UnassignedEvent") assignees.delete(assignee);
    if (type === "ReopenedEvent") [open, end] = [true, "open"];
    if (type === "ClosedEvent") [open, end] = [false, endOf(event)];
  }
  if (!settled) settle();
  return { number, claimable, end, skipped: false };
}

/** This function reads the issues of one search, page after page. */
async function readIssues(client: Client, search: string, plan: CloseSamplePlan, signal: AbortSignal): Promise<readonly SampledIssue[]> {
  const issues: SampledIssue[] = [];
  let after: string | null = null;
  for (let page = 0; page < SEARCH_MOST / PAGE.issues; page += 1) {
    const answer = await client.request({ method: "POST", path: "/graphql", body: { query: ISSUES_QUERY, variables: { q: search, after } } }, signal);
    const found = recordOf(recordOf(answer.body, "data"), "search");
    const faults = arrayOf(answer.body, "errors", (error) => textOf(error, "type") ?? "unknown") ?? [];
    if (answer.status >= 400 || found === undefined || faults.length > 0) throw new Error(`GitHub refused the search ${search} with the status ${String(answer.status)}${faults.length === 0 ? "" : ` and the errors ${faults.join(", ")}`}.`);
    if ((numberOf(found, "issueCount") ?? 0) > SEARCH_MOST) throw new Error(`The search ${search} gives more results than GitHub shows.`);
    issues.push(...(readArray(found["nodes"], (node: unknown) => node) ?? []).flatMap((node) => sampledIssueOf(node, plan) ?? []));
    const info = recordOf(found, "pageInfo");
    after = textOf(info, "endCursor") ?? null;
    if (booleanOf(info, "hasNextPage") !== true || after === null) break;
  }
  return issues;
}

/**
 * This function gives the row of a repository from its issues. The draw takes at most `each` of the claimable issues.
 * The row has counts only: no issue number, no login and no title.
 */
export function rowOf(repository: string, issues: readonly SampledIssue[], plan: CloseSamplePlan): CloseSampleRow {
  const claimable = new Map(issues.filter((issue) => issue.claimable).map((issue) => [String(issue.number), issue]));
  const drawn = drawSample({ population: [...claimable.keys()], seed: `${plan.seed}/${repository}`, size: plan.each, grouped: false });
  const count = (end: IssueEnd): number => drawn.filter((number) => claimable.get(number)?.end === end).length;
  return {
    repository,
    claimable: claimable.size,
    sampled: drawn.length,
    skipped: issues.filter((issue) => issue.skipped).length,
    closed: { owner: count("owner"), person: count("person"), bot: count("bot"), agent: count("agent") },
    other: { noPull: count("no-pull"), unknown: count("unknown") },
    source: sourceOf(issueSearchOf(repository, plan)),
  };
}

/** The options of `readCloseSample`. */
export interface CloseSampleOptions {
  readonly signal: AbortSignal;
  /** The UTC date of the read. */
  readonly read: string;
  /** This function gets each row at its read, for a log. */
  readonly onRow?: (row: CloseSampleRow) => void;
}

/** This function reads the sample of a plan. A repository with no claimable issue on the day stays in the sample as a row of zeros. */
export async function readCloseSample(client: Client, plan: CloseSamplePlan, { signal, read, onRow }: CloseSampleOptions): Promise<CloseSample> {
  const frame = await readFrame(client, plan.frame, signal);
  const drawn = [...drawSample({ population: frame, seed: plan.seed, size: plan.repositories, grouped: false })].sort();
  const rows: CloseSampleRow[] = [];
  for (const repository of drawn) {
    const row = rowOf(repository, await readIssues(client, issueSearchOf(repository, plan), plan, signal), plan);
    onRow?.(row);
    rows.push(row);
  }
  const { labels, day, days, seed, each } = plan;
  return { frame: plan.frame, framed: frame.length, labels, day, days, seed, each, read, rows };
}
