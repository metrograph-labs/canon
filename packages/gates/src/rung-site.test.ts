import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startNodeContext } from "@mark1russell7/otel-ts/node/context";
import { captureTelemetry } from "@mark1russell7/rigor-testkit/otel";
import fc from "fast-check";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { costLaws } from "./rung-laws.ts";
import { STANDARD_RUNNER } from "./rung-limits.ts";
import { rungProcedures } from "./rung-procedures.ts";
import { largestByPart, SITE_FACTOR, siteDrift, siteProblems, siteRead, type SiteSizes, siteSizesOf, siteText, withRuns } from "./rung-site.ts";
import { RUNG_FORMAT, type RungLine } from "./rungs.ts";
import { runProcedure } from "./typed-procedure.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..");
const FILE = JSON.parse(readFileSync(join(import.meta.dirname, "..", "data", "site-size.json"), "utf8")) as SiteSizes;

/** The sizes of the site with plain JSON files, from the run of the rungs of 2026-12-29. */
const PLAIN = [
  { targets: 1089, bytes: 7_130_317 },
  { targets: 9958, bytes: 53_477_376 },
  { targets: 30_049, bytes: 159_068_979 },
  { targets: 99_915, bytes: 526_814_782 },
];

/** This function gives the line of the payload of a rung. */
function payload(rung: number, facts: Readonly<Record<string, number>>): RungLine {
  return { format: RUNG_FORMAT, rung, step: "payload", round: 0, facts };
}

/** This function gives the value of a result, or throws its error. */
function valueOf<T>(result: { readonly tag: "ok"; readonly value: T } | { readonly tag: "err"; readonly error: string }): T {
  if (result.tag === "err") throw new Error(result.error);
  return result.value;
}

describe("the size of the site against its store", () => {
  it("is within the limit for the real count of targets, from the file of the sizes", async () => {
    const { today, read, problems } = await runProcedure(rungProcedures.site, { root: ROOT, sizes: withRuns(FILE.sizes, FILE.runsBytes) });
    expect(problems).toEqual([]);
    expect(read?.targets).toBe(today * SITE_FACTOR);
    expect(read?.most).toBeGreaterThan(today * SITE_FACTOR);
  });

  it("refuses a size over the limit, and a limit that is inside the interval", () => {
    const read = valueOf(siteRead(PLAIN, 60_000));
    expect(siteProblems(siteRead(PLAIN, 60_000))).toEqual([]);
    expect(siteProblems(siteRead(PLAIN, 250_000))[0]).toMatch(/^The site needs up to .* at 250,000 targets, and its store holds /);
    const inside = siteRead(PLAIN, 60_000, (read.size.value + read.size.high) / 2);
    expect(valueOf(inside).verdict).toBe("cannot decide");
    expect(siteProblems(inside)).toHaveLength(1);
  });

  it("refuses sizes that give no law", () => {
    expect(siteProblems(siteRead(PLAIN.slice(0, 2), 60_000))).toEqual(["The size of the site has no law: 2 rungs have a value, and a law needs 3."]);
    expect(siteProblems(siteRead([], 60_000))).toHaveLength(1);
  });

  it("has the largest count at the edge of the limit, for each linear size", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10_000_000 }), fc.integer({ min: 500, max: 20_000 }), (base, each) => {
        const sizes = [1000, 3000, 10_000, 30_000].map((targets) => ({ targets, bytes: base + each * targets }));
        const { most } = valueOf(siteRead(sizes, 60_000));
        expect(siteProblems(siteRead(sizes, most))).toEqual([]);
        expect(siteProblems(siteRead(sizes, most + 1))).toHaveLength(1);
      }),
      { numRuns: 3, seed: 115 },
    );
  });

  it("reads the sizes of the lines at the measured count of targets, and writes the prediction", () => {
    const lines = [payload(3000, { distBytes: 30 }), { ...payload(1000, { targets: 1089 }), step: "sizes" }, payload(1000, { distBytes: 10 }), payload(10_000, { scriptBytes: 5 })];
    expect(siteSizesOf(lines)).toEqual([{ targets: 1089, bytes: 10 }, { targets: 3000, bytes: 30 }]);
    expect(siteText(valueOf(siteRead(PLAIN, 60_000)))).toContain("so the answer is: within.");
  });

  it("does not count the runs of the pull requests as growth, because only a build with a token has them", () => {
    const run = (runsBytes: number): readonly RungLine[] => FILE.sizes.flatMap(({ targets, bytes }) => payload(targets, { distBytes: bytes + runsBytes, runsBytes }));
    expect(siteDrift(FILE.sizes, siteSizesOf(run(151)))).toEqual([]);
    expect(siteDrift(FILE.sizes, siteSizesOf(run(FILE.runsBytes)))).toEqual([]);
    expect(largestByPart([{ path: "runs.json", bytes: 770_000 }, { path: "index.html", bytes: 1 }])).toEqual({ "other largestBytes": 1 });
    // The small rungs have an empty file of the runs, and the last rung has a full one. No law reads that step as growth.
    const rungs = FILE.sizes.map(({ targets }) => targets);
    const mixed = FILE.sizes.map(({ targets, bytes }, place) => {
      const runsBytes = place < 2 ? 151 : FILE.runsBytes;
      return payload(targets, { distBytes: bytes + runsBytes, runsBytes, ...largestByPart([{ path: "runs.json", bytes: runsBytes }]) });
    });
    expect(costLaws(mixed, rungs).problems).toEqual([]);
  });

  it("refuses a file of sizes that a run does not give", () => {
    const run = FILE.sizes.map(({ targets, bytes }) => ({ targets, bytes: bytes * 1.05 }));
    expect(siteDrift(FILE.sizes, run)).toEqual([]);
    expect(siteDrift(FILE.sizes, PLAIN)).toHaveLength(PLAIN.length);
    expect(siteDrift(FILE.sizes.slice(0, 1), PLAIN)[0]).toMatch(/^The file of the sizes has no law/);
  });
});

describe("the largest file of each part of the site", () => {
  it("gives one fact for each part", () => {
    const files = [
      ["index.html", 1], ["assets/scene-panel-iZ1kwXMd.js", 9], ["assets/home-scene-c3BD-FFh.js", 4], ["still.svg", 3], ["data/points.json", 2], ["data/records/256/0.json.gz", 5],
      ["data/records/256/1.json.gz", 6], ["data/rows/ab/0.json.gz", 7], ["data/targets/index.json", 8], ["data/targets/targets/00000.json", 10],
    ] as const;
    expect(largestByPart(files.map(([path, bytes]) => ({ path, bytes })))).toEqual({
      "other largestBytes": 2, "script scene-panel largestBytes": 9, "script home-scene largestBytes": 4, "stills largestBytes": 3, "records largestBytes": 6, "rows largestBytes": 7, "target index largestBytes": 8, "target index targets largestBytes": 10,
    });
  });

  it("holds each part under the limit of the growth, also when the largest file changes its part", () => {
    const rungs = [1000, 10_000, 30_000, 100_000];
    // One script has a constant size, and the scene grows in a line. The largest file goes from one to the other.
    const lines = (scene: (rung: number) => number): readonly RungLine[] => rungs.map((rung) => payload(rung, { largestFileBytes: Math.max(677_138, scene(rung)), ...largestByPart([{ path: "assets/home-scene-c3BDRFFh.js", bytes: 677_138 }, { path: "assets/scene-panel-iZ1kwXMd.js", bytes: scene(rung) }]) }));
    expect(costLaws(lines((rung) => 65 * rung), rungs).problems).toEqual([]);
    expect(costLaws(lines((rung) => 0.01 * rung ** 1.8), rungs).problems).toEqual([expect.stringMatching(/^payload: script scene-panel largestBytes: the cost grows with the power 1\.80/)]);
  });
});

describe("the commands of the gate of the site", () => {
  let folder = "";
  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), "canon-rung-site-"));
  });
  afterAll(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  /** This function starts the command file with some arguments, and gives its exit code and its text. */
  function start(...args: readonly string[]): { readonly status: number | null; readonly stdout: string; readonly stderr: string } {
    return spawnSync(process.execPath, [join(import.meta.dirname, "rungs-main.ts"), ...args], { encoding: "utf8", env: { ...process.env, GITHUB_STEP_SUMMARY: "" } });
  }

  /** This function starts the command `laws` on a run whose sizes are the sizes of the file times a factor. */
  function lawsOf(factor: number): ReturnType<typeof start> {
    const lines = FILE.sizes.map(({ targets, bytes }) => payload(targets, { distBytes: bytes * factor + 151, runsBytes: 151 }));
    writeFileSync(join(folder, "lines.jsonl"), lines.map((line) => JSON.stringify(line)).join("\n"));
    return start("laws", folder);
  }

  it("starts the gate from the file of the sizes with the command `site`", () => {
    const run = start("site", ROOT);
    expect(run.stderr).toBe("");
    expect(run.status).toBe(0);
    expect(run.stdout).toContain("The gate of the site passes.");
  }, 30_000);

  it("fails the command `laws` for a run whose sizes the file does not give, and passes the other run", () => {
    const good = lawsOf(1);
    expect(good.stderr).toBe("");
    expect(good.status).toBe(0);
    expect(good.stdout).toContain("so the answer is: within.");
    const drift = lawsOf(1.5);
    expect(drift.status).toBe(1);
    expect(drift.stdout.match(/Write data\/site-size\.json again\./g)).toHaveLength(FILE.sizes.length);
  }, 30_000);

  it("fails the command `laws` for a run whose site is over the store at the count of the gate", () => {
    const over = lawsOf(20);
    expect(over.status).toBe(1);
    expect(over.stdout).toMatch(/- The site needs up to .* and its store holds /);
  }, 30_000);
});

describe("the procedure of the gate of the site", () => {
  it("gives a span, the duration as a metric, a log record for the size, and an error for each problem", async () => {
    const capture = captureTelemetry();
    const done = (): Promise<void> => Promise.resolve();
    const toCapture = { onStart: () => undefined, onEnd: (span: Parameters<typeof capture.spanExporter.export>[0][number]) => capture.spanExporter.export([span], () => undefined), forceFlush: done, shutdown: done };
    const context = startNodeContext({ serviceName: "canon-rungs", spanProcessors: [toCapture], meterProvider: () => capture.meterProvider, loggerProvider: () => capture.loggerProvider });
    try {
      const { problems } = await runProcedure(rungProcedures.site, { root: ROOT, sizes: FILE.sizes, limit: STANDARD_RUNNER.siteBytes / 100 });
      expect(problems).toHaveLength(1);
      const span = (await capture.spans()).find((other) => other.name === "rungs.site");
      expect((await capture.metricPoints()).some((point) => point.attributes["rpc.method"] === "rungs.site" && point.name.endsWith("duration"))).toBe(true);
      const logs = await capture.logRecords();
      const size = logs.find((record) => record.body === "the predicted size of the site");
      expect(size?.spanContext?.traceId).toBe(span?.spanContext().traceId);
      expect(logs.filter((record) => record.severityText === "ERROR")).toHaveLength(1);
    } finally {
      await context.shutdown();
    }
  });
});
