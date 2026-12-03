import { random, type Random } from "@mark1russell7/rigor-generators";
import { describe, expect, it } from "vitest";
import { canonicalScope, inScope, readScope, sameScope, scopeText, type Scope } from "./scope.ts";

/** The count of seeded scopes of each property. */
const CASES = 400;

function scope(value: unknown): Scope {
  const read = readScope(value);
  if (typeof read === "string") throw new Error(read);
  return read;
}

/** A seeded scope: a modulus up to 24, a random set of classes, and a bound or no bound. */
function drawScope(rng: Random): Scope {
  const modulus = 1 + rng.below(24);
  const residues = Array.from({ length: modulus }, (_, r) => r).filter(() => rng.chance(0.5));
  const from = BigInt(rng.below(101) - 50);
  const to = rng.chance(0.5) ? from + BigInt(rng.below(200)) : undefined;
  return { variable: "n", from, to, modulus, residues: residues.length === 0 ? [rng.below(modulus)] : residues };
}

/** The values of a window that covers the bounds of the two scopes and two periods more. */
function window(...scopes: readonly Scope[]): bigint[] {
  const low = scopes.reduce((min, s) => (s.from < min ? s.from : min), scopes[0]?.from ?? 0n) - 60n;
  const high = scopes.reduce((max, s) => (s.to !== undefined && s.to > max ? s.to : max), low + 400n) + 60n;
  const values: bigint[] = [];
  for (let v = low; v <= high; v++) values.push(v);
  return values;
}

describe("readScope", () => {
  it("reads a range, the classes of a modulus and the classes out of the scope", () => {
    expect(scope({ variable: "n", from: "3" })).toEqual({ variable: "n", from: 3n, to: undefined, modulus: 1, residues: [0] });
    expect(scope({ variable: "n", from: "2", to: "10000000", modulus: 840, residues: [601, 1, 121] }).residues).toEqual([1, 121, 601]);
    const out = scope({ variable: "n", from: "3", modulus: 6, except: [1, 5] });
    expect(out.residues).toEqual([0, 2, 3, 4]);
  });

  it("gives the text of each problem of a bad scope", () => {
    const bad: readonly [unknown, RegExp][] = [
      [[], /not an object/],
      [{ variable: "N", from: "3" }, /variable/],
      [{ variable: "n", from: 3 }, /from/],
      [{ variable: "n", from: "03" }, /from/],
      [{ variable: "n", from: "3", to: "2" }, /less than/],
      [{ variable: "n", from: "3", residues: [1] }, /no modulus/],
      [{ variable: "n", from: "3", modulus: 0, residues: [0] }, /modulus/],
      [{ variable: "n", from: "3", modulus: 1_000_001, residues: [0] }, /modulus/],
      [{ variable: "n", from: "3", modulus: 4 }, /one of residues and except/],
      [{ variable: "n", from: "3", modulus: 4, residues: [1], except: [2] }, /one of residues and except/],
      [{ variable: "n", from: "3", modulus: 4, residues: [4] }, /not a residue/],
      [{ variable: "n", from: "3", modulus: 4, residues: [1, 1] }, /two times/],
      [{ variable: "n", from: "3", modulus: 2, except: [0, 1] }, /empty/],
    ];
    for (const [value, message] of bad) expect(readScope(value)).toMatch(message);
  });
});

describe("canonicalScope", () => {
  it("keeps each value of a seeded scope, and a second canonical form changes nothing", () => {
    const rng = random("canon-scope-members");
    for (let i = 0; i < CASES; i++) {
      const s = drawScope(rng);
      const c = canonicalScope(s);
      if (c === undefined) {
        expect(window(s).some((v) => inScope(s, v))).toBe(false);
        continue;
      }
      // One compare for each case: an expect for each value of the window takes seconds on a slow computer
      const values = window(s);
      expect(values.filter((v) => inScope(c, v))).toEqual(values.filter((v) => inScope(s, v)));
      expect(s.modulus % c.modulus).toBe(0);
      expect(inScope(s, c.from)).toBe(true);
      if (c.to !== undefined) expect(inScope(s, c.to)).toBe(true);
      expect(canonicalScope(c)).toEqual(c);
    }
  });

  it("reduces the classes to the least modulus, and gives undefined for an empty scope", () => {
    expect(canonicalScope(scope({ variable: "n", from: "3", modulus: 840, residues: [5, 425] }))).toMatchObject({ from: 5n, modulus: 420, residues: [5] });
    expect(canonicalScope(scope({ variable: "n", from: "0", modulus: 6, residues: [1, 3, 5] }))).toMatchObject({ from: 1n, modulus: 2, residues: [1] });
    expect(canonicalScope(scope({ variable: "n", from: "2", to: "2", modulus: 2, residues: [1] }))).toBeUndefined();
  });
});

describe("sameScope", () => {
  it("gives true for a seeded scope and the same classes with a multiple of the modulus", () => {
    const rng = random("canon-scope-lift");
    for (let i = 0; i < CASES; i++) {
      const s = drawScope(rng);
      if (canonicalScope(s) === undefined) continue;
      const k = 1 + rng.below(5);
      const lifted: Scope = { ...s, modulus: s.modulus * k, residues: s.residues.flatMap((r) => Array.from({ length: k }, (_, j) => r + j * s.modulus)).sort((a, b) => a - b) };
      expect(sameScope(s, lifted)).toBe(true);
    }
  });

  it("gives false for two seeded scopes with a different value, so a wrong true cannot close a target", () => {
    const rng = random("canon-scope-differ");
    for (let i = 0; i < CASES; i++) {
      const a = drawScope(rng);
      const b = rng.chance(0.5) ? drawScope(rng) : { ...a, from: a.from + 1n };
      const differ = window(a, b).some((v) => inScope(a, v) !== inScope(b, v));
      if (differ) expect(sameScope(a, b)).toBe(false);
    }
  });

  it("gives false for an empty scope and for a different variable", () => {
    const empty = scope({ variable: "n", from: "2", to: "2", modulus: 2, residues: [1] });
    expect(sameScope(empty, empty)).toBe(false);
    expect(sameScope(scope({ variable: "n", from: "3" }), scope({ variable: "m", from: "3" }))).toBe(false);
  });

  it("keeps the problem of 4/n open with a cover and a ledger of a part of its values", () => {
    const problem = scope({ variable: "n", from: "3" });
    const open = [1, 121, 169, 289, 361, 529];
    const cover = scope({ variable: "n", from: "3", modulus: 840, except: open });
    const ledger = scope({ variable: "n", from: "3", to: "10000000", modulus: 840, residues: open });
    expect([sameScope(cover, problem), sameScope(ledger, problem)]).toEqual([false, false]);
  });
});

describe("scopeText", () => {
  it("gives the shorter list of classes", () => {
    expect(scopeText(scope({ variable: "n", from: "3" }))).toBe("n ≥ 3");
    expect(scopeText(scope({ variable: "n", from: "3", modulus: 840, except: [1, 121] }))).toBe("n ≥ 3, n mod 840 not in {1, 121}");
    expect(scopeText(scope({ variable: "n", from: "3", to: "100", modulus: 840, residues: [1, 121] }))).toBe("3 ≤ n ≤ 100, n mod 840 in {1, 121}");
    expect(scopeText(scope({ variable: "n", from: "0", modulus: 100, residues: Array.from({ length: 10 }, (_, r) => r) }))).toBe("n ≥ 0, n mod 100 in {0, 1, 2, 3, 4, 5, 6, 7 and 2 more}");
  });
});
