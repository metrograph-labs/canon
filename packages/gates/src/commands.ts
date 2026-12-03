// The commands gate (roadmap C21): CI starts each command of the agent page with the limits of the smallest computer of
// its record, in a container. The gate fails when the memory limit or the time limit stops a command, or when a command
// fails. The machine of a contributor then knows what each command needs.
import { criticalPath } from "@mark1russell7/collections/graph";
import { isRecord } from "@mark1russell7/optional/read";
import { escapeMarkdown } from "@mark1russell7/text";
import { containerStart, type ChildExit, type ContainerOptions, type StartChild } from "@mark1russell7/rigor-bench/fresh";
import { isArgv } from "./verify.ts";

/** The folder of the command records, from the root of the repository. */
export const COMMAND_FOLDER = "ontology/command";

/** The bytes of one MiB. */
const MIB = 1024 * 1024;

/** The most bytes of the standard output or the standard error of one command. */
const MAX_OUTPUT = 16 * MIB;

/** One command record, as the gate reads it. */
export interface CommandRecord {
  readonly id: string;
  readonly summary: string;
  /** The program and its arguments, with no shell. */
  readonly argv: readonly string[];
  /** The memory of the smallest computer, in MiB. */
  readonly memoryMiB: number;
  /** The CPUs of the smallest computer. */
  readonly cpus: number;
  /** The time limit of the command, in seconds. */
  readonly limitSeconds: number;
  /** The value is true when the command needs the network. */
  readonly network: boolean;
  /** The ids of the commands that end before this command starts: its relations `depends-on`. */
  readonly after: readonly string[];
}

/** The error of a command record that the gate cannot read. */
export class CommandRecordError extends Error {
  readonly path: string;

  constructor(path: string, message: string) {
    super(`${path}: ${message}`);
    this.name = "CommandRecordError";
    this.path = path;
  }
}

/** This function gives an integer from `min` to `max`, or `undefined` for each other value. */
function integerIn(value: unknown, min: number, max: number): number | undefined {
  return Number.isInteger(value) && (value as number) >= min && (value as number) <= max ? (value as number) : undefined;
}

/**
 * This function reads the text of a command record file. It throws a `CommandRecordError` for a missing field or a field
 * of the wrong type. The ranges are the ranges of the kind `command` in `schema/grammar.json`.
 */
export function parseCommandRecord(text: string, path: string): CommandRecord {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new CommandRecordError(path, `the text is not JSON (${error instanceof Error ? error.message : String(error)}).`);
  }
  if (!isRecord(value) || value["kind"] !== "command" || typeof value["id"] !== "string") throw new CommandRecordError(path, "the file is not a record of kind command.");
  const attrs = value["attrs"];
  if (!isRecord(attrs)) throw new CommandRecordError(path, "the record has no attrs.");
  const fail = (field: string, what: string): never => {
    throw new CommandRecordError(path, `the field ${field} is not ${what}.`);
  };
  const summary = typeof attrs["summary"] === "string" && attrs["summary"].length > 0 ? attrs["summary"] : fail("summary", "a text");
  const argv = isArgv(attrs["argv"]) ? attrs["argv"] : fail("argv", "an argv");
  const memoryMiB = integerIn(attrs["memoryMiB"], 64, 16384) ?? fail("memoryMiB", "an integer from 64 to 16384");
  const cpus = integerIn(attrs["cpus"], 1, 4) ?? fail("cpus", "an integer from 1 to 4");
  const limitSeconds = integerIn(attrs["limitSeconds"], 1, 3000) ?? fail("limitSeconds", "an integer from 1 to 3000");
  const network = typeof attrs["network"] === "boolean" ? attrs["network"] : fail("network", "true or false");
  const edges = value["edges"] ?? [];
  if (!Array.isArray(edges)) fail("edges", "a list");
  const after = (edges as unknown[]).flatMap((edge) => (isRecord(edge) && edge["type"] === "depends-on" && typeof edge["to"] === "string" ? [edge["to"]] : []));
  return { id: value["id"], summary, argv, memoryMiB, cpus, limitSeconds, network, after };
}

/**
 * This function gives the commands in the order of their start. Each command comes after the commands that it depends
 * on. Else the input order stays. It throws an `Error` for two commands with one id, a dependency that is not a command, or a
 * cycle.
 */
export function commandOrder(records: readonly CommandRecord[]): readonly CommandRecord[] {
  const plan = criticalPath(records.map((record) => ({ id: record.id, duration: record.limitSeconds, after: record.after })));
  if (plan.kind === "duplicate") throw new Error(`Two command records have the id ${plan.task}.`);
  if (plan.kind === "missing") throw new Error(`The command ${plan.task} depends on ${plan.dependency}, which is not a command record.`);
  if (plan.kind === "cycle") throw new Error(`The commands depend on each other in a cycle: ${plan.cycle.join(" -> ")}.`);
  const byId = new Map(records.map((record) => [record.id, record]));
  return plan.order.map((id) => byId.get(id)!);
}

/** The folders of one run of the gate. Each folder is an absolute POSIX path. The container mounts each at the same path. */
export interface CommandHost {
  /** The image of each container, for example `node:26-bookworm-slim`. */
  readonly image: string;
  /** The root folder of the clone of canon. Each command starts in it. */
  readonly root: string;
  /** A new empty folder for the home of the commands. The caches of npm, Corepack and pnpm go in it. */
  readonly home: string;
  /** A new empty folder for the programs of the setup. Its folder `bin` is the first folder of `PATH`. */
  readonly tools: string;
}

/** This function gives the CPU set of the first `cpus` CPUs of the host, in the form of `--cpuset-cpus`. */
export function cpusetOf(cpus: number): string {
  return cpus === 1 ? "0" : `0-${cpus - 1}`;
}

/**
 * This function gives the container of one command. The container gets the memory of the record with no swap, and the
 * first CPUs of the host. A command with network false gets no network. The container mounts the folders of the host. A
 * command gets only the variables of this function. Corepack asks no question before a download.
 */
export function containerOf(record: Pick<CommandRecord, "memoryMiB" | "cpus" | "network">, host: CommandHost, start?: StartChild): ContainerOptions {
  return {
    image: host.image,
    memory: record.memoryMiB * MIB,
    swap: 0,
    cpuset: cpusetOf(record.cpus),
    network: record.network ? "bridge" : "none",
    mounts: [host.root, host.home, host.tools],
    env: {
      HOME: host.home,
      PATH: `${host.tools}/bin:/usr/local/bin:/usr/bin:/bin`,
      TZ: "UTC",
      LC_ALL: "C.UTF-8",
      COREPACK_ENABLE_DOWNLOAD_PROMPT: "0",
    },
    ...(start === undefined ? {} : { start }),
  };
}

/** The end of one command in the gate. */
export interface CommandVerdict {
  readonly id: string;
  readonly argv: readonly string[];
  readonly memoryMiB: number;
  readonly cpus: number;
  readonly limitSeconds: number;
  readonly network: boolean;
  /** `passed`, `failed`, or `skipped` when a command before it did not pass. */
  readonly state: "passed" | "failed" | "skipped";
  /** The reason of a failure or a skip, in one sentence. A pass has no reason. */
  readonly reason?: string;
  /** The time from the start of the container to its end, in seconds. A skip has no time. */
  readonly seconds?: number;
  /** The last lines of the standard error of a failed command, or of its standard output when the error is empty. */
  readonly tail?: string;
}

/** The count of the lines of the output of a failed command in its verdict. */
const TAIL_LINES = 40;

/** This function gives the lines of a text with no empty line at its start or its end. */
function linesOf(text: string): readonly string[] {
  const trimmed = text.trim();
  return trimmed === "" ? [] : trimmed.split(/\r?\n/);
}

/** This function gives the reason of a failure from the end of a container, or `undefined` for a pass. */
function failureOf(record: CommandRecord, exit: ChildExit, output: readonly string[]): string | undefined {
  if (exit.oomKilled === true) return `The memory limit of ${record.memoryMiB} MiB stopped the command.`;
  if (exit.timedOut === true) return `The command took more than ${record.limitSeconds} seconds.`;
  if (exit.error !== undefined) return `The command did not end: ${exit.error}.`;
  if (exit.code !== 0) return `The command ended with code ${String(exit.code)}${output.length === 0 ? "." : `: ${output[output.length - 1]!}`}`;
  return undefined;
}

/** This function gives the verdict of one command from the end of its container and its time in seconds. */
export function verdictOf(record: CommandRecord, exit: ChildExit, seconds: number): CommandVerdict {
  const base = { id: record.id, argv: record.argv, memoryMiB: record.memoryMiB, cpus: record.cpus, limitSeconds: record.limitSeconds, network: record.network, seconds };
  const errors = linesOf(exit.stderr);
  const output = errors.length === 0 ? linesOf(exit.stdout) : errors;
  const reason = failureOf(record, exit, output);
  if (reason === undefined) return { ...base, state: "passed" };
  return { ...base, state: "failed", reason, ...(output.length === 0 ? {} : { tail: output.slice(-TAIL_LINES).join("\n") }) };
}

/** One step of the setup before the commands: a command that is not a record, with its limits. */
export interface SetupStep {
  readonly argv: readonly string[];
  readonly memoryMiB: number;
  readonly cpus: number;
  readonly limitSeconds: number;
  readonly network: boolean;
}

/** The options of `runCommands`. */
export interface RunOptions {
  /** The steps before the first command, in order. A failed step stops the gate, and each command is a skip. */
  readonly setup?: readonly SetupStep[];
  /** This function starts each `docker` command. The default starts a process. A test gives its own. */
  readonly start?: StartChild;
  /** This function gives the time in milliseconds. The default is `performance.now`. */
  readonly now?: () => number;
}

/**
 * This function starts each command in its own container, in the order of `commandOrder`. A command starts only when
 * each command that it depends on passed. Else it is a skip. Each command gets the time limit of its record.
 */
export async function runCommands(records: readonly CommandRecord[], host: CommandHost, options: RunOptions = {}): Promise<{ readonly setup: readonly CommandVerdict[]; readonly commands: readonly CommandVerdict[] }> {
  const now = options.now ?? (() => performance.now());
  const run = async (record: CommandRecord): Promise<CommandVerdict> => {
    const start = containerStart(containerOf(record, host, options.start));
    const begin = now();
    const exit = await start(record.argv, { timeoutMs: record.limitSeconds * 1000, maxBuffer: MAX_OUTPUT, cwd: host.root });
    return verdictOf(record, exit, (now() - begin) / 1000);
  };
  const setup: CommandVerdict[] = [];
  for (const [index, step] of (options.setup ?? []).entries()) {
    setup.push(await run({ ...step, id: `setup.${index + 1}`, summary: "A step of the setup.", after: [] }));
    if (setup[setup.length - 1]!.state !== "passed") break;
  }
  const ready = setup.every((verdict) => verdict.state === "passed");
  const states = new Map<string, CommandVerdict["state"]>();
  const commands: CommandVerdict[] = [];
  for (const record of commandOrder(records)) {
    const blocker = ready ? record.after.find((id) => states.get(id) !== "passed") : "the setup";
    const verdict: CommandVerdict =
      blocker === undefined
        ? await run(record)
        : { id: record.id, argv: record.argv, memoryMiB: record.memoryMiB, cpus: record.cpus, limitSeconds: record.limitSeconds, network: record.network, state: "skipped", reason: `The command did not start, because ${blocker} did not pass.` };
    states.set(record.id, verdict.state);
    commands.push(verdict);
  }
  return { setup, commands };
}

/** This function gives the report of the gate as Markdown: a table with one row for each step and each command. */
export function reportOfCommands(result: { readonly setup: readonly CommandVerdict[]; readonly commands: readonly CommandVerdict[] }): string {
  const rows = [...result.setup, ...result.commands].map((verdict) =>
    [
      verdict.id,
      verdict.argv.join(" "),
      `${verdict.memoryMiB} MiB`,
      String(verdict.cpus),
      verdict.network ? "yes" : "no",
      `${verdict.limitSeconds} s`,
      verdict.seconds === undefined ? "" : `${verdict.seconds.toFixed(1)} s`,
      verdict.state + (verdict.reason === undefined ? "" : `: ${verdict.reason}`),
    ]
      .map(escapeMarkdown)
      .join(" | "),
  );
  const passed = result.commands.filter((verdict) => verdict.state === "passed").length;
  return [
    `${passed} of ${result.commands.length} commands passed with the limits of their records.`,
    "",
    "| Command | Argv | Memory | CPUs | Network | Limit | Time | Result |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...rows.map((row) => `| ${row} |`),
    "",
  ].join("\n");
}
