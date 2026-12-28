// The verify gate: CI runs each result record again and compares the hash of its output (roadmap C15). The check
// command of a record then examines the output again (roadmap C16).
// The core is pure: the checkout, the start of each command and the clock come from the caller.
import { isRecord } from "@mark1russell7/optional/read";
import { canonicalJson } from "@mark1russell7/rigor-generators";

/** The folder of the result records, relative to the root of the repository. */
export const RESULT_FOLDER = "ontology/result";

/** The runtimes that the gate gives to a run. The workflow of the gate sets up each one. */
export const RUNTIMES: readonly string[] = ["node-26"];

/** The fields of a result record that the gate uses. The ontology check examines the full record. */
export interface ResultRecord {
  readonly id: string;
  readonly repository: string;
  readonly commit: string;
  readonly runtime: string;
  readonly setup: readonly (readonly string[])[];
  readonly run: readonly string[];
  /** The input as canonical JSON, or `undefined` for an empty standard input. */
  readonly input: string | undefined;
  readonly seed: string | undefined;
  readonly limitSeconds: number;
  readonly output: { readonly sha256: string; readonly bytes: number };
  /** The command that examines the output again, with the output on its standard input, or `undefined`. */
  readonly check?: readonly string[] | undefined;
  /** The published output of a long run, or `undefined`. The gate reads it and does not start the run. */
  readonly certificate?: Certificate | undefined;
}

/** The published output of a long run (roadmap C50). The runner of the contributor did the run. */
export interface Certificate {
  /** A file of a release of the repository of the code. */
  readonly url: string;
  /** The time of the run on the runner of the contributor. */
  readonly searchSeconds: number;
}

/** The hash and the size of the standard output of one command. */
export interface OutputDigest {
  readonly sha256: string;
  readonly bytes: number;
}

/** An output that the runner keeps. A later command can get it again as its standard input. */
export interface KeptOutput {
  /** The place of the output for the runner, for example the path of a file. */
  readonly spool: string;
  /**
   * The largest count of the first bytes that the command gets. The text ends after its last full line. A text with no
   * line end in these bytes ends at this count. With no value, the command gets the full output.
   */
  readonly firstBytes?: number | undefined;
}

/** The outcome of one command. */
export interface CommandOutcome {
  readonly exitCode: number;
  /** The hash and the size of standard output. The runner reads the output as a stream and keeps no copy in memory. */
  readonly output: OutputDigest;
  /** The kept output, when the request has `keepOutput` and the command ended. */
  readonly kept?: KeptOutput | undefined;
  /** The end of standard error, for the report. */
  readonly stderr: string;
  readonly timedOut: boolean;
  /** This field is `true` when an output stream passed the limit of the runner. The runner then stopped the command at once. */
  readonly overLimit: boolean;
  /** The error that kept the program from starting. */
  readonly error?: string | undefined;
  /** The error that kept the runner from reading or keeping the output, for example a full disk. */
  readonly outputError?: string | undefined;
}

/** The start of one command with no shell. */
export interface CommandRequest {
  readonly argv: readonly string[];
  readonly cwd: string;
  /** The standard input: a text as UTF-8, a kept output that the runner reads as a stream, or `undefined` for an empty input. */
  readonly input: string | KeptOutput | undefined;
  /** When this field is `true`, the runner keeps the output, and the outcome gives it in `kept`. */
  readonly keepOutput?: boolean | undefined;
  readonly env: Readonly<Record<string, string>>;
  readonly timeoutMs: number;
}

/** The effects of the gate. The entry of CI gives real ones, and the tests give fakes. */
export interface Runner {
  /** This function gives a new folder with the code of `repository` at `commit`, or throws. */
  checkout(repository: string, commit: string, timeoutMs: number): Promise<string>;
  /** This function gives a new empty folder, the `HOME` of the commands of one result, or throws. */
  home(): Promise<string>;
  /** The value of `PATH` of the host. The commands find their programs in it. */
  readonly path: string;
  /**
   * This function starts one command. Its environment is exactly `env`, with no other variable of the host. When an output
   * stream passes the limit of the runner, the runner stops the command at once.
   */
  run(request: CommandRequest): Promise<CommandOutcome>;
  /** The time in milliseconds. */
  now(): number;
}

/** The verdict of the gate for one result. */
export interface ResultVerdict {
  readonly id: string;
  /**
   * `verified`: the output has the hash and the size of the record, and the check command passes and refuses the first
   * half of the output. `differs`: the output has another hash or size. `failed`: the checkout, the setup, the run or the
   * check failed, or the check accepts half of the output. `timed-out`: a command passed the time limit.
   */
  readonly verdict: "verified" | "differs" | "failed" | "timed-out";
  /** One sentence for the report. */
  readonly detail: string;
  /** The hash and the size of the output of this run, when the run ended with code 0. */
  readonly got?: { readonly sha256: string; readonly bytes: number } | undefined;
  /** The time of the gate for a result with a certificate, against the time of its run. */
  readonly cost?: { readonly gateSeconds: number; readonly searchSeconds: number } | undefined;
}

/** This error tells that a file is not a result record that the gate can run. */
export class ResultRecordError extends Error {
  readonly path: string;

  constructor(path: string, message: string) {
    super(`${path}: ${message}`);
    this.name = "ResultRecordError";
    this.path = path;
  }
}

/** This function tells if a value is a program and its arguments: a list of one or more texts. */
export function isArgv(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.every((part) => typeof part === "string");
}

/**
 * This function reads the text of a result record file. It throws a `ResultRecordError` for a missing field or a field
 * of the wrong type. It also throws for a runtime that the gate does not give.
 */
export function parseResultRecord(text: string, path: string): ResultRecord {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new ResultRecordError(path, `the text is not JSON (${error instanceof Error ? error.message : String(error)}).`);
  }
  if (!isRecord(value) || value["kind"] !== "result" || typeof value["id"] !== "string") throw new ResultRecordError(path, "the file is not a record of kind result.");
  const attrs = value["attrs"];
  if (!isRecord(attrs)) throw new ResultRecordError(path, "the record has no attrs.");
  const fail = (field: string, what: string): never => {
    throw new ResultRecordError(path, `the field ${field} is not ${what}.`);
  };
  const repository = typeof attrs["repository"] === "string" && /^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9._-]+$/.test(attrs["repository"]) ? attrs["repository"] : fail("repository", "owner/name");
  const commit = typeof attrs["commit"] === "string" && /^[0-9a-f]{40}$/.test(attrs["commit"]) ? attrs["commit"] : fail("commit", "a full commit id");
  const runtime = typeof attrs["runtime"] === "string" && RUNTIMES.includes(attrs["runtime"]) ? attrs["runtime"] : fail("runtime", `one of ${RUNTIMES.join(", ")}`);
  const setupValue = attrs["setup"] ?? [];
  const setup = Array.isArray(setupValue) && setupValue.every(isArgv) ? setupValue : fail("setup", "a list of argv");
  const run = isArgv(attrs["run"]) ? attrs["run"] : fail("run", "an argv");
  const seedValue = attrs["seed"];
  const seed = seedValue === undefined ? undefined : typeof seedValue === "string" && seedValue.length > 0 ? seedValue : fail("seed", "a text");
  const limit = attrs["limitSeconds"];
  const limitSeconds = Number.isInteger(limit) && (limit as number) >= 1 && (limit as number) <= 3000 ? (limit as number) : fail("limitSeconds", "an integer from 1 to 3000");
  const output = attrs["output"];
  const sha256 = isRecord(output) && typeof output["sha256"] === "string" && /^[0-9a-f]{64}$/.test(output["sha256"]) ? output["sha256"] : fail("output.sha256", "64 lowercase hex characters");
  const bytesValue = isRecord(output) ? output["bytes"] : undefined;
  const bytes = Number.isInteger(bytesValue) && (bytesValue as number) >= 0 ? (bytesValue as number) : fail("output.bytes", "a count of bytes");
  const input = "input" in attrs ? canonicalJson(attrs["input"]) : undefined;
  const checkValue = attrs["check"];
  const check = checkValue === undefined ? undefined : isArgv(checkValue) ? checkValue : fail("check", "an argv");
  const certificate = "certificate" in attrs ? (certificateOf(attrs["certificate"], repository) ?? fail("certificate", `a release file of ${repository} with its searchSeconds`)) : undefined;
  // The gate does not start the run of a certificate, so only the check command examines the claim.
  if (certificate !== undefined && check === undefined) throw new ResultRecordError(path, "the record has a certificate and no check command.");
  return { id: value["id"], repository, commit, runtime, setup, run, input, seed, limitSeconds, output: { sha256, bytes }, ...(check === undefined ? {} : { check }), ...(certificate === undefined ? {} : { certificate }) };
}

/** This function reads a certificate. It gives `undefined` when the file is not in a release of `repository`. */
function certificateOf(value: unknown, repository: string): Certificate | undefined {
  if (!isRecord(value)) return undefined;
  const { url, searchSeconds } = value;
  if (typeof url !== "string" || typeof searchSeconds !== "number" || !(searchSeconds >= 0)) return undefined;
  const start = `https://github.com/${repository}/releases/download/`;
  const inRelease = url.toLowerCase().startsWith(start.toLowerCase()) && /^[\w.~+-]+\/[\w.~+-]+$/.test(url.slice(start.length)) && !url.includes("..");
  return inRelease ? { url, searchSeconds } : undefined;
}

/**
 * This function gives the command that reads a certificate. It writes the bytes of the file to standard output. Then the
 * runner hashes them and keeps them as it does with the output of a run. Each step of the transfer uses HTTPS.
 */
export function certificateArgv(url: string): readonly string[] {
  return ["curl", "--disable", "--fail", "--silent", "--show-error", "--location", "--proto", "=https", "--proto-redir", "=https", "--retry", "3", url];
}

/**
 * This function gives the environment of each command of a result. The environment has the `PATH` of the host, a new
 * empty `HOME`, a fixed time zone and locale, and the seed. A command gets no other variable of the host. So a setup
 * can install packages, and the output does not depend on the variables of the runner.
 */
export function runEnvironment(record: ResultRecord, host: { readonly path: string; readonly home: string }): Record<string, string> {
  return { ...(record.seed === undefined ? {} : { CANON_SEED: record.seed }), HOME: host.home, LC_ALL: "C", PATH: host.path, TZ: "UTC" };
}

function words(argv: readonly string[]): string {
  return argv.map((part) => (/^[\w./:=@+-]+$/.test(part) ? part : JSON.stringify(part))).join(" ");
}

/** A frame of a stack: Node and Java start it with "at", and Python starts it with "File". */
const STACK_FRAME = /^(at |File "|\.\.\. \d+ more)/;
/** A line that names an error: an error of JavaScript, Python or Java, an error of a compiler, or a panic of Rust. */
const ERROR_LINE = /\w*(Error|Exception)\b|\berror\b|\bpanicked\b/i;
/** The last line of Node after an error that nobody catches: it names the version, not the error. */
const NODE_VERSION = /^Node\.js v\d/;

/**
 * This function gives the line of standard error that tells why a command failed. It is the last line that names an
 * error and is not a frame of a stack. With no such line, it is the last line. The function does not give the version line of Node.
 */
export function errorLine(text: string): string {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== "" && !NODE_VERSION.test(line));
  let line = lines[lines.length - 1] ?? "";
  for (let index = lines.length - 1; index >= 0; index--) {
    const candidate = lines[index] ?? "";
    if (!STACK_FRAME.test(candidate) && ERROR_LINE.test(candidate)) {
      line = candidate;
      break;
    }
  }
  return line.length > 200 ? `${line.slice(0, 200)}...` : line;
}

/**
 * This function gives the sentence of a command that did not end well, or `undefined` for a command that ended with
 * the code 0. The order is the time limit, the output limit, the start, the output and the exit code.
 */
function failureOf(outcome: CommandOutcome, what: string, limitSeconds: number): Pick<ResultVerdict, "verdict" | "detail"> | undefined {
  if (outcome.timedOut) return { verdict: "timed-out", detail: `${what} passed the time limit of ${String(limitSeconds)} s.` };
  if (outcome.overLimit) return { verdict: "failed", detail: `${what} wrote more than the output limit of the gate. The gate stopped it at once.` };
  if (outcome.error !== undefined) return { verdict: "failed", detail: `${what} did not start: ${outcome.error}` };
  if (outcome.outputError !== undefined) return { verdict: "failed", detail: `The gate did not keep the output of ${lowerFirst(what)}: ${outcome.outputError}` };
  if (outcome.exitCode !== 0) return { verdict: "failed", detail: `${what} ended with code ${String(outcome.exitCode)}: ${errorLine(outcome.stderr)}` };
  return undefined;
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/**
 * This function starts one result again. It checks out the code, and starts each setup command and then the run in the
 * time limit of the record. Then it compares the hash and the size of the output with the record. When they agree and
 * the record has a check command, the check gets the kept output on its standard input. It gets the time that is left.
 * The result is verified only when the check gives the exit code 0.
 *
 * Then the check gets the first half of the output, and it must refuse it. A check that accepts each input proves no
 * claim. A check that accepts half of a ledger does not examine the full range of the scope. The half has only full
 * lines, so a check that reads each line and not the last value accepts it.
 *
 * For a record with a certificate, the gate does not start the run. It reads the published output, compares its hash and
 * starts only the check. Thus the search uses the runner of the contributor, and the gate uses the time of the check.
 *
 * No step holds a whole output in memory. The runner hashes each output as a stream.
 */
export async function verifyResult(record: ResultRecord, runner: Runner): Promise<ResultVerdict> {
  const start = runner.now();
  const verdict = await verdictOf(record, runner);
  if (record.certificate === undefined) return verdict;
  return { ...verdict, cost: { gateSeconds: (runner.now() - start) / 1000, searchSeconds: record.certificate.searchSeconds } };
}

/** This function does the steps of `verifyResult`, and gives the verdict with no cost. */
async function verdictOf(record: ResultRecord, runner: Runner): Promise<ResultVerdict> {
  const id = record.id;
  const end = runner.now() + record.limitSeconds * 1000;
  const left = (): number => Math.max(0, end - runner.now());
  let cwd: string;
  try {
    cwd = await runner.checkout(record.repository, record.commit, left());
  } catch (error) {
    return { id, verdict: "failed", detail: `The checkout of ${record.repository} at ${record.commit} failed: ${error instanceof Error ? error.message : String(error)}` };
  }
  let home: string;
  try {
    home = await runner.home();
  } catch (error) {
    return { id, verdict: "failed", detail: `The gate did not make a new HOME folder: ${error instanceof Error ? error.message : String(error)}` };
  }
  const env = runEnvironment(record, { path: runner.path, home });
  const keepOutput = record.check !== undefined;
  const steps: { readonly argv: readonly string[]; readonly input: string | undefined; readonly keepOutput: boolean; readonly what: string }[] = [
    ...record.setup.map((argv, index) => ({ argv, input: undefined, keepOutput: false, what: `The setup command ${String(index + 1)} (${words(argv)})` })),
    record.certificate === undefined
      ? { argv: record.run, input: record.input, keepOutput, what: `The run (${words(record.run)})` }
      : { argv: certificateArgv(record.certificate.url), input: undefined, keepOutput, what: `The read of the certificate ${record.certificate.url}` },
  ];
  let outcome: CommandOutcome | undefined;
  for (const step of steps) {
    const timeoutMs = left();
    if (timeoutMs <= 0) return { id, verdict: "timed-out", detail: `${step.what} did not start: the time limit of ${String(record.limitSeconds)} s ended.` };
    outcome = await runner.run({ argv: step.argv, cwd, input: step.input, keepOutput: step.keepOutput, env, timeoutMs });
    const failure = failureOf(outcome, step.what, record.limitSeconds);
    if (failure !== undefined) return { id, ...failure };
  }
  // The loop always ends with the run, so the outcome is the outcome of the run.
  const run = outcome as CommandOutcome;
  const got = { sha256: run.output.sha256, bytes: run.output.bytes };
  if (got.sha256 === record.output.sha256 && got.bytes === record.output.bytes) {
    const same = `The ${record.certificate === undefined ? "output" : "certificate"} has the hash of the record (${String(got.bytes)} bytes)`;
    if (record.check === undefined) return { id, verdict: "verified", detail: `${same}.`, got };
    const what = `The check (${words(record.check)})`;
    const timeoutMs = left();
    if (timeoutMs <= 0) return { id, verdict: "timed-out", detail: `${same}, but ${lowerFirst(what)} did not start: the time limit of ${String(record.limitSeconds)} s ended.`, got };
    if (run.kept === undefined) return { id, verdict: "failed", detail: `${same}, but the runner did not keep the output for ${lowerFirst(what)}.`, got };
    const check = await runner.run({ argv: record.check, cwd, input: run.kept, env, timeoutMs });
    const failure = failureOf(check, what, record.limitSeconds);
    if (failure !== undefined) return { id, verdict: failure.verdict, detail: `${same}, but ${lowerFirst(failure.detail)}`, got };
    // An empty output has no half that differs from it
    if (got.bytes === 0) return { id, verdict: "verified", detail: `${same}, and ${lowerFirst(what)} passes.`, got };
    const weak = await halfProblem(record, run.kept, { runner, cwd, env, timeoutMs: left(), what });
    if (weak !== undefined) return { id, verdict: weak.verdict, detail: `${same}, but ${lowerFirst(weak.detail)}`, got };
    return { id, verdict: "verified", detail: `${same}, and ${lowerFirst(what)} passes and refuses half of it.`, got };
  }
  return {
    id,
    verdict: "differs",
    detail: `The output has the hash ${got.sha256} and ${String(got.bytes)} bytes. The record has ${record.output.sha256} and ${String(record.output.bytes)} bytes.`,
    got,
  };
}

/** The parts of the start of a check on half of an output. */
interface HalfCheck {
  readonly runner: Runner;
  readonly cwd: string;
  readonly env: Readonly<Record<string, string>>;
  readonly timeoutMs: number;
  /** The name of the check for a sentence. */
  readonly what: string;
}

/**
 * This function gives the check of a record the first half of the output, and gives a problem when the check accepts it.
 * An exit code that is not 0 is the correct answer. A check that did not start or passed a limit gives no answer, so it
 * is a problem too.
 */
async function halfProblem(record: ResultRecord, kept: KeptOutput, half: HalfCheck): Promise<Pick<ResultVerdict, "verdict" | "detail"> | undefined> {
  const what = `${half.what} on half of the output`;
  if (half.timeoutMs <= 0) return { verdict: "timed-out", detail: `${what} did not start: the time limit of ${String(record.limitSeconds)} s ended.` };
  const firstBytes = Math.floor(record.output.bytes / 2);
  const outcome = await half.runner.run({ argv: record.check ?? [], cwd: half.cwd, input: { ...kept, firstBytes }, env: half.env, timeoutMs: half.timeoutMs });
  if (outcome.exitCode === 0 && !outcome.timedOut && !outcome.overLimit && outcome.error === undefined) {
    return { verdict: "failed", detail: `${half.what} also accepts the first half of it, so the check does not prove the claim.` };
  }
  return failureOf({ ...outcome, exitCode: 0 }, what, record.limitSeconds);
}

/** This function gives the sentence of the cost of a result with a certificate, or an empty text. */
function costText(verdict: ResultVerdict): string {
  if (verdict.cost === undefined) return "";
  const { gateSeconds, searchSeconds } = verdict.cost;
  return ` The gate took ${gateSeconds.toFixed(1)} s, and the run took ${searchSeconds.toFixed(1)} s on the runner of the contributor.`;
}

/** This function gives the report of the gate as Markdown: one line for each result, and a total. */
export function reportOfResults(verdicts: readonly ResultVerdict[]): string {
  if (verdicts.length === 0) return "Verify gate: this change has no result record to run.";
  const verified = verdicts.filter((v) => v.verdict === "verified").length;
  const lines = verdicts.map((v) => `- ${v.verdict === "verified" ? "verified" : `**${v.verdict}**`}: \`${v.id}\`. ${v.detail}${costText(v)}`);
  return [`Verify gate: ${String(verified)} of ${String(verdicts.length)} results give the hash of their record.`, "", ...lines].join("\n");
}
