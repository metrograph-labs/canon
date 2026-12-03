// The entry of the target gate in CI. It reads the event of the pull request and the known ids of a checkout.
// Usage: node packages/gates/src/pr-target-main.ts <root of the checkout of the base branch>
import { appendFileSync, readFileSync } from "node:fs";
import { checkPullRequest, readKnownIds, reportOf, type PullRequestFacts } from "./pr-target.ts";

interface PullRequestEvent {
  readonly pull_request: {
    readonly body: string | null;
    readonly user: { readonly login: string; readonly type: string };
    readonly head: { readonly ref: string; readonly repo: { readonly full_name: string } | null };
    readonly base: { readonly repo: { readonly full_name: string } };
  };
}

const eventPath = process.env["GITHUB_EVENT_PATH"];
const root = process.argv[2] ?? ".";
if (eventPath === undefined) {
  console.error("GITHUB_EVENT_PATH is not set. Start this gate in a workflow of a pull request.");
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
const result = checkPullRequest(facts, readKnownIds(root));
const report = reportOf(result);
console.log(report);
const summary = process.env["GITHUB_STEP_SUMMARY"];
if (summary !== undefined) appendFileSync(summary, `${report}\n`);
for (const problem of result.problems) console.log(`::error::${problem}`);
process.exitCode = result.verdict === "refused" ? 1 : 0;
