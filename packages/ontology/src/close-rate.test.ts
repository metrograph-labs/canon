import { mulberry32 } from "@mark1russell7/rigor-generators";
import { wilson } from "@mark1russell7/rigor-statistics";
import { describe, expect, it } from "vitest";
import { closeRateOf, targetSpansOf, type TargetSpan } from "./close-rate.ts";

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
