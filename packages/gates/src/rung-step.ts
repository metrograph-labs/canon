// One step of a rung (roadmap C115), in a fresh process that `node --import ./rung-report.ts` starts. The step reads
// the ontology in the folder of its first argument, does its work, and adds its facts to the report.
// Usage: node --import ./packages/gates/src/rung-report.ts packages/gates/src/rung-step.ts <root> cli <canon args...>
//        node --import ./packages/gates/src/rung-report.ts packages/gates/src/rung-step.ts <root> board
//        node --import ./packages/gates/src/rung-report.ts packages/gates/src/rung-step.ts <root> mcp
//        node --import ./packages/gates/src/rung-report.ts packages/gates/src/rung-step.ts <root> reads
//        node --import ./packages/gates/src/rung-report.ts packages/gates/src/rung-step.ts <root> calls
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { ontologyReader, planBoard, readOntology, recordText, runCli, targetsOf } from "@mark1russell7/canon-ontology";
import { createMcpServer } from "@mark1russell7/canon-mcp";
import { errorMessage } from "@mark1russell7/text";
import { createPrinter } from "@mark1russell7/text/print";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { callsOf, changedClaim, changedRecord, type IndexStore, readFacts, readsOf } from "./rung-reads.ts";
import { rungFacts } from "./rung-report.ts";

const USAGE = "Usage: node --import ./packages/gates/src/rung-report.ts packages/gates/src/rung-step.ts <root> <cli <canon args...> | board | mcp | reads | calls>";

/** This function gives the time of `work` in milliseconds, and its value. */
async function timed<T>(work: () => T | Promise<T>): Promise<[number, T]> {
  const start = performance.now();
  const value = await work();
  return [performance.now() - start, value];
}

/** The `cli` step: the canon CLI with its arguments. The output goes to a counter, so a large output costs no memory of the step. */
async function cliStep(root: string, args: readonly string[]): Promise<number> {
  let outBytes = 0;
  // V8 refuses a text of 2^29 characters, so the largest write must not grow with the count of targets
  let largestWriteBytes = 0;
  const write = (text: string): boolean => {
    const bytes = Buffer.byteLength(text);
    outBytes += bytes;
    largestWriteBytes = Math.max(largestWriteBytes, bytes);
    return true;
  };
  const out = { write };
  const code = await runCli([...args, "--root", root], createPrinter({ out, err: process.stderr }), root);
  rungFacts({ outBytes, largestWriteBytes });
  return code;
}

/** The `board` step: the read of the ontology, the target query and the plan of the board with no open issue. */
async function boardStep(root: string): Promise<number> {
  const [readMs, ontology] = await timed(() => readOntology(root, { derivedTargets: false }));
  const [queryMs, targets] = await timed(() => targetsOf(ontology));
  const [planMs, actions] = await timed(() => planBoard({ targets, issues: [], now: Date.now(), pulls: new Set() }));
  rungFacts({ readMs, queryMs, planMs, records: ontology.records.length, targets: targets.length, actions: actions.length });
  return 0;
}

/** The text of the first content of a tool answer, for its size. */
function answerBytes(answer: unknown): number {
  const content = (answer as { content?: readonly { text?: unknown }[] }).content ?? [];
  return content.reduce((sum, item) => sum + (typeof item.text === "string" ? Buffer.byteLength(item.text) : 0), 0);
}

/** The `mcp` step: the start of the MCP server, the list of the targets, a filtered list and the read of one target. */
async function mcpStep(root: string): Promise<number> {
  const [startMs, server] = await timed(() => createMcpServer({ root }));
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "canon-rungs", version: "0" });
  const [connectMs] = await timed(async () => {
    await server.connect(serverSide);
    await client.connect(clientSide);
  });
  try {
    const call = (name: string, args: Record<string, unknown>) => client.callTool({ name, arguments: args }, undefined, { timeout: 600_000 });
    const [listMs, list] = await timed(() => call("list_targets", { limit: 20 }));
    const [filterMs, filtered] = await timed(() => call("list_targets", { gap: "test-gate", claimable: true, limit: 20 }));
    const answer = (list.structuredContent ?? {}) as { total?: unknown; targets?: readonly { id?: unknown }[] };
    const first = answer.targets?.[0]?.id;
    if (list.isError === true || typeof first !== "string") throw new Error("list_targets gave no target");
    const [getMs, got] = await timed(() => call("get_target", { id: first }));
    if (filtered.isError === true || got.isError === true) throw new Error("a tool of the MCP server gave an error");
    rungFacts({
      startMs,
      connectMs,
      listMs,
      filterMs,
      getMs,
      total: typeof answer.total === "number" ? answer.total : 0,
      listBytes: answerBytes(list),
      getBytes: answerBytes(got),
    });
    return 0;
  } finally {
    await client.close();
    await server.close();
  }
}

/** The `calls` step: the count of the function calls of the target query. The count of the calls makes the query slower, so its time is no measure. */
function callsStep(root: string): number {
  const ontology = readOntology(root, { derivedTargets: false });
  const { value, calls } = callsOf(() => targetsOf(ontology));
  rungFacts({ targets: value.length, queryCalls: calls });
  return 0;
}

/** This function makes a store of an index in a folder, as the site has it. */
function folderStore(folder: string): IndexStore {
  return {
    write: (path, text) => {
      mkdirSync(dirname(join(folder, path)), { recursive: true });
      writeFileSync(join(folder, path), text);
    },
    read: (path) => {
      try {
        return readFileSync(join(folder, path), "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
        throw error;
      }
    },
    paths: () => readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".json")).map((name) => name.replaceAll("\\", "/")),
  };
}

/**
 * The `reads` step: each read of the target index in a folder, and a change of one claim in the records. The change has
 * two costs: the read of the ontology after it, and the files of the index that differ. The step puts the record back.
 */
async function readsStep(root: string): Promise<number> {
  const read = ontologyReader(root);
  const [firstMs, first] = await timed(read);
  const [againMs, again] = await timed(read);
  const change = changedRecord(first.ontology.records);
  if (change === undefined) throw new Error("the ontology has no function");
  const file = join(root, change.path);
  const before = readFileSync(file);
  let claimMs: number;
  let claimFiles: number;
  try {
    writeFileSync(file, recordText(changedClaim(change.record)));
    const [ms, changed] = await timed(read);
    claimMs = ms;
    claimFiles = changed.filesRead;
  } finally {
    writeFileSync(file, before);
  }
  const folder = mkdtempSync(join(tmpdir(), "rung-index-"));
  try {
    const reads = await readsOf(first.ontology, { store: folderStore(folder) });
    rungFacts({ firstMs, firstFiles: first.filesRead, againMs, againFiles: again.filesRead, claimMs, claimFiles, ...readFacts(reads) });
    return 0;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const [root, step, ...rest] = process.argv.slice(2);
try {
  if (root === undefined || step === undefined) throw new Error(USAGE);
  if (step === "cli") process.exitCode = await cliStep(root, rest);
  else if (step === "board") process.exitCode = await boardStep(root);
  else if (step === "mcp") process.exitCode = await mcpStep(root);
  else if (step === "reads") process.exitCode = await readsStep(root);
  else if (step === "calls") process.exitCode = callsStep(root);
  else throw new Error(USAGE);
} catch (error) {
  process.stderr.write(`rung-step: ${errorMessage(error)}\n`);
  process.exitCode = 1;
}
