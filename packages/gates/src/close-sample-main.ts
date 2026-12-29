// The command of the sample of the closes of public repositories (roadmap C116): the CLI face of the procedure
// closes.sample. It shows the share of the issues that close, and the limits of a trial that come from it.
// Usage: node packages/gates/src/close-sample-main.ts [--write]
// With --write, it writes packages/ontology/src/close-sample.json, which gives the limits of each trial. The read needs
// GITHUB_TOKEN. For a sample of another day, change the plan in close-sample.ts first.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { closesOfRow, findRoot, shareOfSample, trialPlanOfSample } from "@mark1russell7/canon-ontology";
import { errorMessage } from "@mark1russell7/text";
import { createPrinter } from "@mark1russell7/text/print";
import { createRestClient } from "@procedures/gh";
import { closeProcedures } from "./close-procedures.ts";
import { percentText, planText, shareText } from "./close-text.ts";
import { runProcedure } from "./typed-procedure.ts";

const printer = createPrinter({ out: process.stdout, err: process.stderr });

async function main(): Promise<void> {
  const token = process.env["GITHUB_TOKEN"] ?? "";
  const root = findRoot(import.meta.dirname);
  if (root === undefined) throw new Error("The root of canon is not a parent of this program.");
  const { sample } = closeProcedures(token === "" ? undefined : createRestClient({ token, userAgent: "canon-close-sample" }));
  const answer = await runProcedure(sample, { read: new Date().toISOString().slice(0, 10) });
  for (const row of answer.sample.rows) printer.line(`${row.repository}: ${String(closesOfRow(row))} of ${String(row.sampled)} closed, from ${String(row.claimable)} claimable issues`);
  for (const problem of answer.problems) printer.error(problem);
  if (answer.problems.length > 0) {
    process.exitCode = 1;
    return;
  }
  printer.line(`The share: ${shareText(shareOfSample(answer.sample))}.`);
  const plan = trialPlanOfSample(answer.sample);
  printer.line(planText(plan));
  printer.line(`At the low end of the share, a kind goes live with a chance of ${percentText(plan.power)}.`);
  if (process.argv.includes("--write")) writeFileSync(join(root, "packages", "ontology", "src", "close-sample.json"), `${JSON.stringify(answer.sample, undefined, 2)}\n`);
}

try {
  await main();
} catch (error) {
  printer.error(`close-sample: ${errorMessage(error)}`);
  process.exitCode = 1;
}
