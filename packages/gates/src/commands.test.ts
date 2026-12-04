import { readdirSync, readFileSync } from "node:fs";
import type { ChildExit, StartChild } from "@mark1russell7/rigor-bench/fresh";
import { describe, expect, it } from "vitest";
import { COMMAND_FOLDER, commandOrder, CommandRecordError, containerOf, cpusetOf, parseCommandRecord, reportOfCommands, runCommands, verdictOf, type CommandHost, type CommandRecord } from "./commands.ts";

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

/** The end of a fake `docker run`. `oom` is the field `OOMKilled` of Docker, and `cgroup` is the line of the shell in the container. */
type FakeEnd = ChildExit & { readonly oom?: boolean; readonly cgroup?: { readonly bytes: number; readonly kills: number } };

/**
 * A fake Docker: `answer` gives the end of each `docker run`. Each `docker inspect` gives the value `oomKilled`. For a
 * container with its own cgroup namespace, the fake writes the line of the peak script of rigor-bench at the end of stderr.
 */
function fakeDocker(answer: (argv: readonly string[]) => FakeEnd): StartChild & { readonly runs: (readonly string[])[] } {
  const runs: (readonly string[])[] = [];
  let oom = false;
  const start = (argv: readonly string[]): Promise<ChildExit> => {
    if (argv[1] === "inspect") return Promise.resolve({ stdout: oom ? "true\n" : "false\n", stderr: "", code: 0 });
    if (argv[1] !== "run") return Promise.resolve(PASS);
    runs.push(argv);
    const { oom: stopped, cgroup, ...exit } = answer(argv);
    oom = stopped === true;
    const line = cgroup === undefined || flag(argv, "--cgroupns") !== "private" ? "" : `\n${flag(argv, "--name")} ${cgroup.bytes} ${cgroup.kills}\n`;
    return Promise.resolve({ ...exit, stderr: exit.stderr + line });
  };
  return Object.assign(start, { runs });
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
  });

  it("refuses a record with a wrong field", () => {
    expect(() => parseCommandRecord("{", "a.json")).toThrow(CommandRecordError);
    expect(() => parseCommandRecord(recordText({}, { kind: "result" }), "a.json")).toThrow("not a record of kind command");
    expect(() => parseCommandRecord(recordText({ argv: [] }), "a.json")).toThrow("argv");
    expect(() => parseCommandRecord(recordText({ memoryMiB: 32 }), "a.json")).toThrow("memoryMiB");
    expect(() => parseCommandRecord(recordText({ cpus: 1.5 }), "a.json")).toThrow("cpus");
    expect(() => parseCommandRecord(recordText({ limitSeconds: 0 }), "a.json")).toThrow("limitSeconds");
    expect(() => parseCommandRecord(recordText({ network: "no" }), "a.json")).toThrow("network");
    expect(() => parseCommandRecord(recordText({}, { edges: {} }), "a.json")).toThrow("edges");
  });
});

describe("commandOrder", () => {
  it("starts each command after the commands that it depends on, and else keeps the input order", () => {
    const order = commandOrder([command("command.b", { after: ["command.a"] }), command("command.c"), command("command.a")]).map((record) => record.id);
    expect(order.indexOf("command.a")).toBeLessThan(order.indexOf("command.b"));
    expect(commandOrder(records()).slice(0, 3).map((record) => record.id)).toEqual(["command.corepack-install", "command.corepack-enable", "command.install"]);
  });

  it("refuses two records with one id, a missing dependency and a cycle", () => {
    expect(() => commandOrder([command("command.a"), command("command.a")])).toThrow("Two command records");
    expect(() => commandOrder([command("command.a", { after: ["command.none"] })])).toThrow("not a command record");
    expect(() => commandOrder([command("command.a", { after: ["command.b"] }), command("command.b", { after: ["command.a"] })])).toThrow("cycle");
  });
});

describe("containerOf", () => {
  it("gives the limits of the record to the container", () => {
    const docker = fakeDocker(() => PASS);
    const options = containerOf({ memoryMiB: 512, cpus: 2, network: false }, HOST, docker);
    expect(options).toMatchObject({ image: "node:test", memory: 512 * 1024 * 1024, swap: 0, cpuset: "0-1", network: "none", mounts: ["/work/canon", "/work/home", "/work/tools"], peak: true });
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

  it("gives the cause of each failure", () => {
    expect(verdictOf(record, { ...PASS, code: 137, oomKilled: true }, 2).reason).toBe("The memory limit of 512 MiB stopped the command.");
    expect(verdictOf(record, { ...PASS, code: null, timedOut: true }, 60).reason).toBe("The command took more than 60 seconds.");
    expect(verdictOf(record, { ...PASS, code: null, error: "spawn docker ENOENT" }, 0).reason).toBe("The command did not end: spawn docker ENOENT.");
    expect(verdictOf(record, { ...PASS, code: 1 }, 3)).toMatchObject({ state: "failed", reason: "The command ended with code 1." });
    expect(verdictOf(record, { ...PASS, code: 1 }, 3).tail).toBeUndefined();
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
    const docker = fakeDocker(() => PASS);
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
      // The shell of the peak script starts the argv in a container with its own cgroup
      expect(flag(argv, "--cgroupns")).toBe("private");
      expect(argv.slice(argv.indexOf("/bin/sh"), argv.indexOf("/bin/sh") + 2)).toEqual(["/bin/sh", "-c"]);
    }
  });

  it("gives the memory peak of the cgroup of each command, and keeps its line out of the tail", async () => {
    const docker = fakeDocker((argv) => {
      if (argv.includes("b")) return { ...PASS, code: 1, stderr: "x\n", cgroup: { bytes: 300 * MIB, kills: 0 } };
      // The field of Docker misses the stop, and the count oom_kill of the cgroup gives it
      if (argv.includes("c")) return { ...PASS, code: 137, cgroup: { bytes: 512 * MIB, kills: 1 } };
      if (argv.includes("d")) return PASS;
      return { ...PASS, cgroup: { bytes: 100 * MIB, kills: 0 } };
    });
    const ids = ["a", "b", "c", "d"];
    const result = await runCommands(ids.map((id) => command(`command.${id}`, { argv: ["pnpm", id] })), HOST, { start: docker });
    expect(result.map((verdict) => [verdict.state, verdict.peakBytes])).toEqual([
      ["passed", 100 * MIB],
      ["failed", 300 * MIB],
      ["failed", 512 * MIB],
      ["passed", undefined],
    ]);
    expect(result[1]?.tail).toBe("Standard error:\nx");
    expect(result[2]?.reason).toBe("The memory limit of 512 MiB stopped the command.");
    const report = reportOfCommands(result);
    expect(report).toContain("| command\\.a | pnpm a | 512 MiB | 100\\.0 MiB | 2 | no |");
    expect(report).toContain("| command\\.d | pnpm d | 512 MiB |  | 2 | no |");
  });

  it("skips each command after a failure of a command that it depends on", async () => {
    const docker = fakeDocker((argv) => (argv.includes("install") ? { ...PASS, code: 137, oom: true } : PASS));
    const result = await runCommands([command("command.install", { argv: ["pnpm", "install"] }), command("command.b", { after: ["command.install"] }), command("command.c")], HOST, { start: docker });
    expect(result.map((verdict) => verdict.state)).toEqual(["failed", "skipped", "passed"]);
    expect(result[0]?.reason).toContain("memory limit");
    expect(result[1]?.reason).toBe("The command did not start, because command.install did not pass.");
  });

  it("starts no command of the repository when the install of Corepack fails", async () => {
    const docker = fakeDocker((argv) => (argv.includes("--global") ? { ...PASS, code: 1, stderr: "npm error 404" } : PASS));
    const result = await runCommands(records(), HOST, { start: docker });
    expect(result.map((verdict) => verdict.state)).toEqual(["failed", ...Array.from({ length: result.length - 1 }, () => "skipped")]);
    expect(docker.runs.length).toBe(1);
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

/** This function gives each `npm`, `corepack` and `pnpm` command in the code blocks and the code spans of a page. */
function commandsOf(name: string): ReadonlySet<string> {
  const page = readFileSync(new URL(name, ROOT), "utf8");
  const blocks = [...page.matchAll(/^```[a-z]*\n([\s\S]*?)^```/gm)].flatMap((match) => (match[1] ?? "").split("\n"));
  const spans = [...page.matchAll(/`([^`\n]+)`/g)].map((match) => match[1] ?? "");
  return new Set([...blocks, ...spans].map((text) => text.trim()).filter((text) => /^(npm|corepack|pnpm) [a-z-]/.test(text)));
}

describe("the agent page", () => {
  const commands = commandsOf("AGENTS.md");
  const recorded = new Set(records().map((record) => record.argv.join(" ")));

  it("has a command record for each npm, corepack and pnpm command of the page and of the README", () => {
    expect(commands.size).toBeGreaterThan(0);
    expect([...commands].filter((text) => !recorded.has(text))).toEqual([]);
    expect([...commandsOf("README.md")].filter((text) => !recorded.has(text))).toEqual([]);
  });

  it("gives each command of a record", () => {
    expect(records().filter((record) => !commands.has(record.argv.join(" "))).map((record) => record.id)).toEqual([]);
  });
});
