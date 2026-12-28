// The real effects of the verify gate: the checkout, a new HOME and the start of each command with no shell. The
// runner reads each output as a stream. It hashes the bytes as they come, and it spools a kept output to a file.
import { closeSync, createReadStream, createWriteStream, mkdtempSync, openSync, readSync } from "node:fs";
import { join } from "node:path";
import { Readable, Writable } from "node:stream";
import { createSha256 } from "@mark1russell7/rigor-generators";
import { runCommand } from "@procedures/shell/command";
import type { CommandOutcome, CommandRequest, KeptOutput, OutputDigest, Runner } from "./verify.ts";

/** The limit of standard error of one command (64 MiB). The runner keeps standard error in memory. */
export const OUTPUT_LIMIT_BYTES: number = 64 * 1024 * 1024;

/**
 * The limit of standard output of one command (8 GiB). The runner hashes it as a stream, so only the spool file of a
 * check uses this space, on the disk of the host.
 */
export const STDOUT_LIMIT_BYTES: number = 8 * 1024 * 1024 * 1024;

/** The options of `createRunner`. */
export interface RunnerOptions {
  /** The folder of the checkouts, the HOME folders and the spool files, for example `RUNNER_TEMP`. */
  readonly temp: string;
  /** The value of `PATH` of the host. */
  readonly path: string;
  /** The most bytes of standard error of one command. The default is `OUTPUT_LIMIT_BYTES`. */
  readonly outputLimitBytes?: number | undefined;
  /** The most bytes of standard output of one command. The default is `STDOUT_LIMIT_BYTES`. */
  readonly stdoutLimitBytes?: number | undefined;
}

function lastLine(text: string): string {
  const lines = text.trim().split(/\r?\n/);
  return lines[lines.length - 1] ?? "";
}

/** The count of bytes of one read of `lineCut`. */
const CUT_CHUNK_BYTES = 64 * 1024;

/**
 * This function gives the count of bytes up to the last line end in the first `limit` bytes of a file, with the line
 * end. It gives `limit` when these bytes have no line end. It reads the file from `limit` to its start in chunks, so a
 * large output does not come into memory.
 */
function lineCut(path: string, limit: number): number {
  const file = openSync(path, "r");
  try {
    const chunk = Buffer.alloc(CUT_CHUNK_BYTES);
    for (let end = limit; end > 0; end -= CUT_CHUNK_BYTES) {
      const start = Math.max(0, end - CUT_CHUNK_BYTES);
      const at = chunk.subarray(0, readSync(file, chunk, 0, end - start, start)).lastIndexOf("\n");
      if (at >= 0) return start + at + 1;
    }
    return limit;
  } finally {
    closeSync(file);
  }
}

/** This function gives a kept output as a stream: all of its bytes, or its full lines in the first `firstBytes`. */
function spoolStream({ spool, firstBytes }: KeptOutput): Readable {
  if (firstBytes === undefined) return createReadStream(spool);
  const bytes = lineCut(spool, firstBytes);
  // The end of a read stream is the last byte that it reads, so it cannot give an empty text
  return bytes === 0 ? Readable.from([]) : createReadStream(spool, { end: bytes - 1 });
}

/** A stream that hashes and counts the bytes of an output, and writes them to `spool` when it has a path. */
interface DigestSink {
  readonly sink: Writable;
  digest(): OutputDigest;
}

function digestSink(spool: string | undefined): DigestSink {
  const hash = createSha256();
  let bytes = 0;
  const file = spool === undefined ? undefined : createWriteStream(spool);
  const sink = new Writable({
    write(chunk: Buffer, _encoding, done) {
      hash.update(chunk);
      bytes += chunk.length;
      // A full file stream holds the callback, so the runner stops the pipe, and the program waits.
      if (file === undefined || file.write(chunk)) done();
      else file.once("drain", () => done());
    },
    final(done) {
      if (file === undefined) done();
      else file.end(() => done());
    },
    destroy(error, done) {
      file?.destroy();
      done(error);
    },
  });
  file?.on("error", (error) => sink.destroy(error));
  return { sink, digest: () => ({ sha256: hash.digest(), bytes }) };
}

/**
 * This function gives the real runner of the gate. A command gets only the variables of its request (`inheritEnv:
 * false`). The runner hashes standard output as a stream. A kept output goes to a spool file in `temp`, and a later
 * command reads that file as a stream on its standard input. When an output stream passes its limit, the runner stops
 * the command at once.
 */
export function createRunner(options: RunnerOptions): Runner {
  const limit = options.outputLimitBytes ?? OUTPUT_LIMIT_BYTES;
  const stdoutLimit = options.stdoutLimitBytes ?? STDOUT_LIMIT_BYTES;
  let spools = 0;
  return {
    async checkout(repository, commit, timeoutMs) {
      const dir = mkdtempSync(join(options.temp, "canon-result-"));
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
    home: () => Promise.resolve(mkdtempSync(join(options.temp, "canon-home-"))),
    path: options.path,
    async run(request: CommandRequest): Promise<CommandOutcome> {
      const [program, ...args] = request.argv;
      const spool = request.keepOutput === true ? join(options.temp, `canon-output-${String(process.pid)}-${String(++spools)}.bin`) : undefined;
      const out = digestSink(spool);
      const input = request.input === undefined || typeof request.input === "string" ? request.input : spoolStream(request.input);
      try {
        const result = await runCommand(program ?? "", {
          args,
          cwd: request.cwd,
          input,
          env: request.env,
          inheritEnv: false,
          timeout: request.timeoutMs,
          maxOutputBytes: limit,
          maxStdoutBytes: stdoutLimit,
          onLimit: "stop",
          stdoutTo: out.sink,
        });
        const overLimit = result.stoppedAtLimit === true;
        const ended = result.error === undefined && result.outputError === undefined && !overLimit && result.timedOut !== true;
        return {
          exitCode: result.exitCode,
          output: out.digest(),
          ...(spool !== undefined && ended ? { kept: { spool } } : {}),
          stderr: result.stderr,
          timedOut: result.timedOut === true,
          overLimit,
          error: result.error,
          outputError: result.outputError,
        };
      } finally {
        // A check that ends before it reads all of its input leaves the file open.
        if (input !== undefined && typeof input !== "string") input.destroy();
      }
    },
    now: () => Date.now(),
  };
}
