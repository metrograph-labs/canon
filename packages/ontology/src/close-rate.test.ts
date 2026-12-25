import { mulberry32 } from "@mark1russell7/rigor-generators";
import { wilson } from "@mark1russell7/rigor-statistics";
import { describe, expect, it } from "vitest";
import { closeRateOf, limitsRead, RATE_MOST, RATE_POWER, RATE_WRONG, targetSpansOf, type TargetSpan, trialChances, trialLimitsOf } from "./close-rate.ts";
import { decideTrial, TRIAL_LIMITS, type TrialSample } from "./trials.ts";

const DAY = 86_400_000;
const at = (day: number): number => day * DAY;

describe("targetSpansOf", () => {
  it("gives the first and the last time of each target, also when the versions are not in order", () => {
    const spans = targetSpansOf([
      { at: at(5), claimable: ["b", "c"] },
      { at: at(0), claimable: ["a", "b"] },
    ]);
    expect(spans).toEqual([
      { target: "a", start: at(0), end: at(5) },
      { target: "b", start: at(0) },
      { target: "c", start: at(5) },
    ]);
  });

  it("does not count a target that comes back as closed", () => {
    expect(targetSpansOf([{ at: at(0), claimable: ["a"] }, { at: at(1), claimable: [] }, { at: at(2), claimable: ["a"] }])).toEqual([{ target: "a", start: at(0) }]);
  });
});

describe("closeRateOf", () => {
  const spans = (closed: readonly number[], open: number, start = 0): TargetSpan[] => [
    ...closed.map((day, i) => ({ target: `closed${String(i)}`, start: at(start), end: at(start + day) })),
    ...Array.from({ length: open }, (_, i) => ({ target: `open${String(i)}`, start: at(start) })),
  ];

  it("gives the plain share when each target was open for all the days", () => {
    const rate = closeRateOf(spans([1, 2, 3, 40], 6), { now: at(60), days: 30 });
    expect(rate?.window?.share).toBeCloseTo(0.3, 12);
    expect(rate).toMatchObject({ targets: 10, closed: 4, latest: { days: 30 } });
  });

  it("gives no share of the window before the window ends, and the share up to the latest day", () => {
    const rate = closeRateOf(spans([1, 2], 8), { now: at(18), days: 30 });
    expect(rate?.window).toBeUndefined();
    expect(rate?.latest.days).toBe(18);
    expect(rate?.latest.share).toBeCloseTo(0.2, 12);
    expect(rate?.latest.low).toBeLessThan(0.2);
    expect(rate?.latest.high).toBeGreaterThan(0.2);
  });

  it("does not count a young open target as a target that did not close", () => {
    const old = spans([10, 10, 10, 10, 10], 5);
    const young = Array.from({ length: 90 }, (_, i): TargetSpan => ({ target: `young${String(i)}`, start: at(59) }));
    expect(closeRateOf([...old, ...young], { now: at(60), days: 30 })?.window?.share).toBeCloseTo(0.5, 12);
  });

  it("counts an end with no merged pull request only for its days", () => {
    const rate = closeRateOf(spans([1, 2], 8), { now: at(40), days: 30, isClose: (target) => target === "closed0" });
    expect(rate?.closed).toBe(1);
    expect(rate?.window?.share).toBeCloseTo(0.1, 12);
  });

  it("gives a high end above 0 with no close, and no rate with no target", () => {
    const rate = closeRateOf(spans([], 10), { now: at(40), days: 30 });
    expect(rate?.window).toEqual({ days: 30, share: 0, low: 0, high: wilson(0, 10).high });
    expect(closeRateOf([], { now: 0 })).toBeUndefined();
  });

  it("finds the share of a simulation with targets of each age", () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const random = mulberry32(seed);
      const daily = 0.005 + random() * 0.05;
      const targets = Array.from({ length: 2000 }, (_, i): TargetSpan => {
        const start = random() * 50;
        const closes = start - Math.log(1 - random()) / daily;
        return closes < 60 ? { target: String(i), start: at(start), end: at(closes) } : { target: String(i), start: at(start) };
      });
      const rate = closeRateOf(targets, { now: at(60), days: 30 });
      expect(Math.abs((rate?.window?.share ?? 0) - (1 - Math.exp(-30 * daily))), `seed ${String(seed)}`).toBeLessThan(0.05);
    }
  });
});

describe("trialLimitsOf", () => {
  const chance = (share: number, most: number, floor: number): number => {
    let sum = 0;
    let term = (1 - share) ** most;
    for (let closes = 0; closes <= most; closes += 1) {
      if (wilson(closes, most).low >= floor) sum += term;
      term *= ((most - closes) / (closes + 1)) * (share / (1 - share));
    }
    return sum;
  };

  it("gives a trial that passes a kind at the measured share and refuses a poor kind", () => {
    for (const share of [0.06, 0.1, 0.2, 0.3, 0.5, 0.7, 0.9]) {
      const limits = trialLimitsOf(share);
      if (limits === undefined) throw new Error(`no limits for ${String(share)}`);
      expect(chance(share, limits.most, limits.floor), `share ${String(share)}`).toBeGreaterThanOrEqual(0.8);
      expect(chance(share / 4, limits.most, limits.floor), `share ${String(share)}`).toBeLessThanOrEqual(0.1);
      expect(limits.wave).toBeLessThanOrEqual(limits.most);
    }
  });

  it("needs more samples for a smaller share, and gives no limits when the largest trial cannot decide", () => {
    expect(trialLimitsOf(0.1)?.most).toBeGreaterThan(trialLimitsOf(0.5)?.most ?? RATE_MOST);
    for (const share of [0.01, 0, -1, 2, Number.NaN]) expect(trialLimitsOf(share)).toBeUndefined();
    expect(trialLimitsOf(0.5, 45)?.days).toBe(45);
  });

  it("shows that the limits of today refuse a kind that closes at 1 in 10", () => {
    const samples = Array.from({ length: TRIAL_LIMITS.most }, (_, i): TrialSample => ({ target: String(i), home: "a/b", drawn: "2026-12-01", commit: "c", outcome: i % 10 === 0 ? "closed" : "time" }));
    expect(decideTrial(samples).state).toBe("refused");
  });
});

describe("limitsRead", () => {
  const window = (share: number, low: number, high: number) => ({ days: 30, share, low, high });

  it("gives no read with no share of the window, so nobody changes the limits too early", () => {
    expect(limitsRead(TRIAL_LIMITS, undefined)).toBe("no read");
  });

  it("agrees with the limits that come from the same share, for each share that has limits", () => {
    let read = 0;
    for (let share = 0.05; share <= 1; share += 0.05) {
      const limits = trialLimitsOf(share);
      if (limits === undefined) continue;
      read += 1;
      expect(limitsRead(limits, window(share, share, share)), String(share)).toBe("agree");
    }
    expect(read).toBeGreaterThan(10);
  });

  it("finds the limits of today too strict for a small share, and in agreement with a share near 0.85", () => {
    expect(limitsRead(TRIAL_LIMITS, window(0.146, 0.12, 0.18))).toBe("disagree");
    expect(limitsRead(TRIAL_LIMITS, window(0.6, 0.4, 0.85))).toBe("agree");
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
