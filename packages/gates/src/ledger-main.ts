// The entry of the ledger of the closed targets (roadmap C75). The daily import starts it after `canon targets --write`.
// It reads each version of the targets from git, and the merged pull requests that name a target from GitHub. It writes
// one record in ontology/closed/ for each target that closed.
// Usage: node packages/gates/src/ledger-main.ts [--write] [--before <folder>] [--commit <sha>]
// With no --write, it shows the new records and changes no file. The search needs GITHUB_TOKEN.
import { applyPlan, findRoot, githubPullSearch, readOntology } from "@mark1russell7/canon-ontology";
import { errorMessage } from "@mark1russell7/text";
import { createPrinter } from "@mark1russell7/text/print";
import { createRestClient } from "@procedures/gh";
import { mapOwnersOf, mapRepositoriesOf, planLedger } from "./ledger.ts";
import { gitOf } from "./target-history.ts";

const printer = createPrinter({ out: process.stdout, err: process.stderr });

/** The longest time of the reads of GitHub, in milliseconds. */
const SEARCH_MS = 5 * 60_000;

function flagOf(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index < 0 ? undefined : process.argv[index + 1];
}

async function main(): Promise<void> {
  const token = process.env["GITHUB_TOKEN"] ?? "";
  if (token === "") throw new Error("The ledger reads the merged pull requests of GitHub. Set GITHUB_TOKEN.");
  const root = findRoot(process.cwd());
  if (root === undefined) throw new Error("The root of canon is not a parent of this folder.");
  const ontology = readOntology(root);
  const git = gitOf(root);
  const owners = mapOwnersOf(mapRepositoriesOf(ontology));
  const { closed, plan } = await planLedger(root, {
    ontology,
    git,
    search: githubPullSearch(createRestClient({ token, userAgent: "canon-ledger" }), AbortSignal.timeout(SEARCH_MS), owners),
    before: flagOf("--before"),
    change: { commit: flagOf("--commit") ?? (await git(["rev-parse", "HEAD"])).trim(), at: new Date().toISOString() },
  });
  for (const { target, pr, author } of closed) printer.line(`${target} closed with ${pr} of ${author}.`);
  printer.line(`The ledger gets ${String(closed.length)} new closed targets.`);
  if (process.argv.includes("--write")) applyPlan(root, plan);
}

try {
  await main();
} catch (error) {
  printer.error(`ledger: ${errorMessage(error)}`);
  process.exitCode = 1;
}
