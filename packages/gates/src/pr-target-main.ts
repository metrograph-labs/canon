// The entry of the target gate in CI. It reads the event of the pull request and the known ids of a checkout. When the
// pull request adds or changes a target kind, or names a target of a kind, it also reads the ontology of the base branch.
// Usage: node packages/gates/src/pr-target-main.ts <root of the checkout of the base branch> [<root of the checkout of the head>]
import { appendFileSync, readFileSync } from "node:fs";
import { readOntology } from "@mark1russell7/canon-ontology";
import { escapeWorkflowData } from "@mark1russell7/text";
import { createPrinter } from "@mark1russell7/text/print";
import { checkKinds, KIND_TARGET_PREFIX, kindReportOf, withKindTargets } from "./pr-kind.ts";
import { changedRecordsOf, checkPullRequest, KIND_FOLDER, namesOf, readKnownIds, reportOf, type PullRequestFacts } from "./pr-target.ts";

interface PullRequestEvent {
  readonly pull_request: {
    readonly body: string | null;
    readonly user: { readonly login: string; readonly type: string };
    readonly head: { readonly ref: string; readonly repo: { readonly full_name: string } | null };
    readonly base: { readonly repo: { readonly full_name: string } };
  };
}

const printer = createPrinter({ out: process.stdout, err: process.stderr });
const eventPath = process.env["GITHUB_EVENT_PATH"];
const root = process.argv[2] ?? ".";
// The checkout of the head gives only data: the proposal records and the target kinds of the pull request
const head = process.argv[3];
if (eventPath === undefined) {
  printer.error("GITHUB_EVENT_PATH is not set. Start this gate in a workflow of a pull request.");
  process.exit(2);
}
const event = JSON.parse(readFileSync(eventPath, "utf8")) as PullRequestEvent;
const pr = event.pull_request;
const facts: PullRequestFacts = {
  body: pr.body,
  author: pr.user.login,
  authorType: pr.user.type,
  // GitHub gives no head repository when the fork is deleted. A deleted fork is not this repository.
  headRepo: pr.head.repo?.full_name ?? "",
  baseRepo: pr.base.repo.full_name,
  headRef: pr.head.ref,
};
const known = readKnownIds(root, head);
const changed = head === undefined ? [] : changedRecordsOf(root, head, KIND_FOLDER, "target-kind");
const namesKindTarget = namesOf(pr.body).some((name) => name.kind === "target" && name.id.startsWith(KIND_TARGET_PREFIX) && !known.targets.has(name.id));
const base = changed.length > 0 || namesKindTarget ? readOntology(root) : undefined;
const result = checkPullRequest(facts, base === undefined ? known : withKindTargets(known, base));
const kinds = base === undefined || changed.length === 0 ? undefined : checkKinds(base, changed);
const report = kinds === undefined ? reportOf(result) : `${reportOf(result)}\n\n${kindReportOf(kinds)}`;
printer.line(report);
const summary = process.env["GITHUB_STEP_SUMMARY"];
if (summary !== undefined) appendFileSync(summary, `${report}\n`);
const problems = [...result.problems, ...(kinds?.problems ?? [])];
for (const problem of problems) printer.line(`::error::${escapeWorkflowData(problem)}`);
process.exitCode = result.verdict === "refused" || (kinds?.problems.length ?? 0) > 0 ? 1 : 0;
