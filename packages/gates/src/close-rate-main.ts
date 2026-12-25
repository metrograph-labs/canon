// The entry of the measured rate of closes (roadmap C116). It reads the claimable targets of each version of main from
// git, and the merged pull requests that name a target from GitHub. It shows the share of the targets that close, and
// the limits of a trial that agree with that share. It changes no file. With --check, it exits with 1 when the limits of
// today do not agree with the share of the window. A window with no read is not a fault.
// Usage: node packages/gates/src/close-rate-main.ts [--ref <ref>] [--days <n>] [--json] [--check]
// With no GITHUB_TOKEN, each target that leaves the list counts as closed.
import { closeRateOf, type CloseShare, findRoot, GAPS, githubCloseSearch, limitsRead, targetSpansOf, TRIAL_DAYS, TRIAL_LIMITS, trialLimitsOf } from "@mark1russell7/canon-ontology";
import { errorMessage } from "@mark1russell7/text";
import { createPrinter } from "@mark1russell7/text/print";
import { createRestClient } from "@procedures/gh";
import { gitOf, readTargetHistory } from "./target-history.ts";

const printer = createPrinter({ out: process.stdout, err: process.stderr });

/** The longest time of the reads of GitHub, in milliseconds. */
const SEARCH_MS = 5 * 60_000;

function flagOf(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index < 0 ? undefined : process.argv[index + 1];
}

const percent = (value: number): string => `${(value * 100).toFixed(1)}%`;
const shareText = ({ days, share, low, high }: CloseShare): string => `${percent(share)} in ${days.toFixed(1)} days, 95% interval ${percent(low)} to ${percent(high)}`;

/** This function gives the targets that a merged pull request names, or undefined when there is no token. */
async function namedTargets(token: string): Promise<ReadonlySet<string> | undefined> {
  if (token === "") return undefined;
  const search = githubCloseSearch(createRestClient({ token, userAgent: "canon-close-rate" }), AbortSignal.timeout(SEARCH_MS));
  const named = new Set<string>();
  for (const gap of GAPS) for (const close of await search(`target.${gap}.`)) named.add(close.target);
  return named;
}

async function main(): Promise<void> {
  const days = Number(flagOf("--days") ?? TRIAL_DAYS);
  if (!Number.isFinite(days) || days <= 0) throw new Error("--days needs a number of days above 0.");
  const root = findRoot(import.meta.dirname);
  if (root === undefined) throw new Error("The root of canon is not a parent of this program.");
  const spans = targetSpansOf(await readTargetHistory(gitOf(root), flagOf("--ref")));
  const named = await namedTargets(process.env["GITHUB_TOKEN"] ?? "");
  const rate = closeRateOf(spans, { now: Date.now(), days, ...(named === undefined ? {} : { isClose: (target: string) => named.has(target) }) });
  if (rate === undefined) throw new Error("The history of main has no claimable target.");
  const limits = rate.window === undefined ? undefined : trialLimitsOf(rate.window.share, days);
  const read = limitsRead(TRIAL_LIMITS, rate.window);
  if (process.argv.includes("--check") && read === "disagree") process.exitCode = 1;
  if (process.argv.includes("--json")) {
    printer.json({ close: named === undefined ? "left the list" : "a merged pull request names it", ...rate, limits: limits ?? null, now: TRIAL_LIMITS, read });
    return;
  }
  printer.line(`${String(rate.closed)} of ${String(rate.targets)} claimable targets closed. A close is a target that ${named === undefined ? "left the list, because GITHUB_TOKEN is not set" : "left the list and that a merged pull request names"}.`);
  printer.line(`The share at the latest day: ${shareText(rate.latest)}.`);
  if (rate.window === undefined) {
    printer.line(`No target was open for ${String(days)} days, so the share of the window has no read. Keep the limits of today.`);
    return;
  }
  printer.line(`The share of the window: ${shareText(rate.window)}.`);
  const text = (one: typeof TRIAL_LIMITS): string => `${String(one.wave)} open samples, ${String(one.most)} samples in all, ${String(one.days)} days, the floor ${String(one.floor)}`;
  printer.line(`The limits of today: ${text(TRIAL_LIMITS)}. They ${read} with the share.`);
  printer.line(limits === undefined ? "No trial of a permitted size can decide at this share." : `The limits that agree with the share: ${text(limits)}.`);
}

try {
  await main();
} catch (error) {
  printer.error(`close-rate: ${errorMessage(error)}`);
  process.exitCode = 1;
}
