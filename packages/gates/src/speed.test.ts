import { describe, expect, it } from "vitest";
import { DEFAULT_CPU_FACTOR } from "@mark1russell7/rigor-testkit/test-cpu";
import { measureSpeed, rateText, speedModel } from "./speed.ts";

describe("measureSpeed", () => {
  it("gives the median rate of one thread, with its interval", async () => {
    let lanes = 0;
    // Each round of this lane takes 2 ms for 4 passes of 1000 multiply-adds: 2 M multiply-adds per second.
    const speed = await measureSpeed(
      async () => {
        lanes += 1;
        return { round: async () => 2, close: async () => {} };
      },
      { length: 1000, passes: 4, repeats: 5, warmup: 0 },
    );
    expect(lanes).toBe(1);
    expect(speed).toEqual({ opsPerSecond: 2e6, low: 2e6, high: 2e6 });
  });

  it("measures this computer on a thread of Node.js", async () => {
    const speed = await measureSpeed(undefined, { repeats: 2, warmup: 0, passes: 8 });
    expect(speed.opsPerSecond).toBeGreaterThan(0);
    expect(speed.low).toBeLessThanOrEqual(speed.high);
  });
});

describe("speedModel", () => {
  it("gives the factor of rigor-testkit to the median runner, and a larger factor to a faster runner", () => {
    const model = speedModel([1e9, 2e9, 4e9]);
    expect(model?.factorOf(2e9)).toBe(DEFAULT_CPU_FACTOR);
    expect(model?.factorOf(4e9)).toBe(2 * DEFAULT_CPU_FACTOR);
    expect(model?.source).toBe("The smallest computer is 11 times slower than the median runner, which has a speed of 2.00 G multiply-adds/s.");
  });

  it("divides by the measured speed of the smallest computer, with no other speed", () => {
    expect(speedModel([], 5e8)?.factorOf(2e9)).toBe(4);
    expect(() => speedModel([], 0)).toThrow("The speed of the smallest computer is not a number above 0: 0.");
    expect(() => speedModel([], Number.NaN)).toThrow("NaN");
    expect(speedModel([])).toBeUndefined();
  });

  it("writes a speed in G multiply-adds per second", () => {
    expect(rateText(1.254e9)).toBe("1.25 G multiply-adds/s");
  });
});
