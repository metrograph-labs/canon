import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { BYTE_ROOM, FRAME_BUDGET_MS, parseRounds, parseRuns, runsText, timingFails, timingLimits, timingReport, TIMING_ROUNDS, timingRunOf, timingVerdicts, type TimingRound, type TimingVerdict } from "./timing.ts";

const DATA = fileURLToPath(new URL("../../site/scripts/home-timing.json", import.meta.url));
const MAIN = fileURLToPath(new URL("./timing-main.ts", import.meta.url));
const runs = parseRuns(readFileSync(DATA, "utf8"), "home-timing.json");
const limits = timingLimits(runs);
const limitOf = (key: string): number => limits.find((limit) => limit.key === key)?.limit ?? Number.NaN;

/** This function gives a run of the page of today: the times go up and down by a few ms. */
function page(change: Partial<TimingRound> = {}, count = TIMING_ROUNDS): TimingRound[] {
  return Array.from({ length: count }, (_, index) => {
    const noise = [0, 4, -4, 8, -8, 2][index % 6] ?? 0;
    const paint = (change.firstPaintMs ?? 376) + noise;
    return { mode: "live", kernelBytes: 17_240, sceneBytes: 206_760, ...change, round: index + 1, firstPaintMs: paint, openToSceneMs: (change.openToSceneMs ?? 3_300) + noise * 5, orreryFrameMs: (change.orreryFrameMs ?? 4) + noise / 20 };
  });
}
const outcomes = (verdicts: readonly TimingVerdict[]): Record<string, string> => Object.fromEntries(verdicts.map(({ key, outcome }) => [key, outcome]));

describe("the limits of the home page", () => {
  it("come from the recorded runs: the worst median plus the spread", () => {
    const paints = runs.map((run) => run.firstPaintMs.median);
    expect(runs.length).toBeGreaterThanOrEqual(5);
    expect(limitOf("firstPaintMs")).toBe(Math.ceil(2 * Math.max(...paints) - Math.min(...paints)));
  });

  it("give the bytes a room, because the spread of the bytes is almost 0", () => {
    const worst = Math.max(...runs.map((run) => run.sceneBytes.median));
    expect(limitOf("sceneBytes")).toBe(Math.ceil(worst * (1 + BYTE_ROOM)));
  });

  it("use a budget of the study only when each run holds it", () => {
    const fast = runs.map((run, index) => ({ ...run, openToSceneMs: { median: index === 0 ? 1_000 : 2_400, difference: 0 } }));
    const scene = (list: typeof runs) => timingLimits(list).find(({ key }) => key === "openToSceneMs");
    expect(scene(fast)).toMatchObject({ limit: 2_500, budgetHeld: true });
    const slow = fast.map((run) => ({ ...run, openToSceneMs: { median: run.openToSceneMs.median + 200, difference: 0 } }));
    expect(scene(slow)).toMatchObject({ limit: 4_000, budgetHeld: false });
  });

  it("need 5 runs", () => {
    expect(() => timingLimits(runs.slice(0, 4))).toThrow(/5/);
  });

  it("are the budget of a frame until 5 runs have the time of a frame of the orrery, and then they come from the runs (roadmap C123)", () => {
    const frame = (count: number) => timingLimits(runs.slice(0, 5).map((run, index) => {
      const { orreryFrameMs: _old, ...rest } = run;
      return index < count ? { ...rest, orreryFrameMs: { median: 4 + index / 10, difference: 0.2 } } : rest;
    })).find(({ key }) => key === "orreryFrameMs");
    expect(frame(0)).toEqual({ key: "orreryFrameMs", limit: FRAME_BUDGET_MS, worst: 0, maxDifference: FRAME_BUDGET_MS / 4, budgetHeld: true, runs: 0 });
    expect(frame(4)).toMatchObject({ limit: FRAME_BUDGET_MS, worst: 4.3, runs: 4 });
    expect(frame(5)).toMatchObject({ limit: 4.8, worst: 4.4, budgetHeld: true, runs: 5 });
  });
});

describe("the verdict of a run", () => {
  it("passes for the page of today", () => {
    const verdicts = timingVerdicts(page(), limits);
    expect(outcomes(verdicts)).toEqual({ firstPaintMs: "within", openToSceneMs: "within", kernelBytes: "within", sceneBytes: "within", orreryFrameMs: "within" });
    expect(timingFails(verdicts)).toBe(false);
  });

  it.each([
    ["firstPaintMs", { firstPaintMs: 500 }],
    ["openToSceneMs", { openToSceneMs: 6_858 }],
    ["kernelBytes", { kernelBytes: 19_000 }],
    ["sceneBytes", { sceneBytes: 230_000 }],
    ["orreryFrameMs", { orreryFrameMs: 20 }],
  ] as const)("fails for a page with a larger %s, and only for this measure", (key, change) => {
    const verdicts = timingVerdicts(page(change), limits);
    expect(verdicts.filter(({ outcome }) => outcome !== "within").map((verdict) => [verdict.key, verdict.outcome])).toEqual([[key, "beyond"]]);
    expect(timingFails(verdicts)).toBe(true);
  });

  it("fails for one round with more bytes, because the bytes have no noise", () => {
    const rounds = page().map((round) => (round.round === 7 ? { ...round, sceneBytes: 230_000 } : round));
    expect(outcomes(timingVerdicts(rounds, limits))["sceneBytes"]).toBe("beyond");
  });

  it("fails when the live scene does not start, although the still is fast", () => {
    const rounds = page({ openToSceneMs: 500 }).map((round) => (round.round === 1 ? { ...round, mode: "still" } : round));
    const verdicts = timingVerdicts(rounds, limits);
    expect(verdicts.find(({ key }) => key === "openToSceneMs")).toMatchObject({ outcome: "beyond", reason: "The live scene did not start in 1 of 12 rounds." });
  });

  it("does not decide on a time when the two arms of the same build disagree", () => {
    const rounds = page().map((round) => (round.round % 2 === 0 ? { ...round, firstPaintMs: round.firstPaintMs + 200 } : round));
    const verdicts = timingVerdicts(rounds, limits);
    expect(outcomes(verdicts)["firstPaintMs"]).toBe("cannot decide");
    expect(timingFails(verdicts)).toBe(false);
  });

  it("does not decide on a time with 7 rounds, and it still holds the bytes", () => {
    const verdicts = timingVerdicts(page({ kernelBytes: 19_000 }, 7), limits);
    expect(outcomes(verdicts)).toEqual({ firstPaintMs: "cannot decide", openToSceneMs: "cannot decide", kernelBytes: "beyond", sceneBytes: "within", orreryFrameMs: "cannot decide" });
  });

  it("tells in the report which budget is only a goal", () => {
    const report = timingReport(timingVerdicts(page(), limits), runs.length);
    expect(report).toContain("| First paint | 377 ms | 408 ms | 1000 ms | within |");
    expect(report).toContain("2500 ms (a goal: the runs are above it)");
    expect(report).toMatch(/\| Main thread for one frame of the orrery \| 4\.\d ms \| \d+(\.\d)? ms \| 16\.7 ms \| within \|/);
  });
});

describe("the files of the gate", () => {
  it("keep each run through a write and a read", () => {
    expect(parseRuns(runsText(runs), "copy")).toEqual(runs);
    expect(readFileSync(DATA, "utf8")).toBe(runsText(runs));
  });

  it("refuse a wrong format, a wrong number and an empty run", () => {
    expect(() => parseRuns('{"format":"canon-home-timing/0","runs":[]}', "a.json")).toThrow("a.json: the file does not have the format canon-home-timing/1.");
    expect(() => parseRounds('{"round":1,"mode":"live","firstPaintMs":-1,"openToSceneMs":1,"kernelBytes":1,"sceneBytes":1,"orreryFrameMs":1}', "a.jsonl")).toThrow("a.jsonl:1: the field firstPaintMs");
    expect(() => parseRounds('{"round":1,"mode":"live","firstPaintMs":1,"openToSceneMs":1,"kernelBytes":1,"sceneBytes":1}', "a.jsonl")).toThrow("a.jsonl:1: the field orreryFrameMs");
    expect(() => parseRuns('{"format":"canon-home-timing/1","runs":[{"run":"1"}]}', "a.json")).toThrow("a.json: run 1 has no firstPaintMs.");
    expect(() => parseRounds("\n", "a.jsonl")).toThrow("a.jsonl: the file has no round.");
  });

  it("take no limit from a run with a still or with one arm", () => {
    expect(() => timingRunOf("1", page({ mode: "still" }))).toThrow(/no live scene/);
    expect(() => timingRunOf("1", page({}, 1))).toThrow(/one arm only/);
  });
});

describe("the entry timing-main.ts", () => {
  const folder = mkdtempSync(join(tmpdir(), "canon-timing-"));
  afterAll(() => rmSync(folder, { recursive: true, force: true }));
  const start = (change: Partial<TimingRound>, ...more: string[]) => {
    const rounds = join(folder, "rounds.jsonl");
    writeFileSync(rounds, page(change).map((round) => JSON.stringify(round)).join("\n"));
    const { GITHUB_STEP_SUMMARY: _summary, ...env } = process.env;
    return spawnSync(process.execPath, [MAIN, join(folder, "limits.json"), rounds, ...more], { encoding: "utf8", env });
  };

  it("ends with 0 for the page of today and with 1 for a slower page, and it replaces the runs", () => {
    copyFileSync(DATA, join(folder, "limits.json"));
    expect(start({}).status).toBe(0);
    const slow = start({ firstPaintMs: 500 });
    expect(slow.status).toBe(1);
    expect(slow.stdout).toContain("| First paint | 501 ms | 408 ms | 1000 ms | beyond |");
    expect(start({ firstPaintMs: 500 }, "--add", "99", "--replace").status).toBe(0);
    expect(parseRuns(readFileSync(join(folder, "limits.json"), "utf8"), "limits.json").map(({ run }) => run)).toEqual(["99"]);
  });
});
