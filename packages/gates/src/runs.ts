// The runs of the contributions (roadmap C19). A run is one pull request: the claim of its target, the open, each check
// of its last commit, and the merge or the close. A run is a pure function of these public facts. Thus each read of the
// same facts gives the same run and the same trace ids, and a second export gives the same trace.
// The reads go through a client that the caller gives, so this module has no effect of its own.
import { targetOfIssue } from "@mark1russell7/canon-ontology";
import { arrayOf, booleanOf, numberOf, recordOf, textOf, timeOf } from "@mark1russell7/optional/read";
import type { KeyValue, OtlpSpan, TracesExport } from "@mark1russell7/otel-ts/otlp";
import { sha256Hex } from "@mark1russell7/rigor-generators";
import type { RestClient } from "@procedures/gh";
import { namesOf } from "./pr-target.ts";

/** The repository of the runs. */
export const RUNS_REPOSITORY = "metrograph-labs/canon";

/** The service name of the spans of the runs, in OpenTelemetry. */
export const RUNS_SERVICE = "canon-runs";

/** The version of the ids. A change of the rule of the ids changes this text, so old and new traces do not mix. */
export const RUN_ID_VERSION = "canon-run/1";

/** The count of pull requests in one read of GitHub. */
export const PULL_PAGE = 50;

/** The count of target issues in one read of GitHub. */
export const ISSUE_PAGE = 100;

/** The most checks of one commit in one read. A commit with more checks gives a run with `checksComplete: false`. */
export const CHECK_PAGE = 100;

/** The facts of one check run of the last commit of a pull request. Each time is in milliseconds since 1970. */
export interface CheckFact {
  readonly name: string;
  /** This field is the name of the workflow of the check, when GitHub Actions ran it. */
  readonly workflow?: string | undefined;
  readonly startedAt: number;
  readonly completedAt: number;
  /** This field is the conclusion of GitHub in lower case, for example `success`, `failure` or `skipped`. */
  readonly conclusion: string;
  readonly url?: string | undefined;
}

/** The public facts of one pull request. Each time is in milliseconds since 1970. */
export interface PullFacts {
  readonly number: number;
  readonly title: string;
  readonly url: string;
  readonly body: string;
  readonly author: string;
  /** This field is `true` when the author is a bot account. */
  readonly bot: boolean;
  readonly headRef: string;
  readonly baseRef: string;
  readonly createdAt: number;
  readonly mergedAt?: number | undefined;
  readonly closedAt?: number | undefined;
  /** These checks are the ended check runs of the last commit. */
  readonly checks: readonly CheckFact[];
  /** This field is `false` when the last commit has more checks than one read gives. */
  readonly checksComplete: boolean;
}

/** One claim of a target: the account that got the target issue, and the time of the assignment. */
export interface ClaimFact {
  readonly target: string;
  readonly login: string;
  readonly at: number;
}

/** The result of a run: the pull request merged, closed with no merge, or is open. */
export type RunResult = "merged" | "closed" | "open";

/** The kind of a span: the whole run, the claim, the pull request or one check. */
export type SpanKind = "run" | "claim" | "pull" | "check";

/** The status of a span, as OpenTelemetry gives it. */
export type SpanStatus = "ok" | "error" | "unset";

/** One span of a run. Each time is in milliseconds since 1970. */
export interface RunSpan {
  /** This id has 16 hex digits. */
  readonly id: string;
  /** This field is the id of the parent span. The span of the whole run has no parent. */
  readonly parent?: string | undefined;
  readonly kind: SpanKind;
  readonly name: string;
  readonly start: number;
  /** This field is the end, or `undefined` for a span that did not end. */
  readonly end?: number | undefined;
  readonly status: SpanStatus;
  readonly url?: string | undefined;
  /** This field is the conclusion of a check. */
  readonly conclusion?: string | undefined;
  /** This field is the name of the workflow of a check. */
  readonly workflow?: string | undefined;
}

/** One run: a pull request with its spans. Each time is in milliseconds since 1970. */
export interface Run {
  /** This id has 32 hex digits. */
  readonly traceId: string;
  readonly number: number;
  readonly title: string;
  readonly url: string;
  readonly author: string;
  readonly bot: boolean;
  readonly headRef: string;
  readonly baseRef: string;
  /** These ids are the targets that the body names with `Target: <id>`. */
  readonly targets: readonly string[];
  /** These ids are the roadmap items that the body names with `Roadmap: <id>`. */
  readonly roadmap: readonly string[];
  readonly result: RunResult;
  readonly start: number;
  /** This field is the end, or `undefined` for an open run. */
  readonly end?: number | undefined;
  readonly checksComplete: boolean;
  /** The first span is the span of the whole run. The other spans are in the order of their start. */
  readonly spans: readonly RunSpan[];
}

/** One read of the runs. */
export interface RunsRead {
  readonly repository: string;
  /** This time is the end of the read, in milliseconds since 1970. */
  readonly readAt: number;
  /** The runs are in the order of their pull requests, the newest first. */
  readonly runs: readonly Run[];
  /** This field is `false` when GitHub has more pull requests or claims than the read. */
  readonly complete: boolean;
  /** This text tells why a read has no runs. */
  readonly note?: string | undefined;
}

/** This error tells that GitHub refused a read, or gave an answer with no data. */
export class RunsReadError extends Error {
  override readonly name = "RunsReadError";
}

/** This function gives the trace id of the run of a pull request: 32 hex digits from SHA-256. */
export function traceIdOf(repository: string, number: number): string {
  return sha256Hex(`${RUN_ID_VERSION} ${repository}#${String(number)}`).slice(0, 32);
}

/** This function gives the id of a span of a trace. The id is 16 hex digits from SHA-256 of the trace id and the span key. */
export function spanIdOf(traceId: string, key: string): string {
  return sha256Hex(`${traceId} ${key}`).slice(0, 16);
}

/** The conclusions of a check that give the status `ok`. Each other conclusion gives `error`. */
const OK_CONCLUSIONS: ReadonlySet<string> = new Set(["success", "neutral", "skipped"]);

/** The value of `cicd.pipeline.task.run.result` of the semantic conventions for each conclusion of GitHub. */
const CICD_RESULTS: Readonly<Record<string, string>> = {
  success: "success",
  neutral: "success",
  failure: "failure",
  timed_out: "timeout",
  cancelled: "cancellation",
  skipped: "skip",
};

/** This function compares two texts by their code units, so the order is the same on each computer. */
function byText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** This function gives the latest claim of a target of the pull request by its author, before the open. */
function claimOf(pull: PullFacts, targets: readonly string[], claims: readonly ClaimFact[]): ClaimFact | undefined {
  let latest: ClaimFact | undefined;
  for (const claim of claims) {
    const fits = targets.includes(claim.target) && claim.login === pull.author && claim.at <= pull.createdAt;
    if (fits && (latest === undefined || claim.at > latest.at)) latest = claim;
  }
  return latest;
}

/**
 * This function gives the run of a pull request. The span of the whole run starts at the claim, the open or the first
 * check. It ends at the merge, the close or the last check. The claim, the pull request and each check are its
 * children. An open run has no end.
 */
export function runOf(repository: string, pull: PullFacts, claims: readonly ClaimFact[]): Run {
  const traceId = traceIdOf(repository, pull.number);
  const names = namesOf(pull.body);
  const targets = [...new Set(names.filter((name) => name.kind === "target").map((name) => name.id))];
  const roadmap = [...new Set(names.filter((name) => name.kind === "roadmap").map((name) => name.id))];
  const result: RunResult = pull.mergedAt !== undefined ? "merged" : pull.closedAt !== undefined ? "closed" : "open";
  const ended = pull.mergedAt ?? pull.closedAt;
  const claim = claimOf(pull, targets, claims);
  const checks = [...pull.checks].sort((a, b) => a.startedAt - b.startedAt || a.completedAt - b.completedAt || byText(a.name, b.name) || byText(a.workflow ?? "", b.workflow ?? ""));
  const start = Math.min(claim?.at ?? pull.createdAt, pull.createdAt, ...checks.map((check) => check.startedAt));
  const end = ended === undefined ? undefined : Math.max(ended, ...checks.map((check) => check.completedAt));
  const status: SpanStatus = result === "merged" ? "ok" : result === "closed" ? "error" : "unset";
  const root = spanIdOf(traceId, "run");
  const children: RunSpan[] = [];
  if (claim !== undefined) children.push({ id: spanIdOf(traceId, "claim"), parent: root, kind: "claim", name: "claim", start: claim.at, end: pull.createdAt, status: "ok" });
  children.push({ id: spanIdOf(traceId, "pull"), parent: root, kind: "pull", name: "pull request", start: pull.createdAt, end: ended, status, url: pull.url });
  checks.forEach((check, index) => {
    children.push({
      id: spanIdOf(traceId, `check ${String(index)}`),
      parent: root,
      kind: "check",
      name: check.name,
      start: check.startedAt,
      end: check.completedAt,
      status: OK_CONCLUSIONS.has(check.conclusion) ? "ok" : "error",
      url: check.url,
      conclusion: check.conclusion,
      workflow: check.workflow,
    });
  });
  children.sort((a, b) => a.start - b.start);
  return {
    traceId,
    number: pull.number,
    title: pull.title,
    url: pull.url,
    author: pull.author,
    bot: pull.bot,
    headRef: pull.headRef,
    baseRef: pull.baseRef,
    targets,
    roadmap,
    result,
    start,
    end,
    checksComplete: pull.checksComplete,
    spans: [{ id: root, kind: "run", name: "contribution run", start, end, status, url: pull.url }, ...children],
  };
}

/** The GraphQL query of one page of pull requests, the newest first, with the check runs of the last commit of each. */
export const PULLS_QUERY = `query Runs($owner: String!, $name: String!, $count: Int!, $checks: Int!, $after: String) {
  repository(owner: $owner, name: $name) {
    pullRequests(first: $count, after: $after, orderBy: { field: CREATED_AT, direction: DESC }) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number title url body createdAt mergedAt closedAt headRefName baseRefName
        author { login __typename }
        commits(last: 1) {
          nodes {
            commit {
              statusCheckRollup {
                contexts(first: $checks) {
                  pageInfo { hasNextPage }
                  nodes {
                    __typename
                    ... on CheckRun { name startedAt completedAt conclusion detailsUrl checkSuite { workflowRun { workflow { name } } } }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
}`;

/** The GraphQL query of one page of target issues, with the assignments of each. */
export const CLAIMS_QUERY = `query Claims($owner: String!, $name: String!, $count: Int!, $after: String) {
  repository(owner: $owner, name: $name) {
    issues(first: $count, after: $after, labels: ["target"], orderBy: { field: UPDATED_AT, direction: DESC }) {
      pageInfo { hasNextPage endCursor }
      nodes {
        body
        timelineItems(itemTypes: [ASSIGNED_EVENT], last: 20) {
          nodes { ... on AssignedEvent { createdAt assignee { ... on User { login } ... on Bot { login } } } }
        }
      }
    }
  }
}`;

/** One page of a GraphQL connection: its items, and the cursor of the next page when there is one. */
export interface Page<T> {
  readonly items: readonly T[];
  readonly next?: string | undefined;
}

/** This function gives the repository of a GraphQL answer. It throws a `RunsReadError` for an answer with errors. */
function repositoryOf(body: unknown, what: string): unknown {
  const errors = arrayOf(body, "errors", (error) => textOf(error, "message")) ?? [];
  if (errors.length > 0) throw new RunsReadError(`GitHub refused ${what}: ${errors.join(" ")}`);
  const repository = recordOf(recordOf(body, "data"), "repository");
  if (repository === undefined) throw new RunsReadError(`GitHub gave no repository for ${what}.`);
  return repository;
}

/** This function gives the items and the next cursor of a connection. */
function pageOf<T>(connection: unknown, item: (node: unknown) => T | undefined): Page<T> {
  const info = recordOf(connection, "pageInfo");
  const next = booleanOf(info, "hasNextPage") === true ? textOf(info, "endCursor") : undefined;
  return { items: arrayOf(connection, "nodes", item) ?? [], next };
}

/** This function gives the facts of one check run node, or `undefined` for another node or a check that did not end. */
export function checkOf(node: unknown): CheckFact | undefined {
  if (textOf(node, "__typename") !== "CheckRun") return undefined;
  const name = textOf(node, "name");
  const startedAt = timeOf(node, "startedAt");
  const completedAt = timeOf(node, "completedAt");
  const conclusion = textOf(node, "conclusion");
  if (name === undefined || startedAt === undefined || completedAt === undefined || conclusion === undefined) return undefined;
  const workflow = textOf(recordOf(recordOf(recordOf(node, "checkSuite"), "workflowRun"), "workflow"), "name");
  return { name, workflow, startedAt, completedAt: Math.max(startedAt, completedAt), conclusion: conclusion.toLowerCase(), url: textOf(node, "detailsUrl") };
}

/** This function gives the facts of one pull request node, or `undefined` for a node with no number, title or time. */
export function pullOf(node: unknown): PullFacts | undefined {
  const number = numberOf(node, "number");
  const title = textOf(node, "title");
  const url = textOf(node, "url");
  const createdAt = timeOf(node, "createdAt");
  if (number === undefined || title === undefined || url === undefined || createdAt === undefined) return undefined;
  const author = recordOf(node, "author");
  const commit = (arrayOf(recordOf(node, "commits"), "nodes", (item) => recordOf(item, "commit")) ?? [])[0];
  const contexts = recordOf(recordOf(commit, "statusCheckRollup"), "contexts");
  return {
    number,
    title,
    url,
    body: textOf(node, "body") ?? "",
    // GitHub gives no author for a deleted account.
    author: textOf(author, "login") ?? "ghost",
    bot: textOf(author, "__typename") === "Bot",
    headRef: textOf(node, "headRefName") ?? "",
    baseRef: textOf(node, "baseRefName") ?? "",
    createdAt,
    mergedAt: timeOf(node, "mergedAt"),
    closedAt: timeOf(node, "closedAt"),
    checks: arrayOf(contexts, "nodes", checkOf) ?? [],
    checksComplete: booleanOf(recordOf(contexts, "pageInfo"), "hasNextPage") !== true,
  };
}

/** This function gives the pull requests of one answer of `PULLS_QUERY`. */
export function pullPageOf(body: unknown): Page<PullFacts> {
  return pageOf(recordOf(repositoryOf(body, "the read of the pull requests"), "pullRequests"), pullOf);
}

/** This function gives the claims of one answer of `CLAIMS_QUERY`: one claim for each assignment of a target issue. */
export function claimPageOf(body: unknown): Page<ClaimFact> {
  const issues = pageOf(recordOf(repositoryOf(body, "the read of the claims"), "issues"), (node) => {
    const target = targetOfIssue(textOf(node, "body") ?? "");
    if (target === undefined) return undefined;
    return (
      arrayOf(recordOf(node, "timelineItems"), "nodes", (event) => {
        const login = textOf(recordOf(event, "assignee"), "login");
        const at = timeOf(event, "createdAt");
        return login === undefined || at === undefined ? undefined : { target, login, at };
      }) ?? []
    );
  });
  return { items: issues.items.flat(), next: issues.next };
}

/** The client of the reads: the REST client of `@procedures/gh`, which also sends the GraphQL requests. */
export type RunsClient = Pick<RestClient, "request">;

/** This function sends one GraphQL query and gives the body of the answer. */
async function graphql(client: RunsClient, query: string, variables: Readonly<Record<string, unknown>>, signal: AbortSignal, what: string): Promise<unknown> {
  const answer = await client.request({ method: "POST", path: "/graphql", body: { query, variables } }, signal);
  if (answer.status >= 400) throw new RunsReadError(`GitHub refused ${what} with the status ${String(answer.status)}.`);
  return answer.body;
}

/** This function gives the owner and the name of a repository `owner/name`. */
function partsOf(repository: string): { owner: string; name: string } {
  const [owner = "", name = ""] = repository.split("/");
  return { owner, name };
}

/** The claims of a read, and `false` in `complete` when GitHub has more target issues than the read. */
export interface ClaimsRead {
  readonly claims: readonly ClaimFact[];
  readonly complete: boolean;
}

/** This function reads the claims of the target issues: at most `pages` pages, the issues of the latest change first. */
export async function readClaims(client: RunsClient, repository: string, signal: AbortSignal, pages: number = 5): Promise<ClaimsRead> {
  const claims: ClaimFact[] = [];
  let after: string | undefined;
  for (let page = 0; page < pages; page += 1) {
    const body = await graphql(client, CLAIMS_QUERY, { ...partsOf(repository), count: ISSUE_PAGE, after: after ?? null }, signal, "the read of the claims");
    const read = claimPageOf(body);
    claims.push(...read.items);
    after = read.next;
    if (after === undefined) return { claims, complete: true };
  }
  return { claims, complete: false };
}

/** One page of runs, and `true` in `last` when GitHub has no older pull request. */
export interface RunPage {
  readonly runs: readonly Run[];
  readonly last: boolean;
}

/** This function reads the runs page by page, the newest pull request first. The caller stops the reads when it stops the loop. */
export async function* readRunPages(client: RunsClient, repository: string, claims: readonly ClaimFact[], signal: AbortSignal): AsyncGenerator<RunPage> {
  let after: string | undefined;
  for (;;) {
    const body = await graphql(client, PULLS_QUERY, { ...partsOf(repository), count: PULL_PAGE, checks: CHECK_PAGE, after: after ?? null }, signal, "the read of the pull requests");
    const read = pullPageOf(body);
    after = read.next;
    yield { runs: read.items.map((pull) => runOf(repository, pull, claims)), last: after === undefined };
    if (after === undefined) return;
  }
}

/** The options of `readRuns`. */
export interface ReadRunsOptions {
  readonly signal: AbortSignal;
  /** This number is the most pages of `PULL_PAGE` pull requests. The default is 2. */
  readonly pages?: number | undefined;
  readonly now?: (() => number) | undefined;
}

/** This function reads the runs of the newest pull requests. */
export async function readRuns(client: RunsClient, repository: string, options: ReadRunsOptions): Promise<RunsRead> {
  const claims = await readClaims(client, repository, options.signal);
  const runs: Run[] = [];
  let complete = claims.complete;
  let pages = 0;
  for await (const page of readRunPages(client, repository, claims.claims, options.signal)) {
    runs.push(...page.runs);
    pages += 1;
    if (page.last) break;
    if (pages >= (options.pages ?? 2)) {
      complete = false;
      break;
    }
  }
  return { repository, readAt: (options.now ?? Date.now)(), runs, complete };
}

const text = (key: string, value: string): KeyValue => ({ key, value: { stringValue: value } });
const texts = (key: string, values: readonly string[]): KeyValue => ({ key, value: { arrayValue: { values: values.map((value) => ({ stringValue: value })) } } });

/** This function gives a time in milliseconds as nanoseconds in a text, as OTLP JSON gives it. */
function nanosOf(ms: number): string {
  return (BigInt(Math.round(ms)) * 1_000_000n).toString();
}

/** The status code of OTLP for each status: 0 is unset, 1 is ok and 2 is error. */
const STATUS_CODES: Readonly<Record<SpanStatus, number>> = { unset: 0, ok: 1, error: 2 };

/** This function gives the attributes of a span, with the names of the semantic conventions of OpenTelemetry. */
function attributesOf(run: Run, span: RunSpan): KeyValue[] {
  if (span.kind === "run") {
    return [
      text("vcs.change.id", String(run.number)),
      text("vcs.change.title", run.title),
      text("vcs.change.state", run.result),
      text("vcs.ref.head.name", run.headRef),
      text("vcs.ref.base.name", run.baseRef),
      text("url.full", run.url),
      text("canon.author", run.author),
      { key: "canon.author.bot", value: { boolValue: run.bot } },
      texts("canon.target.ids", run.targets),
      texts("canon.roadmap.ids", run.roadmap),
    ];
  }
  if (span.kind === "claim") return [texts("canon.target.ids", run.targets), text("canon.author", run.author)];
  if (span.kind === "pull") return [text("vcs.change.id", String(run.number)), text("vcs.change.state", run.result)];
  const result = CICD_RESULTS[span.conclusion ?? ""] ?? "error";
  return [
    text("cicd.pipeline.task.name", span.name),
    ...(span.workflow === undefined ? [] : [text("cicd.pipeline.name", span.workflow)]),
    ...(span.url === undefined ? [] : [text("cicd.pipeline.task.run.url.full", span.url)]),
    text("cicd.pipeline.task.run.result", result),
  ];
}

/** This function gives the OTLP spans of an ended run. An open run gives no span, because its trace can still change. */
export function spansOf(run: Run): OtlpSpan[] {
  if (run.end === undefined) return [];
  return run.spans.map((span) => ({
    traceId: run.traceId,
    spanId: span.id,
    ...(span.parent === undefined ? {} : { parentSpanId: span.parent }),
    name: span.name,
    kind: 1,
    startTimeUnixNano: nanosOf(span.start),
    endTimeUnixNano: nanosOf(span.end ?? run.end ?? span.start),
    attributes: attributesOf(run, span),
    status: { code: STATUS_CODES[span.status], ...(span.status === "error" && span.kind === "run" ? { message: "The pull request closed with no merge." } : {}) },
  }));
}

/** This function gives the OTLP/HTTP JSON body of the traces of the ended runs. */
export function tracesOf(runs: readonly Run[], repository: string): TracesExport {
  return {
    resourceSpans: [
      {
        resource: { attributes: [text("service.name", RUNS_SERVICE), text("vcs.repository.url.full", `https://github.com/${repository}`)] },
        scopeSpans: [{ scope: { name: "@canon/gates/runs" }, spans: runs.flatMap(spansOf) }],
      },
    ],
  };
}

/** The count of runs in one body of an export. A run of 40 spans has approximately 25 KB. The limit of otel-sink is 8 MiB. */
export const EXPORT_BATCH = 50;

/** The most pages of one export: 2,000 pull requests. A longer history gives `complete: false`. */
export const EXPORT_PAGES = 40;

/** The effects of an export: the pages of runs, the check of a trace in the store, and the send of one body. */
export interface ExportEffects {
  readonly pages: AsyncIterable<RunPage>;
  /** This function tells if the store has spans of the trace. */
  readonly has: (traceId: string) => Promise<boolean>;
  readonly send: (body: TracesExport) => Promise<void>;
}

/** The counts of one export. */
export interface ExportCount {
  /** This count is the ended runs that the export sent. */
  readonly sent: number;
  /** This count is the ended runs that the store had before the export. */
  readonly present: number;
  /** This count is the open runs. The export sends no open run, because its trace can still change. */
  readonly open: number;
  readonly pages: number;
  /** This field is `false` when the export stopped at `maxPages` before the oldest pull request. */
  readonly complete: boolean;
}

/**
 * This function sends each ended run that the store does not have, in bodies of `EXPORT_BATCH` runs. It reads all
 * pages, because a run that was open at the last export can end at any time. A trace is complete when the export sends
 * it, so the check of the trace id prevents a second copy of its spans.
 */
export async function exportRuns(repository: string, effects: ExportEffects, maxPages: number = EXPORT_PAGES): Promise<ExportCount> {
  const missing: Run[] = [];
  let present = 0;
  let open = 0;
  let pages = 0;
  let complete = false;
  for await (const page of effects.pages) {
    pages += 1;
    const ended = page.runs.filter((run) => run.end !== undefined);
    open += page.runs.length - ended.length;
    const known = await Promise.all(ended.map((run) => effects.has(run.traceId)));
    ended.forEach((run, index) => {
      if (known[index] === true) present += 1;
      else missing.push(run);
    });
    if (page.last) {
      complete = true;
      break;
    }
    if (pages >= maxPages) break;
  }
  for (let at = 0; at < missing.length; at += EXPORT_BATCH) await effects.send(tracesOf(missing.slice(at, at + EXPORT_BATCH), repository));
  return { sent: missing.length, present, open, pages, complete };
}
