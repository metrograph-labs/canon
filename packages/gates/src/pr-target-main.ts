// The entry of the target gate in CI. It reads the event of the pull request and the known ids of a checkout. When the
// pull request adds or changes a target kind, or names a target of a kind, it also reads the ontology of the base branch.
// It reads the changed paths from the API of GitHub with GITHUB_TOKEN, and it fails closed when the read fails.
// Usage: node packages/gates/src/pr-target-main.ts <root of the checkout of the base branch> [<root of the checkout of the head>]
import { randomUUID } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import { kindNoticeCommand, namesOf, readOntology } from "@mark1russell7/canon-ontology";
import { escapeWorkflowData } from "@mark1russell7/text";
import { createPrinter } from "@mark1russell7/text/print";
import { createRestClient } from "@procedures/gh";
import { addressFacts } from "./address-facts.ts";
import { countHostLookups } from "./host-lookups.ts";
import { FILES_TIME_MS, type FilesRead, readChangedFiles } from "./pr-files.ts";
import { checkKinds, KIND_TARGET_PREFIX, kindReportOf, withKindTargets } from "./pr-kind.ts";
import { changedRecordsOf, checkPullRequest, KIND_FOLDER, readKnownIds, reportOf, type PullRequestFacts } from "./pr-target.ts";

interface PullRequestEvent {
  readonly pull_request: {
    readonly number: number;
    readonly changed_files: number;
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
const lookups = countHostLookups("canon-target-gate");
// The list of the changed files comes from the API of GitHub. With no token or a failed read, the gate fails closed.
const token = process.env["GITHUB_TOKEN"] ?? "";
let files: FilesRead = { ok: false, reason: "GITHUB_TOKEN is not set, so the gate cannot read the files of the pull request." };
if (token !== "") {
  try {
    files = await readChangedFiles(createRestClient({ token, userAgent: "canon-target-gate" }), pr.base.repo.full_name, pr.number, pr.changed_files, AbortSignal.timeout(FILES_TIME_MS));
  } catch (error) {
    printer.line(await addressFacts("api.github.com"));
    files = { ok: false, reason: `The read of the files of the pull request failed: ${error instanceof Error ? error.message : String(error)}` };
  }
}
const facts: PullRequestFacts = {
  body: pr.body,
  author: pr.user.login,
  authorType: pr.user.type,
  // GitHub gives no head repository when the fork is deleted. A deleted fork is not this repository.
  headRepo: pr.head.repo?.full_name ?? "",
  baseRepo: pr.base.repo.full_name,
  headRef: pr.head.ref,
  ...(files.ok ? { files: files.paths } : {}),
};
const known = readKnownIds(root, head);
const changed = head === undefined ? [] : changedRecordsOf(root, head, KIND_FOLDER, "target-kind");
const kindTargets = namesOf(pr.body).filter((name) => name.kind === "target" && name.id.startsWith(KIND_TARGET_PREFIX) && !known.targets.has(name.id)).map((name) => name.id);
const base = changed.length > 0 || kindTargets.length > 0 ? readOntology(root) : undefined;
const checked = checkPullRequest(facts, base === undefined ? known : withKindTargets(known, base, kindTargets));
// A pull request that is not exempt and whose files the gate cannot read does not pass
const result = files.ok || checked.verdict === "exempt" ? checked : { ...checked, verdict: "refused" as const, problems: [...checked.problems, files.reason] };
const kinds = base === undefined || changed.length === 0 ? undefined : checkKinds(base, changed);
const report = kinds === undefined ? reportOf(result) : `${reportOf(result)}\n\n${kindReportOf(kinds)}`;
// The report has ids of the pull request. The runner reads no workflow command from it, so an id cannot write a notice.
const pause = randomUUID();
printer.line(`::stop-commands::${pause}\n${report}\n::${pause}::`);
const summary = process.env["GITHUB_STEP_SUMMARY"];
if (summary !== undefined) appendFileSync(summary, `${report}\n`);
for (const count of kinds?.counts ?? []) {
  const notice = kindNoticeCommand(count);
  if (notice !== undefined) printer.line(notice);
}
const lookupsNotice = await lookups.command();
if (lookupsNotice !== undefined) printer.line(lookupsNotice);
const problems = [...result.problems, ...(kinds?.problems ?? [])];
for (const problem of problems) printer.line(`::error::${escapeWorkflowData(problem)}`);
process.exitCode = result.verdict === "refused" || (kinds?.problems.length ?? 0) > 0 ? 1 : 0;
