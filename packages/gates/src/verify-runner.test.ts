import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createRunner } from "./verify-runner.ts";
import { verifyResult, type ResultRecord, type Runner } from "./verify.ts";

/** A script that writes 16 chunks of 64 KiB, each byte value 4096 times. A decode as text changes some of these bytes. */
const CHUNKS = "const b = Buffer.alloc(65536); for (let i = 0; i < b.length; i++) b[i] = i % 256; for (let n = 0; n < 16; n++) process.stdout.write(b)";

function chunkBytes(): Buffer {
  const one = Buffer.alloc(65536);
  for (let i = 0; i < one.length; i++) one[i] = i % 256;
  return Buffer.concat(Array.from({ length: 16 }, () => one));
}

function sha(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** A real runner on a new folder. The checkout gives that folder, so a test needs no network. */
function localRunner(limits: { outputLimitBytes?: number; stdoutLimitBytes?: number } = {}): { runner: Runner; temp: string } {
  const temp = mkdtempSync(join(tmpdir(), "canon-verify-"));
  const real = createRunner({ temp, path: process.env["PATH"] ?? "", ...limits });
  return { runner: { ...real, checkout: () => Promise.resolve(temp) }, temp };
}

function record(run: string[], output: Uint8Array, more: Partial<ResultRecord> = {}): ResultRecord {
  return {
    id: "result.made-up.run",
    repository: "made-up/code",
    commit: "0".repeat(40),
    runtime: "node-26",
    setup: [],
    run,
    input: undefined,
    seed: undefined,
    limitSeconds: 60,
    output: { sha256: sha(output), bytes: output.length },
    ...more,
  };
}

describe("createRunner", () => {
  it("hashes an output that comes in chunks, and keeps no output without keepOutput", async () => {
    const { runner, temp } = localRunner();
    const outcome = await runner.run({ argv: [process.execPath, "-e", CHUNKS], cwd: temp, input: undefined, env: {}, timeoutMs: 30_000 });
    const bytes = chunkBytes();
    expect(outcome.output).toEqual({ sha256: sha(bytes), bytes: bytes.length });
    expect([outcome.exitCode, outcome.overLimit, outcome.kept]).toEqual([0, false, undefined]);
  }, 30_000);

  it("gives the kept output to the check as a stream, and the check reads each byte", async () => {
    const { runner } = localRunner();
    const bytes = chunkBytes();
    // The check hashes its standard input and ends with code 0 only for the hash of the output.
    const check = [process.execPath, "-e", "const h = require('node:crypto').createHash('sha256'); process.stdin.on('data', (d) => h.update(d)); process.stdin.on('end', () => { process.exitCode = h.digest('hex') === process.argv[1] ? 0 : 3 })", sha(bytes)];
    const verdict = await verifyResult(record([process.execPath, "-e", CHUNKS], bytes, { check }), runner);
    expect([verdict.verdict, verdict.got]).toEqual(["verified", { sha256: sha(bytes), bytes: bytes.length }]);
    // The run keeps its output in a spool file with the same bytes.
    const kept = await runner.run({ argv: [process.execPath, "-e", CHUNKS], cwd: tmpdir(), input: undefined, keepOutput: true, env: {}, timeoutMs: 30_000 });
    expect(kept.kept).toBeDefined();
    expect(sha(readFileSync(kept.kept?.spool ?? ""))).toBe(sha(bytes));
  }, 60_000);

  it("verifies a ledger whose check reads each line, and refuses a changed ledger and a check that reads no line", async () => {
    // The certificate has n and its square for each n from 1 to 200. The check gets the last n, as the scope of a result.
    const ledger = (change: (line: string, n: number) => string = (line) => line): string => Array.from({ length: 200 }, (_, i) => change(`${String(i + 1)} ${String((i + 1) ** 2)}`, i + 1)).join("\n") + "\n";
    const strict = [process.execPath, "-e", "const lines = require('node:fs').readFileSync(0, 'utf8').trim().split('\\n'); const last = Number(process.argv[1]); process.exitCode = lines.length === last && lines.every((line, i) => line === `${i + 1} ${(i + 1) ** 2}`) ? 0 : 1", "200"];
    const noCount = strict.map((part) => part.replace("lines.length === last && ", ""));
    const vacuous = [process.execPath, "-e", "process.stdin.resume()"];
    const { runner } = localRunner();
    const verdictOf = async (text: string, check: string[], hashed = text): Promise<string> => {
      const run = [process.execPath, "-e", "process.stdout.write(process.argv[1])", text];
      return (await verifyResult(record(run, Buffer.from(hashed), { check }), runner)).verdict;
    };
    const changed = ledger((line, n) => (n === 150 ? "150 22501" : line));
    expect(await verdictOf(ledger(), strict)).toBe("verified");
    // The hash of the record stops a changed certificate. A record that has the hash of the changed one fails its check.
    expect(await verdictOf(changed, strict, ledger())).toBe("differs");
    expect(await verdictOf(changed, strict)).toBe("failed");
    expect(await verdictOf(ledger(), vacuous)).toBe("failed");
    // A check that reads each line and ignores the last value accepts a ledger that stops too soon.
    expect(await verdictOf(ledger(), noCount)).toBe("failed");
  }, 60_000);

  it("ends a part of a kept output after its last full line, also across the chunks of a read", async () => {
    const { runner, temp } = localRunner();
    const copy = [process.execPath, "-e", "process.stdin.pipe(process.stdout)"];
    const text = `first\n${"x".repeat(150_000)}\nlast\n`;
    const kept = await runner.run({ argv: copy, cwd: temp, input: text, keepOutput: true, env: {}, timeoutMs: 30_000 });
    for (const [firstBytes, bytes] of [[0, 0], [5, 5], [6, 6], [140_000, 6], [150_006, 6], [150_007, 150_007], [150_010, 150_007], [text.length, text.length]] as const) {
      const outcome = await runner.run({ argv: copy, cwd: temp, input: { spool: kept.kept?.spool ?? "", firstBytes }, env: {}, timeoutMs: 30_000 });
      expect(outcome.output, String(firstBytes)).toEqual({ sha256: sha(Buffer.from(text.slice(0, bytes))), bytes });
    }
  }, 60_000);

  it("refuses at once when the run writes 1 byte past the output limit and then sleeps", async () => {
    // The probe of the class: an output without end. Before, the gate held the output and waited for the time limit.
    const { runner } = localRunner({ stdoutLimitBytes: 1000 });
    const started = Date.now();
    const sleeper = [process.execPath, "-e", "process.stdout.write('x'.repeat(1001)); setTimeout(() => {}, 60000)"];
    const verdict = await verifyResult(record(sleeper, Buffer.alloc(1001, "x")), runner);
    expect(Date.now() - started).toBeLessThan(15_000);
    expect(verdict.verdict).toBe("failed");
    expect(verdict.detail).toContain("wrote more than the output limit of the gate");
  }, 40_000);

  it("verifies a standard output larger than the standard error limit, and stops a run at the standard error limit", async () => {
    // Standard output goes to the hash as a stream, so its limit is not the limit of the memory.
    const { runner } = localRunner({ outputLimitBytes: 64 * 1024 });
    const bytes = chunkBytes();
    const verdict = await verifyResult(record([process.execPath, "-e", CHUNKS], bytes), runner);
    expect(verdict.verdict).toBe("verified");
    const noisy = [process.execPath, "-e", "process.stderr.write('e'.repeat(70000)); setTimeout(() => {}, 60000)"];
    const started = Date.now();
    const stopped = await verifyResult(record(noisy, Buffer.alloc(0)), runner);
    expect(Date.now() - started).toBeLessThan(15_000);
    expect([stopped.verdict, stopped.detail.includes("wrote more than the output limit of the gate")]).toEqual(["failed", true]);
  }, 60_000);
});
