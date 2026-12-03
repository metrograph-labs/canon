// The entry of the verify gate in CI. It runs each result record file again and compares the hash of its output.
// Usage: node packages/gates/src/verify-main.ts <result record file>...
import { appendFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCommand } from "@procedures/shell/command";
import { escapeWorkflowData } from "@mark1russell7/text";
import { createPrinter } from "@mark1russell7/text/print";
import { parseResultRecord, reportOfResults, verifyResult, type CommandOutcome, type CommandRequest, type ResultVerdict, type Runner } from "./verify.ts";

const printer = createPrinter({ out: process.stdout, err: process.stderr });

function lastLine(text: string): string {
  const lines = text.trim().split(/\r?\n/);
  return lines[lines.length - 1] ?? "";
}

const temp = process.env["RUNNER_TEMP"] ?? tmpdir();

/**
 * The real effects: a shallow fetch of one commit into a new folder, and each command with no shell. A command gets only
 * the variables of its request (`inheritEnv: false`), so the variables of the runner do not reach the code of a result.
 */
const runner: Runner = {
  async checkout(repository, commit, timeoutMs) {
    const dir = mkdtempSync(join(temp, "canon-result-"));
    const steps = [
      ["init", "-q", dir],
      ["-C", dir, "fetch", "-q", "--depth", "1", `https://github.com/${repository}.git`, commit],
      ["-C", dir, "-c", "advice.detachedHead=false", "checkout", "-q", "--detach", "FETCH_HEAD"],
    ];
    for (const args of steps) {
      const result = await runCommand("git", { args, timeout: timeoutMs });
      if (!result.success) throw new Error(result.timedOut === true ? "the time limit ended." : lastLine(result.stderr || result.error || `git ended with code ${String(result.exitCode)}`));
    }
    return dir;
  },
  home: () => Promise.resolve(mkdtempSync(join(temp, "canon-home-"))),
  path: process.env["PATH"] ?? "",
  async run(request: CommandRequest): Promise<CommandOutcome> {
    const [program, ...args] = request.argv;
    // The bytes of an output go to a check command as a Buffer over the same memory, with no copy.
    const input = request.input instanceof Uint8Array ? Buffer.from(request.input.buffer, request.input.byteOffset, request.input.byteLength) : request.input;
    // The encoding base64 keeps each byte of the output, so the hash is the hash of the bytes.
    const result = await runCommand(program ?? "", { args, cwd: request.cwd, input, env: request.env, inheritEnv: false, timeout: request.timeoutMs, encoding: "base64" });
    return {
      exitCode: result.exitCode,
      stdout: Buffer.from(result.stdout, "base64"),
      stderr: Buffer.from(result.stderr, "base64").toString("utf8"),
      timedOut: result.timedOut === true,
      truncated: result.truncated?.stdout === true,
      error: result.error,
    };
  },
  now: () => Date.now(),
};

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
