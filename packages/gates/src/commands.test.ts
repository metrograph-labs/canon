import { readdirSync, readFileSync } from "node:fs";
import { SAMPLE_SCRIPT, type ChildExit, type StartChild } from "@mark1russell7/rigor-bench/fresh";
import { describe, expect, it } from "vitest";
import { COMMAND_FOLDER, commandOrder, CommandRecordError, containerOf, cpusetOf, parseCommandRecord, reportOfCommands, runCommands, verdictOf, withMemoryLimits, WORKING_SET_SAMPLE_MS, type CommandHost, type CommandRecord } from "./commands.ts";

const ROOT = new URL("../../../", import.meta.url);
const HOST: CommandHost = { image: "node:test", root: "/work/canon", home: "/work/home", tools: "/work/tools" };

/** This function gives the command records of the repository. */
function records(): CommandRecord[] {
  const folder = new URL(`${COMMAND_FOLDER}/`, ROOT);
  return readdirSync(folder)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => parseCommandRecord(readFileSync(new URL(name, folder), "utf8"), name));
}

/** This function gives a command record with made-up values. */
function command(id: string, more: Partial<CommandRecord> = {}): CommandRecord {
  return { id, summary: "A made-up command.", argv: ["pnpm", id], memoryMiB: 512, cpus: 2, limitSeconds: 60, network: false, after: [], ...more };
}

/** This function gives the text of a record file with made-up values and the changed attributes `attrs`. */
function recordText(attrs: Record<string, unknown> = {}, more: Record<string, unknown> = {}): string {
  return JSON.stringify({ id: "command.made-up", kind: "command", attrs: { summary: "A made-up command.", argv: ["pnpm", "made-up"], memoryMiB: 512, cpus: 2, limitSeconds: 60, network: false, ...attrs }, ...more });
}

const PASS: ChildExit = { stdout: "", stderr: "", code: 0 };
const MIB = 1024 * 1024;

/** This function gives the answer of the MCP server to the request initialize. Each other argv gets a pass with no output. */
const serverAnswer = (argv: readonly string[]): ChildExit => (argv.includes("@mark1russell7/canon-mcp") ? { ...PASS, stdout: '{"result":{"serverInfo":{"name":"canon","version":"0.1.5"}},"jsonrpc":"2.0","id":1}\n' } : PASS);

/**
 * The end of a fake `docker run`. `oom` is the field `OOMKilled` of Docker. `cgroup` is the line of the shell in the
 * container: the peak, the count `oom_kill` and the working set. A sampler with no sample gives an empty working set.
 */
type FakeEnd = ChildExit & { readonly oom?: boolean; readonly cgroup?: { readonly bytes: number; readonly kills: number; readonly set?: number } };

/**
 * A fake Docker: `answer` gives the end of each `docker run`. Each `docker inspect` gives the value `oomKilled`. For a
 * container with its own cgroup namespace, the fake writes the line of the sample script of rigor-bench at the end of stderr.
 */
function fakeDocker(answer: (argv: readonly string[]) => FakeEnd): StartChild & { readonly runs: (readonly string[])[]; readonly inputs: (string | Uint8Array | undefined)[] } {
  const runs: (readonly string[])[] = [];
  const inputs: (string | Uint8Array | undefined)[] = [];
  let oom = false;
  const start: StartChild = (argv, options) => {
    if (argv[1] === "inspect") return Promise.resolve({ stdout: oom ? "true\n" : "false\n", stderr: "", code: 0 });
    if (argv[1] !== "run") return Promise.resolve(PASS);
    runs.push(argv);
    inputs.push(options.input);
    const { oom: stopped, cgroup, ...exit } = answer(argv);
    oom = stopped === true;
    const line = cgroup === undefined || flag(argv, "--cgroupns") !== "private" ? "" : `\n${flag(argv, "--name")} ${cgroup.bytes} ${cgroup.kills} ${cgroup.set ?? ""}\n`;
    return Promise.resolve({ ...exit, stderr: exit.stderr + line });
  };
  return Object.assign(start, { runs, inputs });
}

/** This function gives the value of the flag `flag` in a `docker run` argv. */
function flag(argv: readonly string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  return index < 0 ? undefined : argv[index + 1];
}

describe("parseCommandRecord", () => {
  it("reads each command record of the repository", () => {
    const all = records();
    expect(all.length).toBeGreaterThan(0);
    for (const record of all) expect(record.id).toMatch(/^command\.[a-z0-9-]+$/);
    expect(all.find((record) => record.id === "command.install")).toMatchObject({ argv: ["pnpm", "install"], network: true, after: ["command.corepack-enable"] });
    expect(all.find((record) => record.id === "command.corepack-install")).toMatchObject({ argv: ["npm", "install", "--global", "corepack"], network: true, after: [] });
    expect(all.find((record) => record.id === "command.test")?.after).toEqual(["command.install"]);
    const server = all.find((record) => record.id === "command.canon-mcp");
    expect(server).toMatchObject({ argv: ["npx", "-y", "@mark1russell7/canon-mcp", "--root", "."], network: true, outputContains: '"serverInfo":{"name":"canon"' });
    expect(JSON.parse(server?.input ?? "")).toMatchObject({ jsonrpc: "2.0", id: 1, method: "initialize" });
    expect(server?.input?.endsWith("\n")).toBe(true);
    expect(all.find((record) => record.id === "command.install")).not.toHaveProperty("input");
  });

  it("reads the input and the expected output of a record", () => {
    expect(parseCommandRecord(recordText({ input: "", outputContains: "ok" }), "a.json")).toMatchObject({ input: "", outputContains: "ok" });
    const plain = parseCommandRecord(recordText(), "a.json");
    expect(plain).not.toHaveProperty("input");
    expect(plain).not.toHaveProperty("outputContains");
  });

  it("refuses a record with a wrong field", () => {
    expect(() => parseCommandRecord("{", "a.json")).toThrow(CommandRecordError);
    expect(() => parseCommandRecord(recordText({}, { kind: "result" }), "a.json")).toThrow("not a record of kind command");
    expect(() => parseCommandRecord(recordText({ argv: [] }), "a.json")).toThrow("argv");
    expect(() => parseCommandRecord(recordText({ memoryMiB: 32 }), "a.json")).toThrow("memoryMiB");
    expect(() => parseCommandRecord(recordText({ cpus: 1.5 }), "a.json")).toThrow("cpus");
    expect(() => parseCommandRecord(recordText({ limitSeconds: 0 }), "a.json")).toThrow("limitSeconds");
    expect(() => parseCommandRecord(recordText({ network: "no" }), "a.json")).toThrow("network");
    expect(() => parseCommandRecord(recordText({ input: 3 }), "a.json")).toThrow("input");
    expect(() => parseCommandRecord(recordText({ outputContains: "" }), "a.json")).toThrow("outputContains");
    expect(() => parseCommandRecord(recordText({}, { edges: {} }), "a.json")).toThrow("edges");
  });
});

describe("commandOrder", () => {
  it("starts each command after the commands that it depends on, and else keeps the input order", () => {
    const order = commandOrder([command("command.b", { after: ["command.a"] }), command("command.c"), command("command.a")]).map((record) => record.id);
    expect(order.indexOf("command.a")).toBeLessThan(order.indexOf("command.b"));
    // The server of canon from npm needs no command before it, and its file comes first
    expect(commandOrder(records()).slice(0, 4).map((record) => record.id)).toEqual(["command.canon-mcp", "command.corepack-install", "command.corepack-enable", "command.install"]);
  });

  it("refuses two records with one id, a missing dependency and a cycle", () => {
    expect(() => commandOrder([command("command.a"), command("command.a")])).toThrow("Two command records");
    expect(() => commandOrder([command("command.a", { after: ["command.none"] })])).toThrow("not a command record");
    expect(() => commandOrder([command("command.a", { after: ["command.b"] }), command("command.b", { after: ["command.a"] })])).toThrow("cycle");
  });
});

describe("withMemoryLimits", () => {
  const records = [command("command.a", { memoryMiB: 512 }), command("command.b", { memoryMiB: 1024 })];

  it("gives the memory limits of the check runs to their records, and keeps each other record", () => {
    expect(withMemoryLimits(records, { "command.b": 768 }).map((record) => record.memoryMiB)).toEqual([512, 768]);
    expect(withMemoryLimits(records, {})).toEqual(records);
  });

  it("refuses an id with no record and a limit out of the range of a record", () => {
    expect(() => withMemoryLimits(records, { "command.gone": 512 })).toThrow("The limits name command.gone, which is not a command record.");
    expect(() => withMemoryLimits(records, { "command.a": 63 })).toThrow("The limit of command.a is not an integer from 64 to 16384.");
    expect(() => withMemoryLimits(records, { "command.a": "512" })).toThrow("The limit of command.a is not an integer from 64 to 16384.");
  });
});

describe("containerOf", () => {
  it("gives the limits of the record to the container", () => {
    const docker = fakeDocker(() => PASS);
    const options = containerOf({ memoryMiB: 512, cpus: 2, network: false }, HOST, docker);
    expect(options).toMatchObject({ image: "node:test", memory: 512 * 1024 * 1024, swap: 0, cpuset: "0-1", network: "none", mounts: ["/work/canon", "/work/home", "/work/tools"], peak: true, sampleMs: 100 });
    expect(WORKING_SET_SAMPLE_MS).toBe(100);
    expect(options.env?.["PATH"]?.startsWith("/work/tools/bin:")).toBe(true);
    expect(options.env?.["NPM_CONFIG_PREFIX"]).toBe("/work/tools");
    expect(containerOf({ memoryMiB: 2048, cpus: 1, network: true }, HOST).network).toBe("bridge");
    expect([1, 2, 4].map(cpusetOf)).toEqual(["0", "0-1", "0-3"]);
  });
});

describe("verdictOf", () => {
  const record = command("command.a", { memoryMiB: 512, limitSeconds: 60 });

  it("gives a pass only for the code 0 with no stop", () => {
    expect(verdictOf(record, PASS, 1.5)).toMatchObject({ state: "passed", seconds: 1.5 });
    expect(verdictOf(record, PASS, 1.5).reason).toBeUndefined();
  });

  it("gives the cause of each failure, and the limit that stopped the command", () => {
    expect(verdictOf(record, { ...PASS, code: 137, oomKilled: true }, 2)).toMatchObject({ reason: "The memory limit of 512 MiB stopped the command.", stop: "memory" });
    expect(verdictOf(record, { ...PASS, code: null, timedOut: true }, 60)).toMatchObject({ reason: "The command took more than 60 seconds.", stop: "time" });
    // V8 sets its heap limit from the memory of the container, so a heap stop is a memory stop. pnpm copies it to stdout.
    const heap = verdictOf(record, { ...PASS, code: 1, stdout: "packages/a test: FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory\n" }, 9);
    expect(heap).toMatchObject({ state: "failed", stop: "memory", reason: "V8 stopped the command at its heap limit, which comes from the memory limit of 512 MiB." });
    expect(verdictOf(record, { ...PASS, code: 1 }, 3).stop).toBeUndefined();
    expect(verdictOf(record, PASS, 3).stop).toBeUndefined();
    expect(verdictOf(record, { ...PASS, code: null, error: "spawn docker ENOENT" }, 0).reason).toBe("The command did not end: spawn docker ENOENT.");
    expect(verdictOf(record, { ...PASS, code: 1 }, 3)).toMatchObject({ state: "failed", reason: "The command ended with code 1." });
    expect(verdictOf(record, { ...PASS, code: 1 }, 3).tail).toBeUndefined();
  });

  it("fails a command whose standard output does not contain the text of its record", () => {
    const server = command("command.server", { outputContains: '"name":"canon"' });
    expect(verdictOf(server, { ...PASS, stdout: '{"result":{"serverInfo":{"name":"canon"}}}\n' }, 1).state).toBe("passed");
    // A server that stops at the end of its input before it answers gives the code 0 and no output
    const silent = verdictOf(server, { ...PASS, stderr: "canon-mcp 0.1.5\n" }, 1);
    expect(silent).toMatchObject({ state: "failed", reason: 'The standard output does not contain the text "\\"name\\":\\"canon\\"".' });
    expect(silent.tail).toBe("Standard error:\ncanon-mcp 0.1.5");
    // The text is in standard error only
    expect(verdictOf(server, { ...PASS, stderr: '"name":"canon"' }, 1).state).toBe("failed");
  });

  it("keeps the tail of the two streams, because pnpm writes the findings of a tool to standard output", () => {
    const failed = verdictOf(record, { stdout: "a rule has 1 break\n", stderr: "[ELIFECYCLE] Command failed with exit code 1.\n", code: 1 }, 3);
    expect(failed.tail).toBe("Standard output:\na rule has 1 break\n\nStandard error:\n[ELIFECYCLE] Command failed with exit code 1.");
    expect(verdictOf(record, { stdout: "only output\n", stderr: "  \n", code: 2 }, 3).tail).toBe("Standard output:\nonly output");
    const long = verdictOf(record, { stdout: Array.from({ length: 100 }, (_, index) => `line ${index}`).join("\n"), stderr: "", code: 1 }, 3);
    expect(long.tail?.split("\n").slice(1, 2)).toEqual(["line 60"]);
    expect(verdictOf(record, { stdout: "x".repeat(100_000), stderr: "", code: 1 }, 3).tail?.length).toBeLessThan(9000);
  });
});

describe("runCommands", () => {
  it("starts each command in its own container with the limits of its record", async () => {
    const docker = fakeDocker(serverAnswer);
    const result = await runCommands(records(), HOST, { start: docker, now: () => 0 });
    expect(result.every((verdict) => verdict.state === "passed")).toBe(true);
    expect(docker.runs.length).toBe(result.length);
    for (const [index, verdict] of result.entries()) {
      const argv = docker.runs[index]!;
      expect(argv.slice(-verdict.argv.length)).toEqual(verdict.argv);
      expect(flag(argv, "--memory")).toBe(`${verdict.memoryMiB * 1024 * 1024}b`);
      expect(flag(argv, "--memory-swap")).toBe(`${verdict.memoryMiB * 1024 * 1024}b`);
      expect(flag(argv, "--cpuset-cpus")).toBe(cpusetOf(verdict.cpus));
      expect(flag(argv, "--network")).toBe(verdict.network ? "bridge" : "none");
      expect(flag(argv, "--workdir")).toBe("/work/canon");
      // The shell of the sample script starts the argv in a container with its own cgroup, with a sample each 0.1 s
      expect(flag(argv, "--cgroupns")).toBe("private");
      const shell = argv.indexOf("/bin/sh");
      expect(argv.slice(shell, shell + 5)).toEqual(["/bin/sh", "-c", SAMPLE_SCRIPT, flag(argv, "--name"), "0.1"]);
    }
  });

  it("gives the input of a record to its container, and no input to each other command", async () => {
    const docker = fakeDocker(() => PASS);
    const result = await runCommands([command("command.a"), command("command.b", { input: "request\n" }), command("command.c", { input: "" })], HOST, { start: docker });
    expect(result.map((verdict) => verdict.state)).toEqual(["passed", "passed", "passed"]);
    expect(docker.inputs).toEqual([undefined, "request\n", ""]);
    // rigor-bench gives a child with an input the flag --interactive, so docker run gives the input to the container
    expect(docker.runs.map((argv) => argv.includes("--interactive"))).toEqual([false, true, true]);
  });

  it("gives the memory peak and the working set of the cgroup of each command, and keeps its line out of the tail", async () => {
    const docker = fakeDocker((argv) => {
      if (argv.includes("b")) return { ...PASS, code: 1, stderr: "x\n", cgroup: { bytes: 300 * MIB, kills: 0, set: 250 * MIB } };
      // The field of Docker misses the stop, and the count oom_kill of the cgroup gives it. The sampler had no sample.
      if (argv.includes("c")) return { ...PASS, code: 137, cgroup: { bytes: 512 * MIB, kills: 1 } };
      if (argv.includes("d")) return PASS;
      // The page cache fills the peak, and the working set is smaller
      return { ...PASS, cgroup: { bytes: 100 * MIB, kills: 0, set: 60 * MIB } };
    });
    const ids = ["a", "b", "c", "d"];
    const result = await runCommands(ids.map((id) => command(`command.${id}`, { argv: ["pnpm", id] })), HOST, { start: docker });
    expect(result.map((verdict) => [verdict.state, verdict.peakBytes, verdict.workingSetBytes])).toEqual([
      ["passed", 100 * MIB, 60 * MIB],
      ["failed", 300 * MIB, 250 * MIB],
      ["failed", 512 * MIB, undefined],
      ["passed", undefined, undefined],
    ]);
    expect(result[1]?.tail).toBe("Standard error:\nx");
    expect(result[2]?.reason).toBe("The memory limit of 512 MiB stopped the command.");
    const report = reportOfCommands(result);
    expect(report).toContain("| command\\.a | pnpm a | 512 MiB | 100\\.0 MiB | 60\\.0 MiB | 2 | no |");
    expect(report).toContain("| command\\.c | pnpm c | 512 MiB | 512\\.0 MiB |  | 2 | no |");
    expect(report).toContain("| command\\.d | pnpm d | 512 MiB |  |  | 2 | no |");
  });

  it("skips each command after a failure of a command that it depends on", async () => {
    const docker = fakeDocker((argv) => (argv.includes("install") ? { ...PASS, code: 137, oom: true } : PASS));
    const result = await runCommands([command("command.install", { argv: ["pnpm", "install"] }), command("command.b", { after: ["command.install"] }), command("command.c")], HOST, { start: docker });
    expect(result.map((verdict) => verdict.state)).toEqual(["failed", "skipped", "passed"]);
    expect(result[0]?.reason).toContain("memory limit");
    expect(result[1]?.reason).toBe("The command did not start, because command.install did not pass.");
  });

  it("starts only the server from npm when the install of Corepack fails, because each other command needs Corepack", async () => {
    const docker = fakeDocker((argv) => (argv.includes("--global") ? { ...PASS, code: 1, stderr: "npm error 404" } : serverAnswer(argv)));
    const result = await runCommands(records(), HOST, { start: docker });
    const states = new Map(result.map((verdict) => [verdict.id, verdict.state]));
    expect(states.get("command.corepack-install")).toBe("failed");
    expect(states.get("command.canon-mcp")).toBe("passed");
    expect([...states].filter(([id]) => id !== "command.corepack-install" && id !== "command.canon-mcp").every(([, state]) => state === "skipped")).toBe(true);
    expect(docker.runs.length).toBe(2);
  });
});

describe("reportOfCommands", () => {
  it("gives one row for each command, with escaped cells", async () => {
    const docker = fakeDocker((argv) => (argv.includes("b|c") ? { ...PASS, code: 1, stderr: "x | y ```` z" } : PASS));
    const result = await runCommands([command("command.a"), command("command.b", { argv: ["pnpm", "b|c"] })], HOST, { start: docker });
    const report = reportOfCommands(result);
    expect(report.split("\n")[0]).toBe("1 of 2 commands passed with the limits of their records.");
    expect(report).toContain("b\\|c");
    const table = report.split("<details>")[0] ?? "";
    expect(table).not.toMatch(/[^\\]\| y/);
  });

  it("gives the tail of each failure in a code block with a longer fence than the text", async () => {
    const docker = fakeDocker((argv) => (argv.includes("b") ? { ...PASS, code: 1, stderr: "x ```` y" } : PASS));
    const report = reportOfCommands(await runCommands([command("command.a"), command("command.b", { argv: ["pnpm", "b"] })], HOST, { start: docker }));
    expect(report.match(/<details>/g)?.length).toBe(1);
    expect(report).toContain("<summary>The output of command\\.b</summary>");
    expect(report).toContain("`````text\nStandard error:\nx ```` y\n`````");
  });
});

/**
 * This function gives each `npm`, `corepack`, `pnpm` and `npx` command in the code blocks and the code spans of a page.
 * The command of an agent comes after its `--`, and the clone `/path/to/canon` is the root folder `.` of a record.
 */
function commandsOf(name: string): ReadonlySet<string> {
  const page = readFileSync(new URL(name, ROOT), "utf8");
  const blocks = [...page.matchAll(/^```[a-z]*\n([\s\S]*?)^```/gm)].flatMap((match) => (match[1] ?? "").split("\n"));
  const spans = [...page.matchAll(/`([^`\n]+)`/g)].map((match) => match[1] ?? "");
  const texts = [...blocks, ...spans].map((text) => text.trim().replace(/^claude mcp add \S+ -- /, "").replaceAll("/path/to/canon", "."));
  return new Set(texts.filter((text) => /^(npm|corepack|pnpm|npx) [a-z-]/.test(text)));
}

describe("the agent page", () => {
  const commands = commandsOf("AGENTS.md");
  const recorded = new Set(records().map((record) => record.argv.join(" ")));

  it("has a command record for each npm, corepack, pnpm and npx command of the page and of the README", () => {
    expect(commands.size).toBeGreaterThan(0);
    expect(commands.has("npx -y @mark1russell7/canon-mcp --root .")).toBe(true);
    expect([...commands].filter((text) => !recorded.has(text))).toEqual([]);
    expect([...commandsOf("README.md")].filter((text) => !recorded.has(text))).toEqual([]);
  });

  it("gives each command of a record", () => {
    expect(records().filter((record) => !commands.has(record.argv.join(" "))).map((record) => record.id)).toEqual([]);
  });
});
