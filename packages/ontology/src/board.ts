// The target board: one GitHub issue for each claimable target, and the claims on the issues. The plan and the claim
// decision are pure functions. The sync and the claim send the requests through an IssueApi.
import { pathOfId } from "./ids.ts";
import { ONTOLOGY_REPOSITORY, type TargetRecord } from "./targets.ts";

/** The label of each issue of the board. */
export const TARGET_LABEL = "target";

/** The time of a claim with no pull request, in hours. */
export const CLAIM_HOURS = 48;

/** The most open issues of the board. */
export const BOARD_LIMIT = 20;

/** The start of the hidden line of an issue body that has the id of its target. */
const MARK = "<!-- canon-target: ";

/** The end of the hidden line. */
const MARK_END = " -->";

/** An issue of the board, as the API of the issues gives it. */
export interface BoardIssue {
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly state: "open" | "closed";
  readonly labels: readonly string[];
  readonly assignees: readonly string[];
  /** This time is the start of the claim of an open issue with an assignee, in milliseconds since 1970. */
  readonly claimedAt?: number | undefined;
}

/** The title, the body and the labels of the issue of a target. */
export interface IssueText {
  readonly title: string;
  readonly body: string;
  readonly labels: readonly string[];
}

/** A change of an issue. Each field that is not here does not change. */
export interface IssueChange {
  readonly title?: string;
  readonly body?: string;
  readonly labels?: readonly string[];
  readonly state?: "open" | "closed";
  readonly stateReason?: "completed" | "not_planned" | "reopened";
  /** This list replaces the assignees of the issue. */
  readonly assignees?: readonly string[];
}

/** The API of the issues of one repository. A test gives a fake, and `githubIssueApi` gives the API of GitHub. */
export interface IssueApi {
  /** This method gives each issue with the label `target`, open and closed, with the start of each claim. */
  issues(): Promise<readonly BoardIssue[]>;
  /** This method tells if an open pull request names the target id. */
  hasOpenPull(targetId: string): Promise<boolean>;
  /** This method makes each label that does not exist. */
  ensureLabels(names: readonly string[]): Promise<void>;
  /** This method opens an issue, and gives its number. */
  create(text: IssueText): Promise<number>;
  /** This method changes an issue, and gives the issue after the change. */
  update(number: number, change: IssueChange): Promise<BoardIssue>;
  /** This method writes a comment on an issue. */
  comment(number: number, text: string): Promise<void>;
}

/** One step of the sync of the board. */
export type BoardAction =
  | { readonly kind: "create"; readonly target: string; readonly text: IssueText }
  | { readonly kind: "update"; readonly number: number; readonly target: string; readonly text: IssueText; readonly reopen: boolean }
  | { readonly kind: "close"; readonly number: number; readonly target: string; readonly reason: "completed" | "not_planned" }
  | { readonly kind: "release"; readonly number: number; readonly target: string; readonly users: readonly string[] };

/** The inputs of the plan of the board. */
export interface BoardInput {
  /** Each target of the target query, in the order of `compareTargets`. */
  readonly targets: readonly TargetRecord[];
  readonly issues: readonly BoardIssue[];
  /** This time is the time of the decision, in milliseconds since 1970. */
  readonly now: number;
  /** The ids of the targets that an open pull request names. */
  readonly pulls: ReadonlySet<string>;
  /** The most open issues. The default is `BOARD_LIMIT`. */
  readonly limit?: number | undefined;
}

/** This function gives the id of the target of an issue body, or undefined when the body has no hidden line. */
export function targetOfIssue(body: string): string | undefined {
  const start = body.indexOf(MARK);
  if (start < 0) return undefined;
  const end = body.indexOf(MARK_END, start + MARK.length);
  const id = end < 0 ? "" : body.slice(start + MARK.length, end).trim();
  return id === "" || /\s/.test(id) ? undefined : id;
}

/** This function gives the time of the end of a claim, as an ISO 8601 text to the minute. */
export function claimEnd(claimedAt: number): string {
  return `${new Date(claimedAt + CLAIM_HOURS * 3_600_000).toISOString().slice(0, 16)}Z`;
}

/** This function tells if a claim is older than `CLAIM_HOURS`. A claim with no known start is live. */
export function isExpired(issue: BoardIssue, now: number): boolean {
  return issue.assignees.length > 0 && issue.claimedAt !== undefined && now - issue.claimedAt >= CLAIM_HOURS * 3_600_000;
}

/** This function gives the title, the body and the labels of the issue of a target. */
export function issueText(target: TargetRecord, repository: string = ONTOLOGY_REPOSITORY): IssueText {
  const { attrs } = target;
  const path = pathOfId(target.id);
  const body = [
    `${MARK}${target.id}${MARK_END}`,
    `**Target:** \`${target.id}\``,
    "",
    "| Gap | Home | Size | Area |",
    "| --- | --- | --- | --- |",
    `| \`${attrs.gap}\` | [${attrs.home}](https://github.com/${attrs.home}) | ${attrs.size} | ${attrs.area === undefined ? "" : `\`${attrs.area}\``} |`,
    "",
    "## Acceptance",
    "",
    attrs.acceptance.text,
    "",
    ...attrs.acceptance.checks.map((check) => `- [ ] ${check}`),
    "",
    "## Why",
    "",
    attrs.why,
    "",
    "## Claim and close",
    "",
    `1. Write the comment \`/claim\` on this issue. A claim stops after ${String(CLAIM_HOURS)} hours with no open pull request.`,
    `2. Do the work. [\`AGENTS.md\`](https://github.com/${repository}/blob/main/AGENTS.md) tells how.`,
    `3. In the pull request, write the line \`Target: ${target.id}\`.`,
    "",
    `The record of the target is [\`${path}\`](https://github.com/${repository}/blob/main/${path}). Write \`/unclaim\` to stop your claim.`,
    "",
  ].join("\n");
  return { title: attrs.title, body, labels: [TARGET_LABEL, `gap:${attrs.gap}`] };
}

/** This function tells if an issue has the text of a target: the same title, body and labels. */
function sameText(issue: BoardIssue, text: IssueText): boolean {
  const labels = [...issue.labels].sort();
  const wanted = [...text.labels].sort();
  return issue.title === text.title && issue.body === text.body && labels.length === wanted.length && labels.every((label, index) => label === wanted[index]);
}

/**
 * This function gives the name of the share of the board that a target takes: the id of its target kind, or its gap.
 * The targets of all the kinds have the same gap, so the gap does not tell one kind from another.
 */
function shareOf(target: TargetRecord): string {
  return target.attrs.target_kind ?? target.attrs.gap;
}

/**
 * This function gives the steps that make the board agree with the target query.
 *
 * - The board keeps the open issue of each claimable target. It adds other claimable targets, up to the limit. An issue
 *   does not close because new targets come before it.
 * - Each gap has a share, and each target kind has its own share. Each added target is the first claimable target of
 *   the share with the fewest targets on the board. So one gap or one kind with many targets does not fill the board.
 * - An issue whose target is not claimable closes: `completed` when the target is gone, else `not_planned`.
 * - A claim older than `CLAIM_HOURS` stops when no open pull request names its target.
 * - An issue with no hidden line is not an issue of the board. Of two issues of one target, the board uses the first.
 */
export function planBoard(input: BoardInput): readonly BoardAction[] {
  const limit = input.limit ?? BOARD_LIMIT;
  const known = new Set(input.targets.map((target) => target.id));
  const claimable = input.targets.filter((target) => target.attrs.claimable);
  const byTarget = new Map<string, BoardIssue>();
  for (const issue of [...input.issues].sort((a, b) => a.number - b.number)) {
    const id = targetOfIssue(issue.body);
    if (id !== undefined && !byTarget.has(id)) byTarget.set(id, issue);
  }
  const board = new Set(claimable.filter((target) => byTarget.get(target.id)?.state === "open").map((target) => target.id));
  const shares = new Map<string, number>();
  const take = (target: TargetRecord): void => {
    shares.set(shareOf(target), (shares.get(shareOf(target)) ?? 0) + 1);
  };
  for (const target of claimable) if (board.has(target.id)) take(target);
  const waiting = claimable.filter((target) => !board.has(target.id)).map((target) => ({ target, share: shareOf(target) }));
  while (board.size < limit && waiting.length > 0) {
    let best = 0;
    for (let index = 1; index < waiting.length; index += 1) {
      if ((shares.get(waiting[index]?.share ?? "") ?? 0) < (shares.get(waiting[best]?.share ?? "") ?? 0)) best = index;
    }
    const [next] = waiting.splice(best, 1);
    if (next === undefined) break;
    board.add(next.target.id);
    take(next.target);
  }
  const actions: BoardAction[] = [];
  for (const target of claimable.filter((candidate) => board.has(candidate.id))) {
    const text = issueText(target);
    const issue = byTarget.get(target.id);
    if (issue === undefined) {
      actions.push({ kind: "create", target: target.id, text });
      continue;
    }
    if (issue.state === "closed" || !sameText(issue, text)) actions.push({ kind: "update", number: issue.number, target: target.id, text, reopen: issue.state === "closed" });
    if (issue.state === "open" && isExpired(issue, input.now) && !input.pulls.has(target.id)) {
      actions.push({ kind: "release", number: issue.number, target: target.id, users: issue.assignees });
    }
  }
  for (const [target, issue] of byTarget) {
    if (issue.state === "open" && !board.has(target)) actions.push({ kind: "close", number: issue.number, target, reason: known.has(target) ? "not_planned" : "completed" });
  }
  return actions;
}

/** The comment of a step of the board, or undefined for a step with no comment. */
export function actionComment(action: BoardAction): string | undefined {
  if (action.kind === "release") {
    return `The claim of ${action.users.map((user) => `\`${user}\``).join(", ")} stopped: ${String(CLAIM_HOURS)} hours passed with no open pull request. Another contributor can claim the target now.`;
  }
  if (action.kind === "close") {
    return action.reason === "completed"
      ? "The target query does not give this target now, so the gap is closed."
      : "The target query does not give this target as claimable now. The issue opens again when the target is claimable.";
  }
  return undefined;
}

/** This function applies the steps of the board through the API, in their order. It gives the number of each new issue. */
export async function applyBoard(api: IssueApi, actions: readonly BoardAction[]): Promise<readonly number[]> {
  const labels = new Set(actions.flatMap((action) => (action.kind === "create" || action.kind === "update" ? action.text.labels : [])));
  if (labels.size > 0) await api.ensureLabels([...labels].sort());
  const created: number[] = [];
  for (const action of actions) {
    if (action.kind === "create") {
      created.push(await api.create(action.text));
      continue;
    }
    if (action.kind === "update") {
      const { title, body, labels: issueLabels } = action.text;
      await api.update(action.number, { title, body, labels: issueLabels, ...(action.reopen ? { state: "open", stateReason: "reopened" } : {}) });
      continue;
    }
    if (action.kind === "release") await api.update(action.number, { assignees: [] });
    const comment = actionComment(action);
    if (comment !== undefined) await api.comment(action.number, comment);
    if (action.kind === "close") await api.update(action.number, { state: "closed", stateReason: action.reason });
  }
  return created;
}

/** The command of a claim comment. */
export type ClaimCommand = "claim" | "unclaim";

/** This function gives the command of a comment: its first word is `/claim` or `/unclaim`. */
export function claimCommandOf(comment: string): ClaimCommand | undefined {
  const first = comment.trim().split(/\s/, 1)[0];
  return first === "/claim" ? "claim" : first === "/unclaim" ? "unclaim" : undefined;
}

/** The inputs of the decision on a claim comment. */
export interface ClaimInput {
  readonly command: ClaimCommand;
  /** The login of the author of the comment. */
  readonly user: string;
  readonly issue: BoardIssue;
  /** The target of the issue, or undefined when the target query does not give it. */
  readonly target: TargetRecord | undefined;
  /** Each issue of the board, with the start of each claim. */
  readonly issues: readonly BoardIssue[];
  /** This time is the time of the decision, in milliseconds since 1970. */
  readonly now: number;
}

/** The decision on a claim comment: the new assignees and a comment, or a refusal with its reason. */
export type ClaimDecision =
  | { readonly kind: "set"; readonly assignees: readonly string[]; readonly comment: string }
  | { readonly kind: "refuse"; readonly comment: string };

/**
 * This function decides a claim comment. A contributor claims one target at a time, and a claim stops after
 * `CLAIM_HOURS` with no pull request. A claim that stopped does not block a new claim, also before the board removes it.
 */
export function decideClaim(input: ClaimInput): ClaimDecision {
  const { command, user, issue, target, now } = input;
  const who = `\`${user}\``;
  if (issue.state !== "open") return { kind: "refuse", comment: "This issue is closed, so its target has no claim." };
  if (target === undefined || !target.attrs.claimable) {
    return { kind: "refuse", comment: "The target of this issue is not claimable now. `AGENTS.md` tells which targets are claimable." };
  }
  const has = issue.assignees.includes(user);
  if (command === "unclaim") {
    return has
      ? { kind: "set", assignees: issue.assignees.filter((login) => login !== user), comment: `${who} stopped the claim. Another contributor can claim the target now.` }
      : { kind: "refuse", comment: `${who} has no claim on this target.` };
  }
  const until = issue.claimedAt === undefined ? "the end of the claim" : claimEnd(issue.claimedAt);
  if (has) return { kind: "refuse", comment: `${who} has the claim already, until ${until}.` };
  if (issue.assignees.length > 0 && !isExpired(issue, now)) {
    const holders = issue.assignees.map((login) => `\`${login}\``).join(", ");
    return { kind: "refuse", comment: `${holders} has the claim until ${until}. Claim another target, or claim this target after that time.` };
  }
  const other = input.issues.find((candidate) => candidate.number !== issue.number && candidate.state === "open" && candidate.assignees.includes(user) && !isExpired(candidate, now));
  if (other !== undefined) {
    return { kind: "refuse", comment: `${who} has a claim on #${String(other.number)} already. Claim one target at a time. Write \`/unclaim\` on #${String(other.number)} to stop that claim.` };
  }
  return {
    kind: "set",
    assignees: [user],
    comment: `${who} claims this target until ${claimEnd(now)}. Open the pull request before that time, with the line \`Target: ${target.id}\`.`,
  };
}
