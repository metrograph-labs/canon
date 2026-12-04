// The commands gate (roadmap C21): CI starts each command of the agent page with the limits of the smallest computer of
// its record, in a container. The gate fails when the memory limit or the time limit stops a command, or when a command
// fails. The machine of a contributor then knows what each command needs.
import { toMap } from "@mark1russell7/collections";
import { criticalPath } from "@mark1russell7/collections/graph";
import { isRecord } from "@mark1russell7/optional/read";
import { escapeMarkdown } from "@mark1russell7/text";
import { containerStart, limitStopOf, type ChildExit, type ContainerOptions, type LimitStop, type StartChild } from "@mark1russell7/rigor-bench/fresh";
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
  /** The text on the standard input of the command. The input then ends. With no input, the command reads the end at once. */
  readonly input?: string;
  /** A text that the standard output of the command contains. The gate fails a command whose output does not contain it. */
  readonly outputContains?: string;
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
  const input = attrs["input"] === undefined || typeof attrs["input"] === "string" ? attrs["input"] : fail("input", "a text");
  const outputContains = attrs["outputContains"] === undefined || (typeof attrs["outputContains"] === "string" && attrs["outputContains"].length > 0) ? attrs["outputContains"] : fail("outputContains", "a text that is not empty");
  const edges = value["edges"] ?? [];
  if (!Array.isArray(edges)) fail("edges", "a list");
  const after = (edges as unknown[]).flatMap((edge) => (isRecord(edge) && edge["type"] === "depends-on" && typeof edge["to"] === "string" ? [edge["to"]] : []));
  return { id: value["id"], summary, argv, memoryMiB, cpus, limitSeconds, network, after, ...(input === undefined ? {} : { input }), ...(outputContains === undefined ? {} : { outputContains }) };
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
  const byId = toMap(records, (record) => record.id);
  return plan.order.map((id) => byId.get(id));
}

/**
 * This function gives the records with the memory limits of `limits`, in MiB by the id of a command. The check runs of a
 * lower limit use it. It throws an `Error` for an id with no record and for a limit out of the range of a record.
 */
export function withMemoryLimits(records: readonly CommandRecord[], limits: Readonly<Record<string, unknown>>): readonly CommandRecord[] {
  const ids = new Set(records.map((record) => record.id));
  for (const [id, memoryMiB] of Object.entries(limits)) {
    if (!ids.has(id)) throw new Error(`The limits name ${id}, which is not a command record.`);
    if (integerIn(memoryMiB, 64, 16384) === undefined) throw new Error(`The limit of ${id} is not an integer from 64 to 16384.`);
  }
  return records.map((record) => {
    const memoryMiB = limits[record.id];
    return typeof memoryMiB === "number" ? { ...record, memoryMiB } : record;
  });
}

/** The folders of one run of the gate. Each folder is an absolute POSIX path. The container mounts each at the same path. */
export interface CommandHost {
  /** The image of each container, for example `node:26-bookworm-slim`. */
  readonly image: string;
  /** The root folder of the clone of canon. Each command starts in it. */
  readonly root: string;
  /** A new empty folder for the home of the commands. The caches of npm, Corepack and pnpm go in it. */
  readonly home: string;
  /**
   * A new empty folder for the programs that a command installs with `npm install --global`. Its folder `bin` is the
   * first folder of `PATH`, so `corepack enable` puts its programs there.
   */
  readonly tools: string;
}

/** This function gives the CPU set of the first `cpus` CPUs of the host, in the form of `--cpuset-cpus`. */
export function cpusetOf(cpus: number): string {
  return cpus === 1 ? "0" : `0-${cpus - 1}`;
}

/**
 * The interval of the samples of the working set of each container, in milliseconds (roadmap C62). The peak of a cgroup
 * counts the page cache, and the working set does not.
 */
export const WORKING_SET_SAMPLE_MS = 100;

/**
 * This function gives the container of one command. The container gets the memory of the record with no swap, and the
 * first CPUs of the host. A command with network false gets no network. The container mounts the folders of the host.
 * The option `peak` gives the memory peak of the cgroup of the container at the end of the command. The option
 * `sampleMs` gives the largest sample of its working set: `memory.current` minus the inactive page cache.
 *
 * A command gets only the variables of this function. The global folder of npm is the folder `tools`, so a global
 * install stays for the next containers. Corepack asks no question before a download.
 */
export function containerOf(record: Pick<CommandRecord, "memoryMiB" | "cpus" | "network">, host: CommandHost, start?: StartChild): ContainerOptions {
  return {
    image: host.image,
    memory: record.memoryMiB * MIB,
    swap: 0,
    cpuset: cpusetOf(record.cpus),
    network: record.network ? "bridge" : "none",
    peak: true,
    sampleMs: WORKING_SET_SAMPLE_MS,
    mounts: [host.root, host.home, host.tools],
    env: {
      HOME: host.home,
      PATH: `${host.tools}/bin:/usr/local/bin:/usr/bin:/bin`,
      TZ: "UTC",
      LC_ALL: "C.UTF-8",
      NPM_CONFIG_PREFIX: host.tools,
      COREPACK_ENABLE_DOWNLOAD_PROMPT: "0",
    },
    ...(start === undefined ? {} : { start }),
  };
}

/**
 * The limit that stopped a command. `memory`: the memory limit of its container, or the heap limit of V8, which V8 sets
 * from the memory of the container. `time`: the time limit of its record.
 */
export type CommandStop = "memory" | "time";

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
  /** The limit that stopped a failed command. A failure for a different reason has none. */
  readonly stop?: CommandStop;
  /** The time from the start of the container to its end, in seconds. A skip has no time. */
  readonly seconds?: number;
  /**
   * The memory peak of the cgroup of the container, in bytes. It counts the page cache of the files of the command. A
   * skip has no peak, and a container whose shell did not read the cgroup has none.
   */
  readonly peakBytes?: number;
  /**
   * The largest sample of the working set of the container, in bytes: its memory with no inactive page cache. A skip
   * has no working set, and a container whose shell did not read the cgroup has none.
   */
  readonly workingSetBytes?: number;
  /** The last lines of the standard output and of the standard error of a failed command, each with a label. */
  readonly tail?: string;
}

/** The count of the last lines of each stream of a failed command in its verdict. */
const TAIL_LINES = 40;

/** The most characters of the tail of one stream. A longer tail keeps its end. */
const TAIL_CHARACTERS = 8192;

/** This function gives the last lines of a text with no empty line at its start or its end, or `undefined` for no text. */
function tailOf(text: string): string | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return undefined;
  const tail = trimmed.split(/\r?\n/).slice(-TAIL_LINES).join("\n");
  return tail.length <= TAIL_CHARACTERS ? tail : tail.slice(-TAIL_CHARACTERS);
}

/** This function gives the reason of a failure from the end of a container and its stop, or `undefined` for a pass. */
function failureOf(record: CommandRecord, exit: ChildExit, stop: LimitStop | undefined): string | undefined {
  if (stop === "time") return `The command took more than ${record.limitSeconds} seconds.`;
  if (stop === "memory") return `The memory limit of ${record.memoryMiB} MiB stopped the command.`;
  if (stop === "heap") return `V8 stopped the command at its heap limit, which comes from the memory limit of ${record.memoryMiB} MiB.`;
  if (exit.error !== undefined) return `The command did not end: ${exit.error}.`;
  if (exit.code !== 0) return `The command ended with code ${String(exit.code)}.`;
  if (record.outputContains !== undefined && !exit.stdout.includes(record.outputContains)) return `The standard output does not contain the text ${JSON.stringify(record.outputContains)}.`;
  return undefined;
}

/**
 * This function gives the verdict of one command from the end of its container and its time in seconds. The tail of a
 * failure has the two streams. A tool can write its findings to standard output and only its exit to standard error, as
 * `pnpm` does.
 */
export function verdictOf(record: CommandRecord, exit: ChildExit, seconds: number): CommandVerdict {
  const base = {
    id: record.id,
    argv: record.argv,
    memoryMiB: record.memoryMiB,
    cpus: record.cpus,
    limitSeconds: record.limitSeconds,
    network: record.network,
    seconds,
    ...(exit.cgroupPeak === undefined ? {} : { peakBytes: exit.cgroupPeak }),
    ...(exit.cgroupWorkingSet === undefined ? {} : { workingSetBytes: exit.cgroupWorkingSet }),
  };
  const limit = limitStopOf(exit);
  const reason = failureOf(record, exit, limit);
  if (reason === undefined) return { ...base, state: "passed" };
  // A heap stop is a memory stop: V8 sets its heap limit from the memory of the container.
  const stop: CommandStop | undefined = limit === undefined ? undefined : limit === "time" ? "time" : "memory";
  const parts = [
    ["Standard output", tailOf(exit.stdout)],
    ["Standard error", tailOf(exit.stderr)],
  ].flatMap(([label, tail]) => (tail === undefined ? [] : [`${label}:\n${tail}`]));
  return { ...base, state: "failed", reason, ...(stop === undefined ? {} : { stop }), ...(parts.length === 0 ? {} : { tail: parts.join("\n\n") }) };
}

/** The options of `runCommands`. */
export interface RunOptions {
  /** This function starts each `docker` command. The default starts a process. A test gives its own. */
  readonly start?: StartChild;
  /** This function gives the time in milliseconds. The default is `performance.now`. */
  readonly now?: () => number;
}

/**
 * This function starts each command in its own container, in the order of `commandOrder`. A command starts only when
 * each command that it depends on passed. Else it is a skip. Each command gets the time limit of its record. A command
 * with an `input` reads it on its standard input, and then reads the end of the input.
 */
export async function runCommands(records: readonly CommandRecord[], host: CommandHost, options: RunOptions = {}): Promise<readonly CommandVerdict[]> {
  const now = options.now ?? (() => performance.now());
  const run = async (record: CommandRecord): Promise<CommandVerdict> => {
    const start = containerStart(containerOf(record, host, options.start));
    const begin = now();
    const exit = await start(record.argv, { timeoutMs: record.limitSeconds * 1000, maxBuffer: MAX_OUTPUT, cwd: host.root, ...(record.input === undefined ? {} : { input: record.input }) });
    return verdictOf(record, exit, (now() - begin) / 1000);
  };
  const states = new Map<string, CommandVerdict["state"]>();
  const commands: CommandVerdict[] = [];
  for (const record of commandOrder(records)) {
    const blocker = record.after.find((id) => states.get(id) !== "passed");
    const verdict: CommandVerdict =
      blocker === undefined
        ? await run(record)
        : { id: record.id, argv: record.argv, memoryMiB: record.memoryMiB, cpus: record.cpus, limitSeconds: record.limitSeconds, network: record.network, state: "skipped", reason: `The command did not start, because ${blocker} did not pass.` };
    states.set(record.id, verdict.state);
    commands.push(verdict);
  }
  return commands;
}

/** This function gives a code block of Markdown with a fence that is longer than each run of backticks in the text. */
function codeBlock(text: string): string {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((match) => match[0].length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}text\n${text}\n${fence}`;
}

/**
 * This function gives the report of the gate as Markdown. The report has a table with one row for each command, with
 * the memory peak and the working set of its container. Then the tail of each failed command comes in a block that opens on a click.
 */
export function reportOfCommands(verdicts: readonly CommandVerdict[]): string {
  const rows = verdicts.map((verdict) =>
    [
      verdict.id,
      verdict.argv.join(" "),
      `${verdict.memoryMiB} MiB`,
      verdict.peakBytes === undefined ? "" : `${(verdict.peakBytes / MIB).toFixed(1)} MiB`,
      verdict.workingSetBytes === undefined ? "" : `${(verdict.workingSetBytes / MIB).toFixed(1)} MiB`,
      String(verdict.cpus),
      verdict.network ? "yes" : "no",
      `${verdict.limitSeconds} s`,
      verdict.seconds === undefined ? "" : `${verdict.seconds.toFixed(1)} s`,
      verdict.state + (verdict.reason === undefined ? "" : `: ${verdict.reason}`),
    ]
      .map(escapeMarkdown)
      .join(" | "),
  );
  const passed = verdicts.filter((verdict) => verdict.state === "passed").length;
  const tails = verdicts.flatMap((verdict) =>
    verdict.state === "failed" && verdict.tail !== undefined
      ? [`<details><summary>The output of ${escapeMarkdown(verdict.id)}</summary>`, "", codeBlock(verdict.tail), "", "</details>", ""]
      : [],
  );
  return [
    `${passed} of ${verdicts.length} commands passed with the limits of their records.`,
    "",
    "| Command | Argv | Memory | Peak | Working set | CPUs | Network | Limit | Time | Result |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...rows.map((row) => `| ${row} |`),
    "",
    ...tails,
  ].join("\n");
}
