import { execFile } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { startNodeContext } from "@mark1russell7/otel-ts/node/context";
import { factSetRecord, type FactRow, readFactRows, readOntology } from "@mark1russell7/canon-ontology";
import { valuesRead } from "@mark1russell7/canon-ontology/fixtures";
import { seedOf } from "@mark1russell7/rigor-generators";
import { captureTelemetry } from "@mark1russell7/rigor-testkit/otel";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { drawSample, groupOf, type Judgment, type KindReview, populationProblems, readReview, reviewProblems, reviewTable, scoreOf } from "./kind-review.ts";
import { kindReviewProcedures, REVIEW_FOLDER } from "./kind-review-procedures.ts";
import { runProcedure } from "./typed-procedure.ts";

const ROOT = resolve(import.meta.dirname, "../../..");
const FOLDER = join(ROOT, REVIEW_FOLDER);
const FILES = readdirSync(FOLDER).filter((name) => name.endsWith(".json")).sort();
const MAIN = join(import.meta.dirname, "kind-review-main.ts");

/** This function gives `count` judgments. The first `good` targets are good. */
function judgmentsOf(count: number, good: number): Judgment[] {
  return Array.from({ length: count }, (_, index) => ({ key: `k-${String(index)}`, right: true, new: index < good, possible: true, evidence: "a test", ...(index < good ? {} : { fault: "known" }) }));
}

/** This function gives a review with `count` judgments of which `good` are good. */
function reviewOf(count: number, good: number): KindReview {
  const population = judgmentsOf(count, 0).map(({ key }) => key);
  const plan = { population, seed: "test", size: count, grouped: false };
  const sample = drawSample(plan);
  return {
    ...plan,
    kind: "target-kind.octocat.a",
    round: 1,
    planned: "2026-12-28",
    set: { id: "fact-set.a", sha256: "0".repeat(64) },
    floor: 0.5,
    prediction: { least: 0, most: 3, verdict: "drop", fault: "known", against: "a test" },
    sample,
    judgments: judgmentsOf(count, good).map((judged, index) => ({ ...judged, key: sample[index] ?? "" })),
  };
}

describe("the draw of a review", () => {
  it("does not change with the order of the keys, and has no key two times", () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.stringMatching(/^[a-z]{1,6}\.[a-z]{1,2}$/u), { minLength: 1, maxLength: 40 }), fc.integer({ min: 1, max: 12 }), fc.boolean(), (population, size, grouped) => {
        const sample = drawSample({ population, seed: "s", size, grouped });
        expect(drawSample({ population: [...population].reverse(), seed: "s", size, grouped })).toEqual(sample);
        expect(new Set(sample).size).toBe(sample.length);
        expect(sample.every((key) => population.includes(key))).toBe(true);
        const groups = new Map<string, number>();
        for (const key of population) groups.set(groupOf(key), (groups.get(groupOf(key)) ?? 0) + 1);
        expect(sample).toHaveLength(grouped ? [...groups.values()].reduce((sum, count) => sum + Math.min(size, count), 0) : Math.min(size, population.length));
      }),
      { seed: seedOf("kind-review/draw") },
    );
  });

  it("reads each key a fixed count of times, also when one group has all the keys", () => {
    const [small, large] = [1_000, 10_000].map((count) => {
      const population = Array.from({ length: count }, (_, index) => `one.k${String(index)}`);
      return valuesRead(() => drawSample({ population, seed: "s", size: 5, grouped: true }));
    }) as [number, number];
    expect(small).toBeGreaterThanOrEqual(1_000);
    // A group that is copied for each key reads 100 times the values
    expect(large).toBeLessThanOrEqual(12 * small);
  });

  it("changes with the seed", () => {
    const population = judgmentsOf(40, 0).map(({ key }) => key);
    const draws = ["a", "b"].map((seed) => drawSample({ population, seed, size: 10, grouped: false }));
    expect(draws[0]).not.toEqual(draws[1]);
  });
});

describe("the verdict of a review", () => {
  it("has the limits of the plan", () => {
    const verdicts = (count: number): string[] => Array.from({ length: count + 1 }, (_, good) => scoreOf(reviewOf(count, good)).verdict);
    expect(verdicts(15)).toEqual([...Array.from({ length: 4 }, () => "drop"), ...Array.from({ length: 8 }, () => "change"), ...Array.from({ length: 4 }, () => "keep")]);
    expect(verdicts(14)).toEqual([...Array.from({ length: 4 }, () => "drop"), ...Array.from({ length: 7 }, () => "change"), ...Array.from({ length: 4 }, () => "keep")]);
  });

  it("tells if the prediction holds, and counts each fault", () => {
    expect(scoreOf(reviewOf(15, 3))).toMatchObject({ good: 3, judged: 15, predicted: true, faults: [{ fault: "known", count: 12 }] });
    expect(scoreOf(reviewOf(15, 4)).predicted).toBe(false);
  });

  it("refuses another sample, a judgment that is not there, and a fault on the wrong target", () => {
    const review = reviewOf(5, 2);
    expect(reviewProblems(review)).toEqual([]);
    expect(reviewProblems({ ...review, sample: [...review.sample].reverse(), judgments: [] })).toHaveLength(1);
    expect(reviewProblems({ ...review, judgments: review.judgments.slice(1) })).toHaveLength(1);
    const [first, ...rest] = review.judgments;
    if (first === undefined) throw new Error("The review has no judgment.");
    expect(reviewProblems({ ...review, judgments: [{ ...first, fault: "known" }, ...rest] })).toEqual([`The good target ${first.key} has a class of fault.`]);
    expect(reviewProblems({ ...review, judgments: [{ ...first, right: false }, ...rest] })).toEqual([`The target ${first.key} is not good, and it has no class of fault.`]);
  });
});

describe("the reviews of the repository", () => {
  it.each(FILES)("%s has the draw of its seed and one judgment for each target", (name) => {
    expect(reviewProblems(readReview(readFileSync(join(FOLDER, name), "utf8")))).toEqual([]);
  });

  it("each population is the keys of its fact set, while the set has the hash of the review", () => {
    const sets = readOntology(ROOT, { derivedTargets: false }).records.flatMap(({ record }) => {
      const rows = record.kind === "fact-set" ? readFactRows(record) : [];
      return typeof rows === "string" || rows.length === 0 ? [] : [{ id: record.id, sha256: String(record.attrs["sha256"]), keys: rows.map((row) => row.key) }];
    });
    for (const name of FILES) {
      const review = readReview(readFileSync(join(FOLDER, name), "utf8"));
      expect(sets.flatMap((set) => populationProblems(review, set))).toEqual([]);
    }
    const [set] = sets;
    if (set === undefined) throw new Error("The ontology has no fact set.");
    // A population with one key less is the fault that this gate must catch.
    expect(populationProblems({ set, population: set.keys.slice(1) }, set)).toHaveLength(1);
    expect(populationProblems({ set: { ...set, sha256: "0".repeat(64) }, population: [] }, set)).toEqual([]);
  });

  it("docs/KIND-REVIEWS.md has the table and the verdict that the judgments give", () => {
    const page = readFileSync(join(ROOT, "docs", "KIND-REVIEWS.md"), "utf8");
    for (const name of FILES) {
      const review = readReview(readFileSync(join(FOLDER, name), "utf8"));
      expect(page).toContain(name);
      if (review.judgments.length > 0) expect(page).toContain(reviewTable(review));
    }
  });
});

/** This function writes three rows of cloned code and their kind to `folder`. The program of the kind fails at the row `b`. */
function writeBadRow(folder: string): void {
  cpSync(join(ROOT, "schema"), join(folder, "schema"), { recursive: true });
  for (const kind of ["target-kind", "fact-set"]) mkdirSync(join(folder, "ontology", kind), { recursive: true });
  const file = "ontology/target-kind/mark1russell7.clone-classes.json";
  cpSync(join(ROOT, file), join(folder, file));
  const facts = { name: "walk", nodes: 300, copies: 2, places: "two files", homed: true, home: "acme/app", repository: "acme/app" };
  const rows: readonly FactRow[] = [{ key: "a", facts }, { key: "b", facts: { homed: true } }, { key: "c", facts }];
  writeFileSync(join(folder, "ontology/fact-set/clone-classes.json"), JSON.stringify(factSetRecord({ name: "clone-classes", title: "T", sources: ["source.codeatlas"], rows })));
}

describe("the procedures of a review", () => {
  it("give a span and a duration for each call, a log record of its result, and an error record for a problem", async () => {
    const capture = captureTelemetry();
    const done = (): Promise<void> => Promise.resolve();
    const toCapture = { onStart: () => undefined, onEnd: (span: Parameters<typeof capture.spanExporter.export>[0][number]) => capture.spanExporter.export([span], () => undefined), forceFlush: done, shutdown: done };
    const context = startNodeContext({ serviceName: "canon-kind-reviews", spanProcessors: [toCapture], meterProvider: () => capture.meterProvider, loggerProvider: () => capture.loggerProvider });
    const folder = mkdtempSync(join(tmpdir(), "kind-review-"));
    try {
      const file = join(folder, "a-1.json");
      writeFileSync(file, JSON.stringify(reviewOf(5, 0)));
      expect(await runProcedure(kindReviewProcedures.verdict, { file })).toMatchObject({ verdict: "drop", good: 0, judged: 5, problems: [] });
      writeFileSync(file, JSON.stringify({ ...reviewOf(5, 0), seed: "other" }));
      expect((await runProcedure(kindReviewProcedures.verdict, { file })).problems).toHaveLength(1);
      await expect(runProcedure(kindReviewProcedures.verdict, { file: join(folder, "none.json") })).rejects.toThrow();
      await runProcedure(kindReviewProcedures.draw, { root: ROOT, set: "fact-set.computation-ranges", seed: "s", size: 1, grouped: true });
      await expect(runProcedure(kindReviewProcedures.draw, { root: ROOT, set: "fact-set.none", seed: "s", size: 1, grouped: true })).rejects.toThrow("no record");
      const kind = "target-kind.mark1russell7.computation-ranges";
      await runProcedure(kindReviewProcedures.dryRun, { root: ROOT, kind, seed: "s", size: 1 });
      await expect(runProcedure(kindReviewProcedures.dryRun, { root: ROOT, kind: "target-kind.none.a", seed: "s", size: 1 })).rejects.toThrow("no target kind");
      // The program fails at one row. The dry run counts the other rows, and it tells the count of the failures.
      writeBadRow(folder);
      const part = await runProcedure(kindReviewProcedures.dryRun, { root: folder, kind: "target-kind.mark1russell7.clone-classes", seed: "s", size: 9 });
      expect(part).toMatchObject({ targets: 2, failed: 1 });
      expect(part.examples).toHaveLength(2);
      await runProcedure(kindReviewProcedures.range, { key: "wikipedia-grimm.grimm-conjecture.n-3000-3100" });
      await expect(runProcedure(kindReviewProcedures.range, { key: "none.n-1001-2000" })).rejects.toThrow("No program");
      const spans = await capture.spans();
      const points = await capture.metricPoints();
      const logs = await capture.logRecords();
      for (const [name, failed, body, count] of [
        ["verdict", [false, false, true], "the verdict of a review", 2],
        ["draw", [false, true], "the draw of a review", 1],
        ["dryRun", [false, true, false], "the dry run of a kind", 2],
        ["range", [false, true], "the check of a range", 1],
      ] as const) {
        const own = spans.filter((span) => span.name === `kindReviews.${name}`);
        expect(own.map((span) => span.status.code === 2), name).toEqual(failed);
        expect(points.some((point) => point.attributes["rpc.method"] === `kindReviews.${name}` && point.name.endsWith("duration")), name).toBe(true);
        expect(logs.filter((record) => record.body === body), name).toHaveLength(count);
      }
      expect(logs.filter((record) => record.severityText === "ERROR").map((record) => record.body)).toEqual(["the review has a problem", "the program of a kind fails at a record"]);
      expect(logs.find((record) => record.body === "the program of a kind fails at a record")?.attributes["record"]).toBe("fact.clone-classes.b");
    } finally {
      await context.shutdown();
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it("draw reads the rows of a fact set, and refuses a set that is not there", async () => {
    const draw = await runProcedure(kindReviewProcedures.draw, { root: ROOT, set: "fact-set.computation-ranges", seed: "s", size: 1, grouped: true });
    expect(draw.sample).toEqual(drawSample({ population: draw.population, seed: "s", size: 1, grouped: true }));
    await expect(runProcedure(kindReviewProcedures.draw, { root: ROOT, set: "fact-set.none", seed: "s", size: 2, grouped: false })).rejects.toThrow("no record");
  });

  // Each kind has its own test, because a dry run reads the whole ontology. Three of them in one test took 76 % of its CPU budget in CI.
  it.each([
    ["property-tests", "exports-without-property"],
    ["clone-classes", "clone-classes"],
    ["computation-ranges", "computation-ranges"],
  ])("dryRun of %s counts one target for each row of its fact set, and shows a draw of the seed", async (name, set) => {
    const kind = `target-kind.mark1russell7.${name}`;
    const rows = readOntology(ROOT, { derivedTargets: false }).records.find(({ record }) => record.id === `fact-set.${set}`)?.record.attrs["rows"] as readonly unknown[];
    const run = await runProcedure(kindReviewProcedures.dryRun, { root: ROOT, kind, seed: "s", size: 2 });
    expect(run).toMatchObject({ kind, targets: rows.length, failed: 0 });
    expect(new Set(run.examples.map((example) => example.id)).size).toBe(Math.min(2, rows.length));
    expect(run.examples.every((example) => example.id.startsWith("target.") && example.title !== "" && example.acceptance !== "")).toBe(true);
  });

  it("range settles the range of a row, and a statement with no program is an error", async () => {
    const key = "wikipedia-pollocks-conjecture.pollock-tetrahedral-salzer-levine.n-343800-343900";
    expect(await runProcedure(kindReviewProcedures.range, { key })).toMatchObject({ holds: false, failsAt: 343_867 });
    await expect(runProcedure(kindReviewProcedures.range, { key: "oeis-157237.conjecture.n-1001-2000" })).rejects.toThrow("No program");
  });

  it("the command shows each other file when one file is not there", async () => {
    const folder = mkdtempSync(join(tmpdir(), "kind-review-"));
    try {
      const file = join(folder, "b-1.json");
      writeFileSync(file, JSON.stringify(reviewOf(5, 0)));
      const failed = promisify(execFile)(process.execPath, [MAIN, "verdict", join(folder, "none.json"), file]);
      await expect(failed).rejects.toMatchObject({ code: 1, stdout: expect.stringContaining("## target-kind.octocat.a, round 1") as string, stderr: expect.stringContaining("none.json") as string });
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it("the command shows the targets of a kind, and exits with 1 when the program fails at a record", async () => {
    const folder = mkdtempSync(join(tmpdir(), "kind-review-"));
    try {
      writeBadRow(folder);
      const failed = promisify(execFile)(process.execPath, [MAIN, "targets", folder, "--kind", "target-kind.mark1russell7.clone-classes", "--seed", "s", "--size", "1"]);
      await expect(failed).rejects.toMatchObject({ code: 1, stdout: expect.stringContaining('"failed": 1') as string });
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it("the command exits with 1 for a review with another sample", async () => {
    const folder = mkdtempSync(join(tmpdir(), "kind-review-"));
    try {
      const file = join(folder, "a-1.json");
      writeFileSync(file, JSON.stringify({ ...reviewOf(5, 0), seed: "other" }));
      await expect(promisify(execFile)(process.execPath, [MAIN, "verdict", file])).rejects.toMatchObject({ code: 1 });
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
