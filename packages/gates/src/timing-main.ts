// The entry of the gate of the home page (roadmap C80). It reads the runs of the limits and the rounds of one run, and it
// gives the verdict. With --add, it adds the run to the file of the limits. With --replace, it removes the older runs first.
// A planned change of the page needs new limits, so its pull request replaces the runs with 5 new runs or more.
// Usage: node packages/gates/src/timing-main.ts <limits.json> <map-timing.jsonl> [--add <run id> [--replace]]
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { errorMessage } from "@mark1russell7/text";
import { createPrinter } from "@mark1russell7/text/print";
import { parseRounds, parseRuns, runsText, timingFails, timingLimits, timingReport, timingRunOf, timingVerdicts } from "./timing.ts";

const printer = createPrinter({ out: process.stdout, err: process.stderr });

try {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { add: { type: "string" }, replace: { type: "boolean" } } });
  const [limitsFile, roundsFile] = positionals;
  if (limitsFile === undefined || roundsFile === undefined || positionals.length > 2) {
    throw new Error("Usage: node packages/gates/src/timing-main.ts <limits.json> <map-timing.jsonl> [--add <run id> [--replace]]");
  }
  const rounds = parseRounds(readFileSync(roundsFile, "utf8"), roundsFile);
  const runs = parseRuns(readFileSync(limitsFile, "utf8"), limitsFile);
  if (values.add === undefined) {
    const verdicts = timingVerdicts(rounds, timingLimits(runs));
    const report = timingReport(verdicts, runs.length);
    printer.line(report);
    const summary = process.env["GITHUB_STEP_SUMMARY"];
    if (summary !== undefined) appendFileSync(summary, `${report}\n`);
    if (timingFails(verdicts)) process.exitCode = 1;
  } else {
    const id = values.add;
    const kept = values.replace === true ? [] : runs.filter(({ run }) => run !== id);
    const next = [...kept, timingRunOf(id, rounds)];
    writeFileSync(limitsFile, runsText(next));
    printer.line(`The file ${limitsFile} has ${next.length} runs.`);
  }
} catch (error) {
  printer.error(errorMessage(error));
  process.exitCode = 1;
}
