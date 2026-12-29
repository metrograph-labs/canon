// The command of the measured rate of closes of canon (roadmap C116): the CLI face of the procedure closes.rate. It reads
// the claimable targets of each version of main from git, and the merged pull requests that name a target from GitHub,
// each with the account that merged it. It shows the share of the targets that a person closed, and the limits of a trial
// that come from that share. It changes no file. With --check, it exits with 1 when the limits of today do not agree with
// the share of the window. A window with no read is not a fault.
// Usage: node packages/gates/src/close-rate-main.ts [--ref <ref>] [--days <n>] [--json] [--check]
// With no GITHUB_TOKEN, each target that leaves the list counts as closed.
import { findRoot, TRIAL_LIMITS } from "@mark1russell7/canon-ontology";
import { errorMessage } from "@mark1russell7/text";
import { createPrinter } from "@mark1russell7/text/print";
import { createRestClient } from "@procedures/gh";
import { closeProcedures } from "./close-procedures.ts";
import { limitsText, planText, shareText } from "./close-text.ts";
import { runProcedure } from "./typed-procedure.ts";

const printer = createPrinter({ out: process.stdout, err: process.stderr });

function flagOf(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index < 0 ? undefined : process.argv[index + 1];
}

async function main(): Promise<void> {
  const days = Number(flagOf("--days") ?? TRIAL_LIMITS.days);
  if (!Number.isFinite(days) || days <= 0) throw new Error("--days needs a number of days above 0.");
  const root = findRoot(import.meta.dirname);
  if (root === undefined) throw new Error("The root of canon is not a parent of this program.");
  const token = process.env["GITHUB_TOKEN"] ?? "";
  const { rate } = closeProcedures(token === "" ? undefined : createRestClient({ token, userAgent: "canon-close-rate" }));
  const answer = await runProcedure(rate, { root, ref: flagOf("--ref") ?? "HEAD", days, now: Date.now() });
  if (process.argv.includes("--check") && answer.read === "disagree") process.exitCode = 1;
  if (process.argv.includes("--json")) {
    printer.json({ close: answer.classes === undefined ? "left the list" : "a person who did not write the pull request merged it", ...answer });
    return;
  }
  const { classes, window, latest } = answer;
  printer.line(`${String(answer.closed)} of ${String(answer.targets)} claimable targets closed. A close is a target that left the list${classes === undefined ? ", because GITHUB_TOKEN is not set" : ", and a person who did not write the pull request merged it"}.`);
  if (classes !== undefined) printer.line(`The targets with a merged pull request, by the account that merged it: ${Object.entries(classes).map(([name, count]) => `${name} ${String(count)}`).join(", ")}.`);
  printer.line(`The share at the latest day: ${shareText(latest)}.`);
  if (window === undefined) {
    printer.line(`No target was open for ${String(days)} days, so the share of the window has no read. Keep the limits of today.`);
    return;
  }
  printer.line(`The share of the window: ${shareText(window)}.`);
  printer.line(`The limits of today: ${limitsText(answer.now)}. They ${answer.read} with the share.`);
  printer.line(answer.plan === undefined ? "The low end of the share is 0, so the share gives no limits." : planText(answer.plan));
}

try {
  await main();
} catch (error) {
  printer.error(`close-rate: ${errorMessage(error)}`);
  process.exitCode = 1;
}
