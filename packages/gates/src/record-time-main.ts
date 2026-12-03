// The entry of the time gate of a record in CI (roadmap C38). It examines the field observed_at of each record file.
// Usage: node packages/gates/src/record-time-main.ts <time when GitHub got the pull request> <record file>...
// The workflow gives the time `updated_at` of the event of the pull request. A client cannot set that time.
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCommand } from "@procedures/shell/command";
import { escapeWorkflowData } from "@mark1russell7/text";
import { createPrinter } from "@mark1russell7/text/print";
import { readOfRecord, timeProblems } from "./record-time.ts";

const printer = createPrinter({ out: process.stdout, err: process.stderr });

/** This function gives the commit time of `commit` in the folder `dir`, as an ISO 8601 text, or throws. */
async function commitTime(dir: string, commit: string): Promise<string> {
  const result = await runCommand("git", { args: ["-C", dir, "log", "-1", "--format=%cI", commit], timeout: 30_000 });
  const time = result.stdout.trim();
  if (!result.success || time.length === 0) throw new Error(`git cannot read the time of the commit ${commit}: ${result.stderr.trim()}`);
  return time;
}

/** This function fetches the commit `commit` of `repository` with no file contents, and gives its commit time. */
async function remoteCommitTime(repository: string, commit: string): Promise<string> {
  const dir = mkdtempSync(join(process.env["RUNNER_TEMP"] ?? tmpdir(), "canon-time-"));
  const steps = [
    ["init", "-q", "--bare", dir],
    ["-C", dir, "fetch", "-q", "--depth", "1", "--filter=blob:none", `https://github.com/${repository}.git`, commit],
  ];
  for (const args of steps) {
    const result = await runCommand("git", { args, timeout: 120_000 });
    if (!result.success) throw new Error(`git cannot fetch ${repository} at ${commit}: ${result.stderr.trim()}`);
  }
  return commitTime(dir, "FETCH_HEAD");
}

const [notAfter, ...files] = process.argv.slice(2);
if (notAfter === undefined || Number.isNaN(Date.parse(notAfter))) throw new Error("Usage: record-time-main.ts <time when GitHub got the pull request> <record file>...");
printer.line(`GitHub got the pull request at ${notAfter}.`);
const problems: string[] = [];
let examined = 0;
for (const file of files) {
  const read = readOfRecord(JSON.parse(readFileSync(file, "utf8")), file);
  if (read.observedAt === undefined) continue;
  examined++;
  let readTime: string | undefined;
  if (read.commit !== undefined && read.repository !== undefined) {
    try {
      readTime = await remoteCommitTime(read.repository, read.commit);
    } catch (error) {
      problems.push(`${read.id}: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
  }
  problems.push(...timeProblems(read, { notAfter, read: readTime }));
}
printer.line(`The gate examined the time of ${String(examined)} of ${String(files.length)} records. It found ${String(problems.length)} problems.`);
for (const problem of problems) printer.line(`::error::${escapeWorkflowData(problem)}`);
process.exitCode = problems.length === 0 ? 0 : 1;
