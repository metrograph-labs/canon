import { execFile } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { GRAMMAR_FILE, type Ontology, openTargetIndex, readOntology, RECORD_SCHEMA_FILE } from "@mark1russell7/canon-ontology";
import { startNodeContext } from "@mark1russell7/otel-ts/node/context";
import { captureTelemetry } from "@mark1russell7/rigor-testkit/otel";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rungProcedures } from "./rung-procedures.ts";
import { runProcedure } from "./typed-procedure.ts";
import { holds, type RungPredictions, scoreTable, timeTable } from "./rung-predictions.ts";
import { callsOf, changedClaim, factProblems, READ_OPS, readFacts, readProblems, readsOf, readTable, type RungCount, type RungReads } from "./rung-reads.ts";
import { RUNG_FORMAT, type RungLine, rungOntology, rungParts } from "./rungs.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..");
const MAIN = join(import.meta.dirname, "rungs-main.ts");
/** A small chunk gives a small rung many chunks, so a full scan shows in its files. */
const CHUNK = 25;

/** This function gives two rungs with the same reads, whose calls grow with the power `growth` of the records. */
function twoRungs(reads: RungReads, growth = 1): readonly RungCount[] {
  return [1, 10].map((factor) => ({ ...reads, goal: 1000 * factor, targets: reads.targets * factor, records: 1000 * factor, calls: 5000 * factor ** growth }));
}

/** This function opens an index whose read of one target gets each target, as before the files of the ids. */
const openWithScan: typeof openTargetIndex = async (read, options) => {
  const reader = await openTargetIndex(read, options);
  return { ...reader, get: async (id) => (await reader.page({ limit: Number.POSITIVE_INFINITY })).targets.find((target) => target.id === id) };
};

describe("the counts of the reads", () => {
  let ontology: Ontology;
  let good: RungReads;
  beforeAll(async () => {
    // The smallest rung is the real records with the first rows of each fact set
    ontology = rungOntology(rungParts(readOntology(ROOT, { derivedTargets: false }), 1, "reads"), "reads");
    good = await readsOf(ontology, { chunk: CHUNK });
  });

  it("gives each read with its plan, and no read gets all targets", () => {
    expect(good.reads.map((read) => read.op)).toEqual([...READ_OPS]);
    const chunks = Math.ceil(good.targets / CHUNK);
    expect(chunks).toBeGreaterThan(10);
    for (const { op, plan, files, most } of good.reads) {
      expect(plan).toHaveLength(files);
      expect(files, op).toBeLessThanOrEqual(most);
    }
    const planOf = (op: string): readonly string[] => good.reads.find((read) => read.op === op)?.plan ?? [];
    expect(planOf("count")).toEqual(["facets/gap.json"]);
    expect(planOf("page")).toEqual(["targets/00000.json"]);
    expect(planOf("one target").map((path) => path.split("/")[0])).toEqual(["ids", "targets"]);
    expect(planOf("change")).toContain("index.json");
    expect(readProblems(twoRungs(good), CHUNK)).toEqual([]);
  });

  it("refuses a read that scans all targets, and its plan has each chunk", async () => {
    const scan = await readsOf(ontology, { chunk: CHUNK, open: openWithScan });
    const problems = readProblems(twoRungs(scan), CHUNK);
    expect(problems.filter((problem) => problem.startsWith("one target: ")).length).toBeGreaterThan(0);
    expect(problems.every((problem) => problem.startsWith("one target: "))).toBe(true);
    expect(problems[0]).toContain("The limit is 2. The plan: targets/00000.json, targets/00001.json, targets/00002.json and more.");
  });

  it("refuses calls that grow faster than the records, a read with no count, and one rung alone", () => {
    expect(readProblems(twoRungs(good, 1.8), CHUNK)).toEqual(["the target query: its calls grow with the power 1.80 of the records, from 1000 to 10000 records. The limit is 1.15."]);
    expect(readProblems(twoRungs({ ...good, reads: good.reads.slice(1) }), CHUNK)[0]).toMatch(/^open: no count at /);
    expect(readProblems([], CHUNK)).toEqual(["The gate has 0 rungs, and it needs 2."]);
  });

  it("holds the counts of the lines of a rung of CI, and refuses a line with a scan or with no count", () => {
    const line = (facts: Readonly<Record<string, number>>): RungLine => ({ format: RUNG_FORMAT, rung: 1000, step: "reads", round: 1, facts });
    const facts = { ...readFacts(good), claimFiles: 1, againFiles: 0 };
    expect(factProblems([line(facts)])).toEqual([]);
    expect(factProblems([line({ ...facts, "one-targetFiles": 60, claimFiles: 1200 })])).toEqual(["reads: one-targetFiles is 60 at 1,000 targets. The limit is 2.", "reads: claimFiles is 1,200 at 1,000 targets. The limit is 1."]);
    expect(factProblems([line({ targets: 1000 })])).toContain("reads: no openFiles at 1,000 targets.");
    expect(factProblems([])).toEqual([]);
  });

  it("holds the growth of the calls between the lines of two rungs of CI", () => {
    const line = (rung: number, queryCalls: number): RungLine => ({ format: RUNG_FORMAT, rung, step: "calls", round: 1, facts: { targets: rung, queryCalls } });
    expect(factProblems([line(1000, 1000), line(10_000, 10 ** 4.1)])).toEqual([]);
    expect(factProblems([line(10_000, 10 ** 4.25), line(1000, 1000)])).toEqual(["the target query: its calls grow with the power 1.25 of the targets, from 1000 to 10000 targets. The limit is 1.15."]);
  });

  it("lets a search get one file for each word and one chunk for each target of its page, and no more", () => {
    const search = (files: number, most: number): RungReads => ({ ...good, reads: good.reads.map((read) => (read.op === "search" ? { ...read, files, most } : read)) });
    expect(readProblems(twoRungs(search(27, 27)), CHUNK)).toEqual([]);
    expect(readProblems(twoRungs(search(28, 27)), CHUNK)[0]).toContain("search: 28 files");
    const line = (reads: RungReads): RungLine => ({ format: RUNG_FORMAT, rung: 1000, step: "reads", round: 1, facts: { ...readFacts(reads), claimFiles: 1, againFiles: 0 } });
    expect(factProblems([line(search(27, 27))])).toEqual([]);
    expect(factProblems([line(search(28, 27))])).toEqual(["reads: searchFiles is 28 at 1,000 targets. The limit is 27."]);
  });

  it("scores the predicted times against the median of the rounds, and gives no table with no time", () => {
    const ms = Object.fromEntries(READ_OPS.map((op) => [op, 10])) as RungPredictions["rungs"][number]["ms"];
    const predictions: RungPredictions = { date: "2026-12-28", reason: "", rungs: [{ goal: 1000, reads: {} as RungPredictions["rungs"][number]["reads"], calls: 1, ms }] };
    const line = (round: number, facts: Readonly<Record<string, number>>): RungLine => ({ format: RUNG_FORMAT, rung: 1000, step: "reads", round, facts });
    const text = timeTable(predictions, [line(1, { pageMs: 9, claimMs: 90 }), line(2, { pageMs: 11, claimMs: 110 })]) ?? "";
    expect(text).toMatch(/\| 1,000 \| page \| .* \| holds \|/);
    expect(text).toMatch(/\| 1,000 \| change \| .* \| wrong \|/);
    expect(text).toContain("1 of 2 predicted times hold");
    expect(timeTable(predictions, [])).toBeUndefined();
  });

  it("changes one claim of a record, and keeps the rest", () => {
    const record = { id: "function.a", kind: "function", attrs: { name: "a", summary: "b" } };
    expect(changedClaim(record)).toEqual({ ...record, attrs: { name: "a changed", summary: "b" } });
  });

  it("writes the table, and tells which predictions hold", () => {
    const rungs = twoRungs(good);
    expect(readTable(rungs)).toContain(`| Read | ${good.targets.toLocaleString("en-US")} targets |`);
    const reads = Object.fromEntries(good.reads.map((read) => [read.op, { files: read.files, rows: read.rows }])) as RungPredictions["rungs"][number]["reads"];
    const ms = Object.fromEntries(READ_OPS.map((op) => [op, 1])) as RungPredictions["rungs"][number]["ms"];
    const text = scoreTable({ date: "2026-12-28", reason: "", rungs: [{ goal: 1000, reads, calls: 50_000, ms }] }, rungs);
    expect(text).toContain("| 1,000 | calls of the target query | 50,000 | 5,000 | wrong |");
    expect(text).toContain("| 10,000 | no prediction | | | |");
    expect(text).toContain(`${String(2 * READ_OPS.length)} of ${String(2 * READ_OPS.length + 1)} predictions hold`);
    expect([holds(0, 0), holds(0, 1), holds(100, 149), holds(151, 100)]).toEqual([true, false, true, false]);
  });
});

describe("the count of the calls", () => {
  it("counts each call of the scripts, also with a filter in a loop", () => {
    const edges = Array.from({ length: 200 }, (_, index) => index);
    // The filter of all relations for each record is the old fault of the query: 200 records make 40,000 calls
    const { value, calls } = callsOf(() => edges.map((from) => edges.filter((edge) => edge === from).length));
    expect(value).toHaveLength(200);
    expect(calls).toBeGreaterThanOrEqual(40_000);
    expect(calls).toBeLessThan(45_000);
  });
});

/** This function starts the context of a Node program, with the three signals in the memory of a capture. */
function telemetry(): { readonly capture: ReturnType<typeof captureTelemetry>; readonly stop: () => Promise<void> } {
  const capture = captureTelemetry();
  const done = (): Promise<void> => Promise.resolve();
  const toCapture = { onStart: () => undefined, onEnd: (span: Parameters<typeof capture.spanExporter.export>[0][number]) => capture.spanExporter.export([span], () => undefined), forceFlush: done, shutdown: done };
  const context = startNodeContext({ serviceName: "canon-rungs", spanProcessors: [toCapture], meterProvider: () => capture.meterProvider, loggerProvider: () => capture.loggerProvider });
  return { capture, stop: () => context.shutdown() };
}

describe("the procedures of the rungs", () => {
  /** A folder with the records of some kinds. The signals of a call do not change with the size, and the tests above count the real records. */
  const small = mkdtempSync(join(tmpdir(), "rung-small-"));
  beforeAll(() => {
    for (const path of [GRAMMAR_FILE, RECORD_SCHEMA_FILE, ...["function", "area", "repository"].map((kind) => join("ontology", kind))]) cpSync(join(ROOT, path), join(small, path), { recursive: true });
  });
  afterAll(() => {
    rmSync(small, { recursive: true, force: true });
  });

  it("gives a span for each call and each read, a log record for each cost, and the duration as a metric", async () => {
    const { capture, stop } = telemetry();
    try {
      const { rungs, problems } = await runProcedure(rungProcedures.count, { root: small, goals: [1], seed: "reads" });
      expect(rungs).toHaveLength(1);
      expect(problems).toEqual(["The gate has 1 rungs, and it needs 2."]);
      const spans = await capture.spans();
      const call = spans.find((span) => span.name === "rungs.count");
      const reads = spans.filter((span) => span.name.startsWith("rungs.read "));
      expect(reads.map((span) => span.name)).toEqual(READ_OPS.map((op) => `rungs.read ${op}`));
      expect(new Set(reads.map((span) => span.spanContext().traceId))).toEqual(new Set([call?.spanContext().traceId]));
      expect((await capture.metricPoints()).some((point) => point.attributes["rpc.method"] === "rungs.count" && point.name.endsWith("duration"))).toBe(true);
      const logs = await capture.logRecords();
      expect(logs.filter((record) => record.body === "read of the target index")).toHaveLength(READ_OPS.length);
      expect(logs.some((record) => record.severityText === "ERROR")).toBe(true);
    } finally {
      await stop();
    }
  });

  it("gives an error for a folder with no ontology, and its span has the error", async () => {
    const { capture, stop } = telemetry();
    try {
      await expect(runProcedure(rungProcedures.shape, { root: join(ROOT, "docs") })).rejects.toThrow();
      expect((await capture.spans()).find((span) => span.name === "rungs.shape")?.status.code).toBe(2);
    } finally {
      await stop();
    }
  });
});

describe("the two small rungs", () => {
  // The child process counts the calls of the query, so its coverage mode does not change the process of the tests
  it("hold the gate of the counts at 1,000 and 10,000 targets", { timeout: 180_000 }, async () => {
    const { stdout } = await promisify(execFile)(process.execPath, [MAIN, "count", ROOT, "--goals", "1000 10000"], { maxBuffer: 2 ** 24, env: { ...process.env, GITHUB_STEP_SUMMARY: "" } });
    expect(stdout).toContain("The gate of the counts passes.");
  });
});
