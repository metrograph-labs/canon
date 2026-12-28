import { describe, expect, it } from "vitest";
import { checkRange } from "./range-checks.ts";

const MULTIPLIER = "oeis-34693.exists-k-stronger";
const GRIMM = "wikipedia-grimm.grimm-conjecture";
const TETRAHEDRAL = "wikipedia-pollocks-conjecture.pollock-tetrahedral-salzer-levine";

/** This function tells if a value is prime, with a division by each number to its root. */
function isPrimeSlow(value: number): boolean {
  for (let d = 2; d * d <= value; d += 1) if (value % d === 0) return false;
  return value > 1;
}

/** This function gives the size of a largest matching of the values and the divisors, with one path search for each value. */
function matched(values: readonly number[], divisorsOf: (value: number) => readonly number[]): number {
  const owner = new Map<number, number>();
  const place = (value: number, seen: Set<number>): boolean =>
    divisorsOf(value).some((divisor) => {
      if (seen.has(divisor)) return false;
      seen.add(divisor);
      const holder = owner.get(divisor);
      if (holder !== undefined && !place(holder, seen)) return false;
      owner.set(divisor, value);
      return true;
    });
  return values.filter((value) => place(value, new Set())).length;
}

describe("the program of a range", () => {
  it("gives the least multiplier of each n, as a division test does", () => {
    // The first range has fewer values than the limit of the sieve, and the second range has more.
    for (const [from, to] of [[1_000, 3_000], [100_000, 130_000]] as const) {
      const least: number[] = [];
      for (let n = from; n <= to; n += 1) {
        let k = 1;
        while (!isPrimeSlow(n * k + 1)) k += 1;
        least.push(k);
      }
      const largest = Math.max(...least);
      expect(checkRange(`${MULTIPLIER}.n-${String(from)}-${String(to)}`)).toEqual({
        holds: true,
        settled: least.length,
        certificateBytes: least.reduce((sum, k) => sum + String(k).length + 1, 0),
        detail: { largest, largestAt: from + least.indexOf(largest) },
      });
    }
  });

  it("finds the one value of a range that is not a sum of four tetrahedral numbers", () => {
    expect(checkRange(`${TETRAHEDRAL}.n-343800-343900`)).toMatchObject({ holds: false, failsAt: 343_867, settled: 100 });
    expect(checkRange(`${TETRAHEDRAL}.n-343868-400000`)).toMatchObject({ holds: true, settled: 56_133 });
  });

  it("gives different primes to the composites of each run, also when two have the same largest factor", () => {
    const [from, to] = [3_000, 20_000];
    const check = checkRange(`${GRIMM}.n-${String(from)}-${String(to)}`);
    const composites = Array.from({ length: to - from + 1 }, (_, index) => from + index).filter((value) => !isPrimeSlow(value));
    expect(check).toMatchObject({ holds: true, settled: composites.length });
    expect(check.detail["sharedRuns"]).toBeGreaterThan(0);
    // A second search, with no first choice, finds a full matching for each run.
    const runs: number[][] = [];
    for (const value of composites) {
      const last = runs.at(-1);
      if (last?.at(-1) === value - 1) last.push(value);
      else runs.push([value]);
    }
    const primeDivisors = (value: number): readonly number[] => Array.from({ length: value - 1 }, (_, index) => index + 2).filter((divisor) => value % divisor === 0 && isPrimeSlow(divisor));
    for (const run of runs.slice(0, 40)) expect(matched(run, primeDivisors)).toBe(run.length);
  });

  it("refuses a statement with no program, and a range that is not valid", () => {
    expect(() => checkRange("oeis-157237.conjecture.n-1001-2000")).toThrow("No program settles the range");
    expect(() => checkRange(`${GRIMM}.n-2000-1500`)).toThrow("not in order");
    expect(() => checkRange(`${GRIMM}.n-4-1500`)).toThrow("not in order");
    expect(() => checkRange(`${GRIMM}.n-1000-60000000`)).toThrow("more than 50000000 values");
  });

  it("refuses to go past the exact integers, and gives no false result", () => {
    expect(() => checkRange(`${MULTIPLIER}.n-3000000000000001-3000000000001000`)).toThrow("past the exact integers");
  });
});
