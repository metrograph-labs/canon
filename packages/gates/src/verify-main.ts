// The entry of the verify gate in CI. It runs each result record file again and compares the hash of its output.
// Usage: node packages/gates/src/verify-main.ts <result record file>...
import { appendFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { escapeWorkflowData } from "@mark1russell7/text";
import { createPrinter } from "@mark1russell7/text/print";
import { parseResultRecord, reportOfResults, verifyResult, type ResultVerdict } from "./verify.ts";
import { createRunner } from "./verify-runner.ts";

const printer = createPrinter({ out: process.stdout, err: process.stderr });

/** The real effects. A command gets only the variables of its request, so the variables of the runner do not reach the code of a result. */
const runner = createRunner({ temp: process.env["RUNNER_TEMP"] ?? tmpdir(), path: process.env["PATH"] ?? "" });

const files = process.argv.slice(2);
const verdicts: ResultVerdict[] = [];
for (const file of files) {
  const record = parseResultRecord(readFileSync(file, "utf8"), file);
  printer.line(`Run ${record.id} (${record.repository} at ${record.commit.slice(0, 12)})...`);
  verdicts.push(await verifyResult(record, runner));
}
const report = reportOfResults(verdicts);
printer.line(report);
const summary = process.env["GITHUB_STEP_SUMMARY"];
if (summary !== undefined) appendFileSync(summary, `${report}\n`);
for (const v of verdicts) if (v.verdict !== "verified") printer.line(`::error::${escapeWorkflowData(`${v.id}: ${v.verdict}. ${v.detail}`)}`);
process.exitCode = verdicts.every((v) => v.verdict === "verified") ? 0 : 1;
