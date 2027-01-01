import { readFileSync } from "node:fs";
import { deriveSeed, mulberry32, seedOf } from "@mark1russell7/rigor-generators";
import { binomialTest, bootstrapClusters, wilson } from "@mark1russell7/rigor-statistics";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { closesOfRow, type CloseSample, closeSampleProblems, type CloseShare, SAMPLE_LEAST, shareOfSample } from "./close-sample.ts";
import { CLOSE_SAMPLE, limitsRead, RATE_MOST, RATE_POOR, RATE_POWER, RATE_WRONG, TRIAL_DESIGN, trialLimits, trialChances, trialPlanOf, trialPlanOfSample } from "./trial-limits.ts";
import { decideTrial, type TrialSample } from "./trials.ts";

const at = (share: number, days = 30): CloseShare => ({ days, share, low: share, high: share });
const SEED = seedOf("trial-limits");

/** This function gives the record with each count of closes of a person times `factor`, up to the drawn issues. */
function moreCloses(factor: number): CloseSample {
  return { ...CLOSE_SAMPLE, rows: CLOSE_SAMPLE.rows.map((row) => ({ ...row, closed: { owner: 0, person: Math.min(row.sampled, row.closed.person * factor), bot: 0, agent: 0 }, other: { noPull: 0, unknown: 0 } })) };
}

describe("trialPlanOf", () => {
  it("gives a trial with the power at the share and with the error at a poor share", () => {
    for (const share of [0.045, 0.1, 0.2, 0.3, 0.5, 0.7, 0.78, 0.9, 1]) {
      const plan = trialPlanOf(at(share));
      if (plan === undefined) throw new Error(`no plan for ${String(share)}`);
      const { limits, closes } = plan;
      expect(plan.decides, String(share)).toBe(true);
      expect(binomialTest(closes, limits.most, share, "greater")).toBeGreaterThanOrEqual(RATE_POWER);
      expect(binomialTest(closes, limits.most, share * RATE_POOR, "greater")).toBeLessThanOrEqual(RATE_WRONG);
      // The floor takes a kind live at the count of closes and not at one close less
      expect(trialChances(limits, share).closes).toBe(closes);
      expect(limits.wave).toBeLessThanOrEqual(limits.most);
    }
  });

  it("never needs more samples for a higher share, and keeps its two errors, for each design", () => {
    const share = fc.double({ min: 0.01, max: 1, noNaN: true });
    const design = fc.record({ power: fc.double({ min: 0.55, max: 0.95, noNaN: true }), wrong: fc.double({ min: 0.01, max: 0.3, noNaN: true }) });
    fc.assert(
      fc.property(share, share, design, (one, two, wanted) => {
        const [low, high] = [trialPlanOf(at(Math.min(one, two)), wanted), trialPlanOf(at(Math.max(one, two)), wanted)];
        if (low === undefined || high === undefined) throw new Error("no plan");
        expect(high.needed).toBeLessThanOrEqual(low.needed);
        expect(high.limits.most).toBeLessThanOrEqual(low.limits.most);
        expect(high.limits.wave).toBeLessThanOrEqual(low.limits.wave);
        for (const plan of [low, high]) {
          if (plan.decides) expect(plan.power).toBeGreaterThanOrEqual(wanted.power);
          expect(plan.wrong).toBeLessThanOrEqual(wanted.wrong);
        }
      }),
      { seed: deriveSeed(SEED, "share"), numRuns: 150 },
    );
  });

  it("uses the low end of the interval, and the days of the measure", () => {
    const wide = trialPlanOf({ days: 45, share: 0.3, low: 0.1, high: 0.6 });
    expect(wide?.limits).toEqual({ ...trialPlanOf(at(0.1))?.limits, days: 45 });
  });

  it("tells that the largest trial has less power than the design at a small share, and does not go past it", () => {
    const small = trialPlanOf(at(0.01));
    expect(small).toMatchObject({ decides: false, limits: { most: RATE_MOST } });
    expect(small?.needed).toBeGreaterThan(RATE_MOST);
    expect(small?.power).toBeLessThan(RATE_POWER);
  });

  it("gives no plan for a share with a low end of 0, and refuses a design that is not possible", () => {
    for (const share of [0, -1, 2, Number.NaN]) expect(trialPlanOf(at(share))).toBeUndefined();
    for (const design of [{ power: 0.5, wrong: 0.1 }, { power: 1, wrong: 0.1 }, { power: 0.8, wrong: 0 }, { power: 0.8, wrong: 0.5 }]) expect(() => trialPlanOf(at(0.5), design)).toThrow(RangeError);
  });

  it("gives no plan for a design that needs more closes than the search permits", () => {
    expect(trialPlanOf(at(0.5), { power: 1 - 1e-15, wrong: 1e-15 })).toBeUndefined();
  });
});

describe("the record of the closes", () => {
  it("has enough issues of enough repositories, and only the class of the person who merged", () => {
    expect(closeSampleProblems(CLOSE_SAMPLE)).toEqual([]);
    expect(CLOSE_SAMPLE.rows.reduce((sum, row) => sum + row.sampled, 0)).toBeGreaterThanOrEqual(SAMPLE_LEAST.targets);
    for (const row of CLOSE_SAMPLE.rows) {
      expect(Object.keys(row).filter((name) => name !== "skipped").sort()).toEqual(["claimable", "closed", "other", "repository", "sampled", "source"]);
      expect(Object.keys(row.closed).sort()).toEqual(["agent", "bot", "owner", "person"]);
      expect(new URL(row.source).searchParams.get("q")).toContain(`repo:${row.repository} is:issue`);
    }
  });

  it("gives the limits of each trial, so another record gives other limits", () => {
    expect(trialLimits()).toEqual(trialPlanOf(shareOfSample(CLOSE_SAMPLE), TRIAL_DESIGN)?.limits);
    const other = trialPlanOfSample({ ...moreCloses(5), days: 20 }).limits;
    expect(other.days).toBe(20);
    for (const name of ["wave", "most", "floor"] as const) expect(other[name], name).not.toBe(trialLimits()[name]);
    expect(() => trialPlanOfSample(moreCloses(0))).toThrow("No person closed");
  });

  it("gives the same limits when the issues of one repository are not independent", () => {
    const shareOf = (rows: CloseSample["rows"]): number => rows.reduce((sum, row) => sum + closesOfRow(row), 0) / Math.max(1, rows.reduce((sum, row) => sum + row.sampled, 0));
    const { low, high } = bootstrapClusters(CLOSE_SAMPLE.rows, (row) => row.repository, shareOf, { seed: deriveSeed(SEED, "clusters"), runs: 4000 });
    const share = shareOfSample(CLOSE_SAMPLE);
    expect(low).toBeLessThan(share.low);
    // The largest trial is the limit at both low ends. The true power at the lower one is smaller.
    // The share of a poor kind follows the low end, so it is not the same
    const { wave, most, days, floor } = trialLimits();
    expect(trialPlanOf({ ...share, low, high })?.limits).toEqual({ wave, most, days, floor, poor: { share: low * RATE_POOR, wrong: RATE_WRONG } });
  });

  it("with a problem stops a trial, and does not stop the import of the package", () => {
    const [first, ...rest] = CLOSE_SAMPLE.rows;
    if (first === undefined) throw new Error("no row");
    expect(() => trialPlanOfSample({ ...CLOSE_SAMPLE, rows: [{ ...first, sampled: first.sampled + 1 }, ...rest] })).toThrow(`The sample of the closes of ${CLOSE_SAMPLE.day} is not valid. The counts of ${first.repository}`);
    // A constant would read the record at the import, and the command that writes a new record could not start
    expect(readFileSync(new URL("trial-limits.ts", import.meta.url), "utf8")).not.toMatch(/^(?:export )?const .*trialPlanOfSample\(/mu);
  });

  it("is the only source of the limits: no module of a trial has a limit as a number", () => {
    for (const file of ["trials.ts", "trial-limits.ts", "close-rate.ts"]) {
      const text = readFileSync(new URL(file, import.meta.url), "utf8");
      expect(text.match(/\b(?:wave|most|days|floor|TRIAL_(?:WAVE|MOST|DAYS|FLOOR))\b\s*(?::\s*number\s*)?[:=]\s*[\d.]+/gu), file).toBeNull();
    }
  });
});

describe("a trial with the limits of a plan", () => {
  /** This function runs a trial wave by wave. Each sample closes with the chance `share`. */
  function live(share: number, seed: number, limits: { readonly wave: number; readonly most: number; readonly floor: number }): boolean {
    const random = mulberry32(seed);
    const samples: TrialSample[] = [];
    while (samples.length < limits.most) {
      for (let one = Math.min(limits.wave, limits.most - samples.length); one > 0; one -= 1) samples.push({ target: String(samples.length), home: "a/b", drawn: "2026-12-01", commit: "c", outcome: random() < share ? "closed" : "time" });
      const { state } = decideTrial(samples, limits);
      if (state !== "trial") return state === "live";
    }
    return decideTrial(samples, limits).state === "live";
  }

  it("goes live and refuses as often as the plan tells, also with a decision after each wave", () => {
    const share = 0.2;
    const plan = trialPlanOf(at(share));
    if (plan === undefined) throw new Error("no plan");
    const runs = 1000;
    const rate = (chance: number): { readonly low: number; readonly high: number } => wilson(Array.from({ length: runs }, (_, run) => live(chance, deriveSeed(SEED, `run ${String(run)}`), plan.limits)).filter(Boolean).length, runs, 4);
    const [good, poor] = [rate(share), rate(share * RATE_POOR)];
    expect(plan.power).toBeGreaterThan(good.low);
    expect(plan.power).toBeLessThan(good.high);
    expect(plan.wrong).toBeGreaterThan(poor.low);
    expect(plan.wrong).toBeLessThan(poor.high);
  });
});

describe("limitsRead", () => {
  const window = (share: number, low: number, high: number): CloseShare => ({ days: 30, share, low, high });

  it("gives no read with no share of the window, so nobody changes the limits too early", () => {
    expect(limitsRead(trialLimits(), undefined)).toBe("no read");
  });

  it("agrees with the limits that come from the same share, for each share that has a trial", () => {
    for (let step = 1; step <= 19; step += 1) {
      const plan = trialPlanOf(at(step / 20));
      if (plan === undefined) throw new Error("no plan");
      expect(limitsRead(plan.limits, at(step / 20)), String(step / 20)).toBe("agree");
    }
  });

  it("agrees with the limits of today at the interval of the record, and not at a share of 1 in 2", () => {
    expect(limitsRead(trialLimits(), shareOfSample(CLOSE_SAMPLE))).toBe("agree");
    expect(limitsRead(trialLimits(), at(0.5))).toBe("disagree");
    expect(limitsRead(trialLimits(), at(0.005))).toBe("disagree");
  });

  it("finds limits that let a poor kind go live", () => {
    // One close of 20 is enough at this floor, so a kind at a quarter of the share also goes live
    const loose = { most: 20, floor: 0.001 };
    expect(trialChances(loose, 0.5).closes).toBe(1);
    expect(limitsRead(loose, window(0.5, 0.4, 0.6))).toBe("disagree");
    expect(trialChances({ most: 2, floor: 0.9 }, 1)).toEqual({ closes: undefined, live: 0, wrong: 0 });
  });

  it("gives the same answer as a scan of the interval, for seeded limits and intervals", () => {
    const next = mulberry32(116);
    const seen = new Set<string>();
    for (let index = 0; index < 60; index += 1) {
      const limits = { most: 1 + Math.floor(next() * 40), floor: next() * 0.7 };
      const low = next();
      const high = low + (1 - low) * next();
      let found = false;
      for (let step = 0; step <= 200; step += 1) {
        const { live, wrong } = trialChances(limits, low + ((high - low) * step) / 200);
        if (live >= RATE_POWER && wrong <= RATE_WRONG) found = true;
      }
      const read = limitsRead(limits, window(low, low, high));
      // The scan can miss a range that is smaller than its step, and it never finds a share that the function does not
      if (found) expect(read).toBe("agree");
      seen.add(read);
    }
    expect([...seen].sort()).toEqual(["agree", "disagree"]);
  });
});
