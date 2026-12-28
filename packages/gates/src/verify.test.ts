import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { Script } from "node:vm";
import { describe, expect, it } from "vitest";
import { certificateArgv, errorLine, parseResultRecord, reportOfResults, ResultRecordError, runEnvironment, verifyResult, type CommandOutcome, type CommandRequest, type ResultRecord, type Runner } from "./verify.ts";

const fixture = readFileSync(new URL("../fixtures/self-check.json", import.meta.url), "utf8");

function sha(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** The outcome of a fake command, with the bytes of its output for a kept output. */
type FakeOutcome = CommandOutcome & { readonly bytes: Uint8Array };

function outcome(stdout: string | Uint8Array, more: Partial<CommandOutcome> = {}): FakeOutcome {
  const bytes = typeof stdout === "string" ? new TextEncoder().encode(stdout) : stdout;
  return { exitCode: 0, output: { sha256: sha(bytes), bytes: bytes.length }, bytes, stderr: "", timedOut: false, overLimit: false, ...more };
}

/** This function gives the count of the first bytes that a check gets, or `undefined` for each other request. */
function halfOf(request: CommandRequest): number | undefined {
  return typeof request.input === "object" ? request.input.firstBytes : undefined;
}

/**
 * A fake runner: each command takes `stepMs` on the clock, and `answer` gives its outcome. A request with `keepOutput`
 * gets a kept output, and `spools` holds its bytes. `half` gives the outcome of a check on half of the output. By
 * default, the check refuses it.
 */
function fakeRunner(answer: (request: CommandRequest) => FakeOutcome, options: { stepMs?: number; checkout?: () => string; home?: () => string; half?: () => FakeOutcome } = {}): Runner & { requests: CommandRequest[]; spools: Map<string, Uint8Array> } {
  let clock = 0;
  let homes = 0;
  const requests: CommandRequest[] = [];
  const spools = new Map<string, Uint8Array>();
  return {
    requests,
    spools,
    checkout: () => Promise.resolve((options.checkout ?? (() => "/work/code"))()),
    home: () => Promise.resolve((options.home ?? (() => `/work/home-${String(++homes)}`))()),
    path: "/usr/bin:/bin",
    run(request) {
      requests.push(request);
      clock += options.stepMs ?? 10;
      const half = options.half ?? (() => outcome("", { exitCode: 1, stderr: "The ledger ends too soon." }));
      const { bytes, ...result } = halfOf(request) === undefined ? answer(request) : half();
      if (request.keepOutput !== true) return Promise.resolve(result);
      const spool = `/spool/${String(spools.size + 1)}`;
      spools.set(spool, bytes);
      return Promise.resolve({ ...result, kept: { spool } });
    },
    now: () => clock,
  };
}

function record(output: string | Uint8Array, more: Partial<ResultRecord> = {}): ResultRecord {
  const bytes = typeof output === "string" ? new TextEncoder().encode(output) : output;
  return {
    id: "result.made-up.run",
    repository: "made-up/code",
    commit: "0".repeat(40),
    runtime: "node-26",
    setup: [],
    run: ["node", "main.js"],
    input: undefined,
    seed: undefined,
    limitSeconds: 60,
    output: { sha256: sha(bytes), bytes: bytes.length },
    ...more,
  };
}

describe("a result with a certificate", () => {
  const certificate = { url: "https://github.com/made-up/code/releases/download/v1/ledger.txt", searchSeconds: 551 };
  const long = record("the ledger", { setup: [["pnpm", "install"]], check: ["node", "check.js"], certificate });

  it("reads the certificate, compares its hash and starts the check, but not the run", async () => {
    const runner = fakeRunner(() => outcome("the ledger"), { stepMs: 13_000 });
    const verdict = await verifyResult(long, runner);
    expect(runner.requests.map((request) => request.argv)).toEqual([["pnpm", "install"], certificateArgv(certificate.url), ["node", "check.js"], ["node", "check.js"]]);
    expect(new TextDecoder().decode(runner.spools.get("/spool/1"))).toBe("the ledger");
    expect(verdict).toMatchObject({ verdict: "verified", cost: { gateSeconds: 52, searchSeconds: 551 } });
    expect(reportOfResults([verdict])).toContain("The gate took 52.0 s, and the run took 551.0 s on the runner of the contributor.");
  });

  it("refuses a certificate with different bytes, and a certificate that the check refuses", async () => {
    const changed = fakeRunner(() => outcome("another ledger"));
    expect((await verifyResult(long, changed)).verdict).toBe("differs");
    expect(changed.requests.length).toBe(2);
    const refused = await verifyResult(long, fakeRunner((request) => (request.argv[0] === "node" ? outcome("", { exitCode: 1, stderr: "Error: a gap" }) : outcome("the ledger"))));
    expect(refused).toMatchObject({ verdict: "failed", detail: expect.stringMatching(/The certificate has the hash.*a gap/) as string });
  });

  it("tells that the read of the certificate failed", async () => {
    const verdict = await verifyResult(long, fakeRunner((request) => (request.argv[0] === "curl" ? outcome("", { exitCode: 22, stderr: "curl: (22) The requested URL returned error: 404" }) : outcome(""))));
    expect(verdict).toMatchObject({ verdict: "failed", detail: expect.stringMatching(/read of the certificate.*404/) as string });
  });

  it("starts the run and gives no cost for a record with no certificate", async () => {
    const runner = fakeRunner(() => outcome("the ledger"));
    expect((await verifyResult(record("the ledger"), runner)).cost).toBeUndefined();
    expect(runner.requests.map((request) => request.argv[0])).toEqual(["node"]);
  });

  it("reads only a release file of the repository of the code, and needs a check command", () => {
    const base = JSON.parse(fixture) as { attrs: Record<string, unknown> };
    const parse = (value: unknown, change: Record<string, unknown> = {}): ResultRecord => parseResultRecord(JSON.stringify({ ...base, attrs: { ...base.attrs, ...change, certificate: value } }), "a.json");
    const url = "https://github.com/metrograph-labs/canon/releases/download/v1/ledger.txt";
    expect(parse({ url, searchSeconds: 5 }).certificate).toEqual({ url, searchSeconds: 5 });
    for (const wrong of ["https://github.com/other/canon/releases/download/v1/a", "http://github.com/metrograph-labs/canon/releases/download/v1/a", `${url}/../../x`, "https://github.com/metrograph-labs/canon/releases/download/v1/..", "--output"]) {
      expect(() => parse({ url: wrong, searchSeconds: 5 }), wrong).toThrow(/certificate/);
    }
    expect(() => parse({ url, searchSeconds: -1 })).toThrow(/certificate/);
    expect(() => parse({ url })).toThrow(/certificate/);
    expect(() => parse({ url, searchSeconds: 5 }, { check: undefined })).toThrow(/no check command/);
  });
});

describe("parseResultRecord", () => {
  it("reads the self-check record, with its input as canonical JSON", () => {
    const parsed = parseResultRecord(fixture, "self-check.json");
    expect(parsed.id).toBe("result.canon.self-check");
    expect(parsed.input).toBe('{"n":6}');
    expect(parsed.seed).toBe("self-check");
    expect(parsed.setup).toEqual([]);
    expect(parsed.run[0]).toBe("node");
    expect(parsed.check?.slice(0, 2)).toEqual(["node", "-e"]);
  });

  it("reads the self-check of the environment: its hash is the line of the names of runEnvironment, with a new empty HOME", () => {
    const env = parseResultRecord(readFileSync(new URL("../fixtures/self-check-env.json", import.meta.url), "utf8"), "self-check-env.json");
    const names = Object.keys(runEnvironment(env, { path: "/bin", home: "/home-1" })).sort();
    expect(names).toEqual(["CANON_SEED", "HOME", "LC_ALL", "PATH", "TZ"]);
    const line = new TextEncoder().encode(`${JSON.stringify({ names, homeIsNew: true, homeIsEmpty: true })}\n`);
    expect(env.output).toEqual({ sha256: sha(line), bytes: line.length });
  });

  // A fixture with a line break in a JSON string had a script that was not valid JavaScript, and only CI found it (C39)
  it("gives each fixture a node -e script that is valid JavaScript", () => {
    const folder = new URL("../fixtures/", import.meta.url);
    const scripts: string[] = [];
    for (const name of readdirSync(folder).filter((file) => file.endsWith(".json"))) {
      const attrs = (JSON.parse(readFileSync(new URL(name, folder), "utf8")) as { attrs?: Record<string, unknown> }).attrs ?? {};
      const setup = Array.isArray(attrs["setup"]) ? (attrs["setup"] as unknown[]) : [];
      for (const argv of [...setup, attrs["run"], attrs["check"]]) {
        if (!Array.isArray(argv) || argv[0] !== "node") continue;
        argv.forEach((part, index) => {
          if (argv[index - 1] !== "-e" || typeof part !== "string") return;
          scripts.push(name);
          expect(() => new Script(part), name).not.toThrow();
        });
      }
    }
    expect(scripts).toContain("self-check-env.json");
  });

  it("refuses a runtime that the gate does not give, a short commit id and a record with no run", () => {
    const base = JSON.parse(fixture) as { attrs: Record<string, unknown> };
    const variant = (change: Record<string, unknown>): string => JSON.stringify({ ...base, attrs: { ...base.attrs, ...change } });
    expect(() => parseResultRecord(variant({ runtime: "python-3" }), "a.json")).toThrow(/runtime/);
    expect(() => parseResultRecord(variant({ commit: "44b9734" }), "a.json")).toThrow(/commit/);
    expect(() => parseResultRecord(variant({ run: [] }), "a.json")).toThrow(/run/);
    expect(() => parseResultRecord(variant({ check: "node check.js" }), "a.json")).toThrow(/check/);
    expect(parseResultRecord(variant({ check: undefined }), "a.json")).not.toHaveProperty("check");
    expect(() => parseResultRecord("{", "a.json")).toThrow(ResultRecordError);
    expect(() => parseResultRecord(JSON.stringify({ ...base, kind: "finding" }), "a.json")).toThrow(/kind result/);
  });
});

describe("verifyResult", () => {
  it("gives verified when the output has the hash and the size of the record", async () => {
    const runner = fakeRunner(() => outcome('{"answer":42}\n'));
    const verdict = await verifyResult(record('{"answer":42}\n', { seed: "s1", input: '{"n":3}', setup: [["pnpm", "install"]] }), runner);
    expect(verdict.verdict).toBe("verified");
    // The setup starts first with no input. The run gets the input, and each command gets the seed and the fixed locale.
    expect(runner.requests.map((r) => [r.argv[0], r.input, r.cwd])).toEqual([["pnpm", undefined, "/work/code"], ["node", '{"n":3}', "/work/code"]]);
    // A record with no check keeps no output.
    expect(runner.requests.map((r) => r.keepOutput)).toEqual([false, false]);
    // Each command gets exactly the PATH of the host, the one new HOME of the result, the time zone, the locale and the seed.
    const env = { CANON_SEED: "s1", HOME: "/work/home-1", LC_ALL: "C", PATH: "/usr/bin:/bin", TZ: "UTC" };
    expect(runner.requests.map((r) => r.env)).toEqual([env, env]);
  });

  it("gives each result its own new HOME, and no CANON_SEED to a record with no seed", async () => {
    const runner = fakeRunner(() => outcome("1\n"));
    await verifyResult(record("1\n"), runner);
    await verifyResult(record("1\n"), runner);
    expect(runner.requests.map((r) => r.env)).toEqual([1, 2].map((n) => ({ HOME: `/work/home-${String(n)}`, LC_ALL: "C", PATH: "/usr/bin:/bin", TZ: "UTC" })));
  });

  it("gives failed and starts no command when the gate cannot make a HOME", async () => {
    const runner = fakeRunner(() => outcome("1\n"), {
      home: () => {
        throw new Error("no space left on the device");
      },
    });
    const verdict = await verifyResult(record("1\n"), runner);
    expect([verdict.verdict, verdict.detail, runner.requests.length]).toEqual(["failed", "The gate did not make a new HOME folder: no space left on the device", 0]);
  });

  it("hashes the bytes of the output, not a decoded text", async () => {
    const bytes = new Uint8Array([0xff, 0xfe, 0x00, 0x80, 0x0a]);
    expect((await verifyResult(record(bytes), fakeRunner(() => outcome(bytes)))).verdict).toBe("verified");
    // A decode as UTF-8 changes these bytes, so the hash of a text would differ.
    expect(sha(new TextEncoder().encode(new TextDecoder().decode(bytes)))).not.toBe(sha(bytes));
  });

  it("gives differs with the new hash when the output changes", async () => {
    const verdict = await verifyResult(record("one\n"), fakeRunner(() => outcome("two\n")));
    expect(verdict.verdict).toBe("differs");
    expect(verdict.got).toEqual({ sha256: sha(new TextEncoder().encode("two\n")), bytes: 4 });
  });

  it("gives failed and starts no run when a setup command fails", async () => {
    const runner = fakeRunner((r) => (r.argv[0] === "pnpm" ? outcome("", { exitCode: 1, stderr: "lockfile\nERR_PNPM_OUTDATED_LOCKFILE" }) : outcome("x")));
    const verdict = await verifyResult(record("x", { setup: [["pnpm", "install"]] }), runner);
    expect(verdict.verdict).toBe("failed");
    expect(verdict.detail).toContain("ERR_PNPM_OUTDATED_LOCKFILE");
    expect(runner.requests).toHaveLength(1);
  });

  it("shares one time limit between the setup and the run", async () => {
    // The setup takes 2 s of a limit of 1 s, so the run does not start.
    const runner = fakeRunner(() => outcome("x"), { stepMs: 2000 });
    const verdict = await verifyResult(record("x", { setup: [["make"]], limitSeconds: 1 }), runner);
    expect(verdict.verdict).toBe("timed-out");
    expect(runner.requests).toHaveLength(1);
    expect((await verifyResult(record("x"), fakeRunner(() => outcome("", { timedOut: true })))).verdict).toBe("timed-out");
  });

  it("gives failed for a failed checkout, a program that does not start, an output over the limit and an output not kept", async () => {
    const noCode = fakeRunner(() => outcome("x"), {
      checkout: () => {
        throw new Error("fatal: remote error: upload-pack: not our ref");
      },
    });
    expect((await verifyResult(record("x"), noCode)).detail).toContain("not our ref");
    expect((await verifyResult(record("x"), fakeRunner(() => outcome("", { exitCode: 1, error: "spawn nodee ENOENT" })))).detail).toContain("ENOENT");
    const over = await verifyResult(record("x"), fakeRunner(() => outcome("", { exitCode: 1, overLimit: true })));
    expect([over.verdict, over.detail]).toEqual(["failed", "The run (node main.js) wrote more than the output limit of the gate. The gate stopped it at once."]);
    const full = await verifyResult(record("x"), fakeRunner(() => outcome("x", { outputError: "ENOSPC: no space left on device, write" })));
    expect([full.verdict, full.detail]).toEqual(["failed", "The gate did not keep the output of the run (node main.js): ENOSPC: no space left on device, write"]);
  });
});

describe("verifyResult with a check command", () => {
  const output = new Uint8Array([0x31, 0x20, 0x32, 0x0a, 0xff]);
  const checked = (more: Partial<ResultRecord> = {}): ResultRecord => record(output, { check: ["node", "check.js", "--strict"], seed: "s2", ...more });
  const isCheck = (request: CommandRequest): boolean => request.argv[1] === "check.js";

  it("gives the kept output to the check, in the same folder and environment, and gives verified on code 0", async () => {
    const runner = fakeRunner(() => outcome(output));
    const verdict = await verifyResult(checked({ setup: [["pnpm", "install"]] }), runner);
    expect(verdict.verdict).toBe("verified");
    expect(verdict.detail).toContain("the check (node check.js --strict) passes");
    const [setup, run, check] = runner.requests;
    // Only the run keeps its output, and the check gets that kept output as its standard input.
    expect([setup?.keepOutput, run?.keepOutput, check?.keepOutput]).toEqual([false, true, undefined]);
    expect(check?.argv).toEqual(["node", "check.js", "--strict"]);
    expect(check?.input).toEqual({ spool: "/spool/1" });
    expect(runner.spools.get("/spool/1")).toEqual(output);
    expect([check?.cwd, check?.env]).toEqual([run?.cwd, run?.env]);
  });

  it("gives failed and starts no check when the runner keeps no output", async () => {
    const runner = fakeRunner(() => outcome(output));
    const lost: Runner = { ...runner, run: async (request) => ({ ...(await runner.run(request)), kept: undefined }) };
    const verdict = await verifyResult(checked(), lost);
    expect(verdict.verdict).toBe("failed");
    expect(verdict.detail).toContain("the runner did not keep the output");
    expect(runner.requests.some(isCheck)).toBe(false);
  });

  it("gives failed when the check writes more than the output limit", async () => {
    const runner = fakeRunner((r) => (isCheck(r) ? outcome("", { exitCode: 1, overLimit: true }) : outcome(output)));
    const verdict = await verifyResult(checked(), runner);
    expect(verdict.verdict).toBe("failed");
    expect(verdict.detail).toContain("but the check (node check.js --strict) wrote more than the output limit of the gate.");
  });

  it("gives failed with the last line of standard error when the check fails", async () => {
    const runner = fakeRunner((r) => (isCheck(r) ? outcome("", { exitCode: 1, stderr: "line 2\nThe triple of n = 7 is not a solution." }) : outcome(output)));
    const verdict = await verifyResult(checked(), runner);
    expect(verdict.verdict).toBe("failed");
    expect(verdict.detail).toContain("ended with code 1: The triple of n = 7 is not a solution.");
    expect(verdict.got).toEqual({ sha256: sha(output), bytes: output.length });
  });

  it("gives the line that names the error, not the version line of Node or a frame of a stack", () => {
    const node = ["[eval]:1", "process.stdout.write(x + \"", "^", "", "SyntaxError: Invalid or unexpected token", "    at makeContextifyScript (node:internal/vm:194:14)", "    at node:internal/main/eval_string:71:3", "", "Node.js v26.13.1"].join("\n");
    expect(errorLine(node)).toBe("SyntaxError: Invalid or unexpected token");
    const python = ["Traceback (most recent call last):", '  File "run.py", line 3, in <module>', "ValueError: n is not a prime"].join("\n");
    expect(errorLine(python)).toBe("ValueError: n is not a prime");
    expect(errorLine("Main.lean:3:4: error: unknown identifier 'foo'\r\n")).toBe("Main.lean:3:4: error: unknown identifier 'foo'");
    expect(errorLine("line 2\nThe triple of n = 7 is not a solution.")).toBe("The triple of n = 7 is not a solution.");
    expect(errorLine("")).toBe("");
  });

  it("starts no check when the output differs, so a check cannot hide a changed output", async () => {
    const runner = fakeRunner((r) => (isCheck(r) ? outcome("") : outcome("other")));
    expect((await verifyResult(checked(), runner)).verdict).toBe("differs");
    expect(runner.requests.some(isCheck)).toBe(false);
  });

  it("gives the check the first half of the output too, and verifies only a check that refuses it", async () => {
    const good = fakeRunner(() => outcome(output));
    const verdict = await verifyResult(checked(), good);
    expect(good.requests.map(halfOf)).toEqual([undefined, undefined, 2]);
    expect(good.requests[2]).toMatchObject({ argv: ["node", "check.js", "--strict"], input: { spool: "/spool/1", firstBytes: 2 } });
    expect(verdict).toMatchObject({ verdict: "verified", detail: expect.stringContaining("refuses half of it") as string });
    const vacuous = await verifyResult(checked(), fakeRunner(() => outcome(output), { half: () => outcome("") }));
    expect(vacuous).toMatchObject({ verdict: "failed", detail: expect.stringContaining("also accepts the first 2 bytes of it, so the check does not prove the claim") as string });
    // An empty output has no half, so the check starts one time.
    const empty = fakeRunner(() => outcome(""), { half: () => outcome("") });
    expect((await verifyResult(record("", { check: ["node", "check.js"] }), empty)).verdict).toBe("verified");
    expect(empty.requests.filter(isCheck)).toHaveLength(1);
  });

  it("does not take a check that gives no answer on half of the output as a refusal", async () => {
    const verdictOf = async (half: Partial<CommandOutcome>): Promise<string> => {
      const { verdict, detail } = await verifyResult(checked(), fakeRunner(() => outcome(output), { half: () => outcome("", { exitCode: 1, ...half }) }));
      return `${verdict}: ${detail}`;
    };
    expect(await verdictOf({ timedOut: true })).toMatch(/^timed-out: .*on half of the output passed the time limit/);
    expect(await verdictOf({ error: "spawn node ENOENT" })).toMatch(/^failed: .*did not start: spawn node ENOENT/);
    expect(await verdictOf({ overLimit: true })).toMatch(/^failed: .*wrote more than the output limit/);
    // The run and the first check take 2 s of a limit of 2 s, so the check on half does not start.
    const late = fakeRunner(() => outcome(output), { stepMs: 1000 });
    expect((await verifyResult(checked({ limitSeconds: 2 }), late)).verdict).toBe("timed-out");
    expect(late.requests).toHaveLength(2);
  });

  it("gives the check only the time that the run leaves", async () => {
    // The run takes 1.5 s of a limit of 2 s, so the check gets 0.5 s.
    const runner = fakeRunner(() => outcome(output), { stepMs: 1500 });
    await verifyResult(checked({ limitSeconds: 2 }), runner);
    expect(runner.requests.find(isCheck)?.timeoutMs).toBe(500);
    const late = fakeRunner(() => outcome(output), { stepMs: 2000 });
    expect((await verifyResult(checked({ limitSeconds: 2 }), late)).verdict).toBe("timed-out");
    expect(late.requests.some(isCheck)).toBe(false);
    const slow = fakeRunner((r) => (isCheck(r) ? outcome("", { timedOut: true }) : outcome(output)));
    expect((await verifyResult(checked(), slow)).verdict).toBe("timed-out");
    const missing = fakeRunner((r) => (isCheck(r) ? outcome("", { exitCode: 1, error: "spawn node ENOENT" }) : outcome(output)));
    expect((await verifyResult(checked(), missing)).detail).toContain("did not start: spawn node ENOENT");
  });
});

describe("reportOfResults", () => {
  it("gives one line for each result and the count of the verified results", () => {
    const report = reportOfResults([
      { id: "result.a.one", verdict: "verified", detail: "The output has the hash of the record (4 bytes)." },
      { id: "result.a.two", verdict: "differs", detail: "The output has another hash." },
    ]);
    expect(report.split("\n")[0]).toBe("Verify gate: 1 of 2 results give the hash of their record.");
    expect(report).toContain("**differs**: `result.a.two`");
    expect(reportOfResults([])).toBe("Verify gate: this change has no result record to run.");
  });
});
