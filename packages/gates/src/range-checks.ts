// The programs that settle a range of an open statement for the review of the kind `computation-ranges` (roadmap C99).
// Each one is a tool of the review: it tells if a target is right and how large its certificate is. A result of canon
// comes from a program of a home, through the verify gate. The home `@mark1russell7/integer` plans a sieve. When it has
// one, the list of primes of this file goes.
import { modInverse } from "@mark1russell7/integer";

/** The result of a program for one range. */
export interface RangeCheck {
  /** The program found a witness for each value of the range. */
  readonly holds: boolean;
  /** The first value with no witness, when `holds` is `false`. */
  readonly failsAt?: number | undefined;
  /** The count of the values that need a witness. */
  readonly settled: number;
  /** The bytes of a text with the short witness of each value, one for each line. */
  readonly certificateBytes: number;
  /** The numbers that tell what the program saw. */
  readonly detail: Readonly<Record<string, number>>;
}

/** The program of a statement for the range from `from` to `to`. */
export type RangeProgram = (from: number, to: number) => RangeCheck;

/** The count of the values of one segment of the factoring. */
const SEGMENT = 1_000_000;

/** No gap between primes below 4 * 10^18 is longer than 1,476. */
const LONGEST_GAP = 1_476;

/** The most sums of three tetrahedral numbers that the program keeps, as one bit for each value. */
const SUM_WINDOW = 1_600_000_000;

/** The most values of a range. The programs keep some bytes for each value, and the largest range of the fact set has 20,000,000. */
const MOST_VALUES = 50_000_000;

/** With fewer open values than this count, a division test of each value is faster than the next sieve. */
const FEW_OPEN = 20_000;

/** The first list of primes of `leastMultipliers` is enough for each `k` to this value. */
const FIRST_MULTIPLIERS = 64;

/** This function throws when `to * k + 1` is not an exact number. */
function needExact(to: number, k: number): void {
  if (to * k + 1 > Number.MAX_SAFE_INTEGER) throw new Error(`The value ${String(to)} * ${String(k)} + 1 is past the exact integers of a number.`);
}

/** This function gives the primes to `limit`, in their order. */
function primesTo(limit: number): Uint32Array {
  const composite = new Uint8Array(limit + 1);
  const found: number[] = [];
  for (let value = 2; value <= limit; value += 1) {
    if (composite[value] === 1) continue;
    found.push(value);
    for (let next = value * value; next <= limit; next += value) composite[next] = 1;
  }
  return Uint32Array.from(found);
}

/**
 * This program finds the least `k` with `n * k + 1` prime for each `n`, and the statement needs `k < 1 + n^0.75`. For
 * each `k`, a sieve with each prime to the root marks the composites. The last open values get a division test.
 */
const leastMultipliers: RangeProgram = (from, to) => {
  needExact(to, FIRST_MULTIPLIERS);
  const count = to - from + 1;
  const limit = 1 + from ** 0.75;
  const done = new Uint8Array(count);
  const mark = new Uint8Array(count);
  let primes = primesTo(Math.floor(Math.sqrt(to * FIRST_MULTIPLIERS + 1)) + 1);
  let open = count;
  let certificateBytes = 0;
  let largest = 0;
  let largestAt = 0;
  const settle = (index: number, k: number): void => {
    done[index] = 1;
    open -= 1;
    certificateBytes += String(k).length + 1;
    if (k > largest) [largest, largestAt] = [k, from + index];
  };
  for (let k = 1; open > 0; k += 1) {
    needExact(to, k);
    if (k >= limit) return { holds: false, failsAt: from + done.indexOf(0), settled: count - open, certificateBytes, detail: { largest, largestAt } };
    const root = Math.floor(Math.sqrt(to * k + 1));
    if ((primes.at(-1) ?? 0) < root) primes = primesTo(root * 2);
    if (open < FEW_OPEN) {
      for (let index = done.indexOf(0); index >= 0; index = done.indexOf(0, index + 1)) {
        const value = (from + index) * k + 1;
        let prime = true;
        for (let at = 0; prime; at += 1) {
          const p = primes[at] ?? Number.POSITIVE_INFINITY;
          if (p * p > value) break;
          prime = value % p !== 0;
        }
        if (prime) settle(index, k);
      }
      continue;
    }
    mark.fill(0);
    for (const p of primes) {
      if (p > root) break;
      if (k % p === 0) continue;
      // n * k + 1 = 0 modulo p, so n = -1/k modulo p.
      const residue = p - Number(modInverse(BigInt(k), BigInt(p)));
      for (let index = (((residue - (from % p)) % p) + p) % p; index < count; index += p) if ((from + index) * k + 1 !== p) mark[index] = 1;
    }
    for (let index = 0; index < count; index += 1) if (done[index] === 0 && mark[index] === 0) settle(index, k);
  }
  return { holds: true, settled: count, certificateBytes, detail: { largest, largestAt } };
};

/** This function gives the largest prime factor of each value from `from` to `to`, and 0 for a prime. */
function largestFactors(from: number, to: number, primes: Uint32Array): Float64Array {
  const largest = new Float64Array(to - from + 1);
  const rest = new Float64Array(SEGMENT);
  for (let start = 0; start < largest.length; start += SEGMENT) {
    const length = Math.min(SEGMENT, largest.length - start);
    const base = from + start;
    for (let index = 0; index < length; index += 1) rest[index] = base + index;
    for (const p of primes) {
      const over = base % p;
      for (let index = over === 0 ? 0 : p - over; index < length; index += p) {
        if (base + index === p) continue;
        let left = rest[index] ?? 0;
        do left /= p;
        while (left % p === 0);
        rest[index] = left;
        largest[start + index] = p;
      }
    }
    for (let index = 0; index < length; index += 1) if ((largest[start + index] ?? 0) > 0 && (rest[index] ?? 0) > 1) largest[start + index] = rest[index] ?? 0;
  }
  return largest;
}

/** This function gives the different prime factors of a value. The primes go to its root or more. */
function primeFactors(value: number, primes: Uint32Array): readonly number[] {
  const factors: number[] = [];
  let left = value;
  for (const p of primes) {
    if (p * p > left) break;
    if (left % p !== 0) continue;
    factors.push(p);
    while (left % p === 0) left /= p;
  }
  return left > 1 ? [...factors, left] : factors;
}

/**
 * This program finds different primes for the composites of each run that has a value of the range, one for each
 * composite. The first choice is the largest prime factor. When two composites have the same one, augmenting paths look
 * for a full matching. The values stay below 4 * 10^15, where each division is exact.
 */
const distinctPrimes: RangeProgram = (from, to) => {
  const start = Math.max(2, from - LONGEST_GAP - 1);
  const end = to + LONGEST_GAP + 1;
  const primes = primesTo(Math.floor(Math.sqrt(end)) + 1);
  const largest = largestFactors(start, end, primes);
  let runs = 0;
  let sharedRuns = 0;
  let longestGap = 0;
  let settled = 0;
  let certificateBytes = 0;
  for (let before = largest.indexOf(0); start + before <= to; ) {
    const after = largest.indexOf(0, before + 1);
    if (after < 0) throw new Error(`The program found no prime from ${String(start + before + 1)} to ${String(end)}.`);
    if (start + after > from && after > before + 1) {
      runs += 1;
      longestGap = Math.max(longestGap, after - before);
      const owner = new Map<number, number>();
      const shared: number[] = [];
      for (let index = before + 1; index < after; index += 1) {
        const prime = largest[index] ?? 0;
        if (owner.has(prime)) shared.push(index);
        else owner.set(prime, index);
        if (start + index >= from && start + index <= to) {
          settled += 1;
          certificateBytes += String((start + index) / prime).length + 1;
        }
      }
      const place = (index: number, seen: Set<number>): boolean =>
        primeFactors(start + index, primes).some((prime) => {
          if (seen.has(prime)) return false;
          seen.add(prime);
          const holder = owner.get(prime);
          if (holder !== undefined && !place(holder, seen)) return false;
          owner.set(prime, index);
          return true;
        });
      if (shared.length > 0) sharedRuns += 1;
      const lost = shared.find((index) => !place(index, new Set()));
      if (lost !== undefined) return { holds: false, failsAt: start + lost, settled, certificateBytes, detail: { runs, sharedRuns, longestGap } };
    }
    before = after;
  }
  return { holds: true, settled, certificateBytes, detail: { runs, sharedRuns, longestGap } };
};

/** This function gives the tetrahedral number `k(k + 1)(k + 2)/6`. */
function tetrahedral(k: number): number {
  return (k * (k + 1) * (k + 2)) / 6;
}

/** This function gives one bit for each value below `end`: the value is a sum of three tetrahedral numbers, and 0 is one of them. */
function sumsOfThree(end: number): Uint8Array {
  const sums = new Uint8Array(Math.ceil(end / 8));
  const numbers: number[] = [];
  for (let k = 0; tetrahedral(k) < end; k += 1) numbers.push(tetrahedral(k));
  numbers.forEach((a, i) => {
    for (let j = i; j < numbers.length; j += 1) {
      const two = a + (numbers[j] ?? end);
      if (two >= end) break;
      for (let l = j; l < numbers.length; l += 1) {
        const sum = two + (numbers[l] ?? end);
        if (sum >= end) break;
        sums[sum >> 3] = (sums[sum >> 3] ?? 0) | (1 << (sum & 7));
      }
    }
  });
  return sums;
}

/**
 * This program finds a tetrahedral number for each value, so that the rest is a sum of three. It keeps the sums below a
 * window. A value with no witness in the window counts as a fail, so a fail in a large range asks for a larger window.
 */
const fourTetrahedral: RangeProgram = (from, to) => {
  const count = to - from + 1;
  const end = Math.min(SUM_WINDOW, to + 1);
  const sums = sumsOfThree(end);
  const done = new Uint8Array(count);
  let k = 0;
  while (tetrahedral(k + 1) <= to) k += 1;
  let open = count;
  let choices = 0;
  let certificateBytes = 0;
  for (; open > 0 && k >= 0 && from - tetrahedral(k) < end; k -= 1) {
    const first = tetrahedral(k);
    choices += 1;
    for (let index = Math.max(0, first - from); index < count; index += 1) {
      const rest = from + index - first;
      if (rest >= end) break;
      if (done[index] === 1 || (((sums[rest >> 3] ?? 0) >> (rest & 7)) & 1) === 0) continue;
      done[index] = 1;
      open -= 1;
      certificateBytes += String(choices).length + 1;
    }
  }
  return { holds: open === 0, failsAt: open === 0 ? undefined : from + done.indexOf(0), settled: count - open, certificateBytes, detail: { choices } };
};

/** The program of each statement that has one, by the group of its keys in the fact set `computation-ranges`. */
export const RANGE_PROGRAMS: Readonly<Record<string, RangeProgram>> = {
  "oeis-34693.exists-k-stronger": leastMultipliers,
  "wikipedia-grimm.grimm-conjecture": distinctPrimes,
  "wikipedia-pollocks-conjecture.pollock-tetrahedral-salzer-levine": fourTetrahedral,
};

/** This function starts the program of a row of the fact set `computation-ranges`. The key names the statement and the range. */
export function checkRange(key: string): RangeCheck {
  const parts = /^(.+)\.n-(\d+)-(\d+)$/u.exec(key);
  const program = RANGE_PROGRAMS[parts?.[1] ?? ""];
  const from = Number(parts?.[2]);
  const to = Number(parts?.[3]);
  if (program === undefined) throw new Error(`No program settles the range ${key}.`);
  if (from < 1_000 || to < from || to > 4e15) throw new Error(`The range ${key} is not in order, or it is not from 1,000 to 4 * 10^15.`);
  if (to - from >= MOST_VALUES) throw new Error(`The range ${key} has more than ${String(MOST_VALUES)} values.`);
  return program(from, to);
}
