import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findRoot } from "@mark1russell7/canon-ontology";
import { afterAll, describe, expect, it } from "vitest";

const root = findRoot(import.meta.dirname) ?? ".";
const folder = mkdtempSync(join(tmpdir(), "canon-target-gate-"));
afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

/** The text of a target: it names the record. */
const text = { tag: "app", op: "concat", args: [{ tag: "lit", value: "The gate reads " }, { tag: "ref", path: ["id"] }] };
const lit = (value: unknown): unknown => ({ tag: "lit", value });
/** A program that gives a target at each repository. */
const program = {
  tag: "rec",
  fields: { title: text, home: lit("metrograph-labs/canon"), size: lit("S"), acceptance: { tag: "rec", fields: { text, checks: lit(["A check passes."]) } }, why: lit("A test.") },
};

/**
 * This function starts the entry of the gate for a pull request that adds the target kind `id`. With `start`, the gate has a
 * token, and Node.js imports the module `start` before the entry.
 */
async function gate(id: string, start?: string): Promise<string> {
  const head = mkdtempSync(join(folder, "head-"));
  mkdirSync(join(head, "ontology", "target-kind"), { recursive: true });
  writeFileSync(join(head, "ontology", "target-kind", "ann.reads.json"), JSON.stringify({ id, kind: "target-kind", attrs: { title: "Reads", subject: "repository", why: "A test.", proposer: "ann", program: JSON.stringify(program) } }));
  const event = join(head, "event.json");
  const repo = { full_name: "metrograph-labs/canon" };
  writeFileSync(event, JSON.stringify({ pull_request: { number: 1, changed_files: 1, body: "Kind: target-kind.ann.reads", user: { login: "ann", type: "User" }, head: { ref: "kind", repo: { full_name: "ann/canon" } }, base: { repo } } }));
  // With no token the gate cannot read the files, so it sends no request and it refuses the pull request
  const env = { PATH: process.env["PATH"], GITHUB_EVENT_PATH: event, ...(start === undefined ? {} : { GITHUB_TOKEN: "token-for-a-test" }) };
  const first = start === undefined ? [] : ["--import", start];
  return new Promise((resolve) => {
    execFile(process.execPath, [...first, join(import.meta.dirname, "pr-target-main.ts"), root, head], { env }, (_error, stdout) => {
      resolve(stdout);
    });
  });
}

describe("the entry of the target gate", { timeout: 60_000 }, () => {
  it("writes the count of the targets of a new kind as a notice, after the report", async () => {
    const lines = (await gate("target-kind.ann.reads")).split("\n");
    const notice = lines.findIndex((line) => /^::notice title=Targets of a target kind::target-kind\.ann\.reads gives [1-9]\d* targets over the records of the base branch, [1-9]\d* with a home\.$/u.test(line));
    const pause = /^::stop-commands::(.+)$/u.exec(lines[0] ?? "")?.[1];
    expect(pause).toMatch(/^[0-9a-f-]{36}$/u);
    expect(notice).toBeGreaterThan(lines.indexOf(`::${pause ?? ""}::`));
  });

  it("writes no notice from the id of a record of the pull request", async () => {
    const lines = (await gate("target-kind.ann.reads\n::notice title=Targets of a target kind::forged")).split("\n");
    const end = lines.indexOf(`::${/^::stop-commands::(.+)$/u.exec(lines[0] ?? "")?.[1] ?? ""}::`);
    expect(end).toBeGreaterThan(0);
    expect(lines.slice(end).filter((line) => line.startsWith("::notice"))).toEqual([]);
    expect(lines.slice(0, end).some((line) => line.endsWith("::forged`: known") || line.includes("::forged"))).toBe(true);
  });

  /** This function gives a module that gives `answers` to the lookups in turn, and sends each request of GitHub to the local port `port`. */
  function falseNetwork(answers: readonly string[], port: number): string {
    const file = join(mkdtempSync(join(folder, "network-")), "network.mjs");
    writeFileSync(file, `import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { syncBuiltinESMExports } from "node:module";
const answers = ${JSON.stringify(answers)};
dns.lookup = async () => [{ address: answers.length > 1 ? answers.shift() : answers[0], family: 4 }];
https.request = ({ method, path }, answer) => http.request({ method, path, host: "127.0.0.1", port: ${String(port)} }, answer);
syncBuiltinESMExports();
`);
    return file;
  }

  it("counts the new lookups of a wrong address as a notice, and gives no such notice for a good address", async () => {
    const server = createServer((_request, response) => response.setHeader("content-type", "application/json").end(JSON.stringify([{ filename: "ontology/target-kind/ann.reads.json" }])));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const { port } = server.address() as AddressInfo;
      const [wrong, good] = await Promise.all([gate("target-kind.ann.reads", falseNetwork(["127.0.0.2", "140.82.112.5"], port)), gate("target-kind.ann.reads", falseNetwork(["140.82.112.5"], port))]);
      expect(wrong).toMatch(/^::notice title=New lookups of a host::.* by their outcome: again 1, recovered 1\.$/mu);
      expect(good).not.toContain("New lookups of a host");
      for (const text of [wrong, good]) expect(text).not.toContain("::error::The read of the files");
    } finally {
      server.close();
    }
  });
});
