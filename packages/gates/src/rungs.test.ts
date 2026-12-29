import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkOntology, type EntityRecord, FACT_SET_KIND, pathOfId, readOntology, recordText, targetsOf } from "@mark1russell7/canon-ontology";
import { random } from "@mark1russell7/rigor-generators";
import { afterAll, describe, expect, it } from "vitest";
import { MOST_OFF_GOAL } from "./rung-laws.ts";
import {
  copyId,
  copyRecords,
  FIXED_KINDS,
  growthExponent,
  isProse,
  keyedToRelations,
  otherProse,
  pageFacts,
  pageLine,
  PROSE_LENGTH,
  RUNG_FORMAT,
  RUNG_KIND_ID,
  rungBase,
  type RungLine,
  rungKindRecords,
  rungLineOf,
  rungPlan,
  rungTable,
  startFiles,
  targetsOfOneCopy,
  wordsOf,
} from "./rungs.ts";

const SHA = "0123456789abcdef0123456789abcdef01234567";
const PROSE = "This function gives the median of a list of numbers with no copy.";

const RECORDS: readonly EntityRecord[] = [
  { id: "area.statistics", kind: "area", attrs: { name: "Statistics" } },
  { id: "repository.octo.stats", kind: "repository", attrs: { description: "The statistics of the numbers of a list, with intervals.", commit: SHA }, edges: [{ type: "in-area", to: "area.statistics" }] },
  {
    id: "function.octo.stats.median",
    kind: "function",
    attrs: { name: "median", summary: PROSE, short: "a median" },
    edges: [{ type: "in-repository", to: "repository.octo.stats" }],
    envelope: { source_ids: ["source.atlas"] },
  },
  { id: "source.atlas", kind: "source", attrs: { name: "atlas" } },
  { id: "target.find-copy.octo.stats", kind: "target", attrs: { gap: "find-copy" }, edges: [{ type: "about", to: "repository.octo.stats" }], envelope: { derived: true } },
];

describe("copyRecords", () => {
  it("repeats each record of a kind that is not fixed and not derived, with the copy suffix", () => {
    const copies = [...copyRecords(RECORDS, 3, "s")];
    expect(copies.map((record) => record.id)).toEqual([
      "function.octo.stats.median-c1",
      "repository.octo.stats-c1",
      "function.octo.stats.median-c2",
      "repository.octo.stats-c2",
    ]);
    expect(copies.every((record) => !FIXED_KINDS.includes(record.kind) && record.kind !== "target")).toBe(true);
  });

  it("keeps each edge inside the copy, and each edge and source to a fixed record", () => {
    const [fn, repo] = [...copyRecords(RECORDS, 2, "s")];
    expect(fn?.edges).toEqual([{ type: "in-repository", to: "repository.octo.stats-c1" }]);
    expect(fn?.envelope).toEqual({ source_ids: ["source.atlas"] });
    expect(repo?.edges).toEqual([{ type: "in-area", to: "area.statistics" }]);
  });

  it("changes each commit and each prose, and keeps a short text", () => {
    const [fn, repo] = [...copyRecords(RECORDS, 2, "s")];
    expect(repo?.attrs["commit"]).toMatch(/^[0-9a-f]{40}$/);
    expect(repo?.attrs["commit"]).not.toBe(SHA);
    expect(fn?.attrs["summary"]).not.toBe(PROSE);
    expect(fn?.attrs["short"]).toBe("a median");
    expect(fn?.attrs["name"]).toBe("median");
  });

  it("gives each copy its own formal name", () => {
    const problem: EntityRecord = { id: "problem.octo.p1", kind: "problem", attrs: { formal: "Erdos1.erdos_1" } };
    expect([...copyRecords([problem], 3, "s")].map((record) => record.attrs["formal"])).toEqual(["Erdos1.erdos_1_c1", "Erdos1.erdos_1_c2"]);
  });

  it("gives the same copies for the same seed, and other prose for another seed", () => {
    const a = [...copyRecords(RECORDS, 4, "seed-a")];
    expect([...copyRecords(RECORDS, 4, "seed-a")]).toEqual(a);
    expect([...copyRecords(RECORDS, 4, "seed-b")]).not.toEqual(a);
  });

  it("gives the copy k the same records in a rung with more copies", () => {
    const small = [...copyRecords(RECORDS, 2, "s")];
    const large = [...copyRecords(RECORDS, 5, "s")];
    expect(large.slice(0, small.length)).toEqual(small);
  });

  it("drops an edge of a relation keyed by its end to a fixed record, and keeps it to a repeated record", () => {
    const home: EntityRecord = { id: "repository.octo.home", kind: "repository", attrs: {}, edges: [{ type: "home-of", to: "area.statistics" }, { type: "home-of", to: "repository.octo.stats" }] };
    const copied = [...copyRecords([home, ...RECORDS], 2, "s", new Set(["home-of"]))].find((record) => record.id === "repository.octo.home-c1");
    expect(copied?.edges).toEqual([{ type: "home-of", to: "repository.octo.stats-c1" }]);
    expect(keyedToRelations({ relations: [{ name: "home-of", key: ["to"] }, { name: "part-of", key: ["from"] }, { name: "about" }] } as never)).toEqual(new Set(["home-of"]));
  });

  it("gives no copy for 1 copy or less", () => {
    expect([...copyRecords(RECORDS, 1, "s")]).toEqual([]);
    expect([...copyRecords(RECORDS, 0, "s")]).toEqual([]);
  });
});

describe("otherProse", () => {
  const words = wordsOf(RECORDS);

  it("gives words of the records with the length of the text, for 50 seeds", () => {
    for (let seed = 0; seed < 50; seed += 1) {
      const text = otherProse(PROSE, words, random(seed));
      expect(text).toHaveLength(PROSE.length);
      // The end cuts the last word
      expect(text.split(" ").slice(0, -1).every((word) => words.includes(word))).toBe(true);
    }
  });

  it("gives prose for each length and each word, also for a word longer than the text and a cut character", () => {
    const signs = [...words, "x".repeat(100), "\u{1F600}".repeat(20), "a"];
    for (let length = PROSE_LENGTH; length < 90; length += 1) {
      const text = otherProse("y ".repeat(length).slice(0, length), signs, random(length));
      expect(text).toHaveLength(length);
      expect(isProse(text)).toBe(true);
      expect(text.isWellFormed()).toBe(true);
    }
  });

  it("keeps the text with no words", () => {
    expect(otherProse(PROSE, [], random(1))).toBe(PROSE);
  });

  it("tells prose from a short text, a commit and a text with no space", () => {
    expect(isProse(PROSE)).toBe(true);
    expect(isProse("a median")).toBe(false);
    expect(isProse(SHA)).toBe(false);
    expect(isProse("x".repeat(40))).toBe(false);
  });
});

describe("rungPlan", () => {
  it("gives the count of copies nearest to the goal, with the real records as the copy 0", () => {
    expect(rungPlan(201, 1, 2)).toEqual({ copies: 101, perCopy: 2, base: 1, expected: 201 });
    expect(rungPlan(10_000, 607, 520)).toEqual({ copies: 19, perCopy: 520, base: 607, expected: 607 + 520 * 18 });
  });

  it("gives the real records only for a goal under their count, or with no target in a copy", () => {
    expect(rungPlan(1, 600, 2)).toEqual({ copies: 1, perCopy: 2, base: 600, expected: 600 });
    expect(rungPlan(1000, 1, 0)).toEqual({ copies: 1, perCopy: 0, base: 1, expected: 1 });
  });
});

describe("startFiles", () => {
  it("gives the scripts, the style sheets and the preloads, with no other host, no icon and no query", () => {
    const html = [
      '<script type="module" crossorigin src="/canon/assets/index-a1.js"></script>',
      '<link rel="modulepreload" crossorigin href="/canon/assets/chunk-b2.js">',
      '<link rel="stylesheet" href="/canon/assets/index-c3.css?v=1">',
      '<link rel="icon" href="/canon/favicon.svg">',
      '<script src="https://example.com/x.js"></script>',
      "<script>inline()</script>",
    ].join("\n");
    expect(startFiles(html, "/canon/")).toEqual(["assets/chunk-b2.js", "assets/index-a1.js", "assets/index-c3.css"]);
    expect(startFiles('<script src="./assets/a.js"></script>')).toEqual(["assets/a.js"]);
  });
});

describe("the lines and the table", () => {
  it("shows the reason of a step that the driver skipped, and a measured round wins over it", () => {
    const line = { format: RUNG_FORMAT, rung: 1_000_000, step: "site build" } as const;
    expect(rungTable([{ ...line, round: 1, skipped: "the time budget of the rung is used" }])).toContain("| site build | skipped: the time budget of the rung is used |");
    expect(rungTable([{ ...line, round: 1, exit: 0, wallMs: 2000 }, { ...line, round: 2, skipped: "no time" }])).toContain("| site build | 2.00 s |");
  });

  const line = (rung: number, step: string, round: number, more: Partial<RungLine> = {}): RungLine => ({ format: RUNG_FORMAT, rung, step, round, ...more });

  it("reads a line of the format, and skips bad JSON and other formats", () => {
    expect(rungLineOf(JSON.stringify(line(10, "check", 1)))).toEqual(line(10, "check", 1));
    expect(rungLineOf("{bad")).toBeUndefined();
    expect(rungLineOf(JSON.stringify({ format: "other", rung: 1, step: "x", round: 1 }))).toBeUndefined();
    expect(rungLineOf("")).toBeUndefined();
  });

  it("gives the growth exponent of a law of a power", () => {
    expect(growthExponent(10, 3, 100, 30)).toBeCloseTo(1);
    expect(growthExponent(10, 3, 100, 300)).toBeCloseTo(2);
    expect(growthExponent(10, 3, 10, 30)).toBeUndefined();
  });

  it("gives the median time and the largest peak of each step, the facts, the faults and the exponent", () => {
    const lines = [
      line(10_000, "sizes", 0, { facts: { targets: 10_000, ontologyBytes: 2 ** 20 } }),
      line(100_000, "sizes", 0, { facts: { targets: 100_000, ontologyBytes: 10 * 2 ** 20 } }),
      ...[1000, 3000, 2000].map((wallMs, i) => line(10_000, "check", i + 1, { wallMs, peakMiB: 100 + i, exit: 0, facts: { outBytes: 10, workMs: 1 } })),
      ...[20_000, 20_000, 20_000].map((wallMs, i) => line(100_000, "check", i + 1, { wallMs, peakMiB: 900, exit: 0, facts: { outBytes: 100, workMs: 1 } })),
      line(10_000, "site build", 1, { wallMs: 5000, exit: 0 }),
      line(100_000, "site build", 1, { wallMs: 9000, exit: null, fault: "time limit" }),
    ];
    const table = rungTable(lines);
    expect(table).toContain("| Measure | 10,000 targets | 100,000 targets | Growth exponent |");
    expect(table).toContain("| check | 2.00 s, 102 MiB | 20.00 s, 900 MiB | 1.00 |");
    expect(table).toContain("| site build | 5.00 s | fault in 1 rounds: time limit |  |");
    expect(table).toContain("| sizes: ontologyBytes | 1.0 MiB | 10.0 MiB | 1.00 |");
    expect(table).toContain("| check: outBytes | 10 B | 100 B | 1.00 |");
    expect(table).not.toContain("workMs");
  });

  it("gives a line with a fault for a page with no round, and the table shows the fault", () => {
    const fault = pageLine(100_000, ["", " "], "the scene did not open");
    expect(fault).toEqual({ format: RUNG_FORMAT, rung: 100_000, step: "page", round: 1, fault: "the scene did not open" });
    const good = pageLine(10_000, [JSON.stringify({ round: 1, openToSceneMs: 2000 })]);
    expect(good).toEqual({ format: RUNG_FORMAT, rung: 10_000, step: "page", round: 0, facts: { rounds: 1, openToSceneMs: 2000, errorRounds: 0 } });
    const table = rungTable([good, fault]);
    expect(table).toContain("| page |  | fault in 1 rounds: the scene did not open |  |");
    expect(table).toContain("| page: openToSceneMs | 2.00 s |  |  |");
  });

  it("gives a text for no lines", () => {
    expect(rungTable([])).toBe("No rung has a line.");
  });

  it("gives the medians of the timing run of the page, and counts the rounds with an error", () => {
    const rounds = [
      { round: 1, firstPaintMs: 900, openToSceneMs: 2000, kernelBytes: 10, sceneBytes: 20, errors: [] },
      { round: 2, firstPaintMs: 1100, openToSceneMs: 4000, kernelBytes: 10, sceneBytes: 20, errors: ["e"] },
      { round: 3, firstPaintMs: 1000, openToSceneMs: 3000, kernelBytes: 10, sceneBytes: 20 },
    ];
    expect(pageFacts(rounds)).toEqual({ rounds: 3, firstPaintMs: 1000, openToSceneMs: 3000, kernelBytes: 10, sceneBytes: 20, errorRounds: 1 });
  });

  it("counts a round that keeps the still picture as an error, and takes no time of a scene from it", () => {
    const live = { round: 1, openToSceneMs: 9000, mode: "live", errors: [] };
    const still = { round: 2, openToSceneMs: 500, mode: "still", errors: [] };
    expect(pageFacts([live, still])).toEqual({ rounds: 2, openToSceneMs: 9000, errorRounds: 1 });
    expect(pageFacts([still])).toEqual({ rounds: 1, errorRounds: 1 });
  });
});

describe("the target query at 10,000 targets", () => {
  const root = fileURLToPath(new URL("../../../", import.meta.url));

  // The gate compares two sizes on the same computer, so a slow computer does not change the result. A scan of all
  // relations at each read of a relation gives an exponent of 2.2 here, and the index gives 1.1. The base has less than
  // 1,000 targets, because two sizes that are near each other give no exponent.
  it("grows almost linearly from 1,000 targets to 10,000", { timeout: 120_000 }, () => {
    const real = rungBase(readOntology(root));
    const records = real.records.map((loaded) => loaded.record);
    const keyedTo = keyedToRelations(real.grammar);
    const withKind = { ...real, records: [...real.records, ...rungKindRecords().map((record) => ({ path: pathOfId(record.id), record }))] };
    const perCopy = targetsOfOneCopy(withKind, "test", keyedTo);
    const base = targetsOf(withKind).length;
    const [small, large] = [1_000, 10_000].map((goal) => {
      const copies = [...copyRecords(records, rungPlan(goal, base, perCopy).copies, "test", keyedTo)];
      const grown = { ...withKind, records: [...withKind.records, ...copies.map((record) => ({ path: pathOfId(record.id), record }))] };
      const rounds = Array.from({ length: 3 }, () => {
        const start = performance.now();
        const targets = targetsOf(grown).length;
        return { targets, ms: performance.now() - start };
      });
      return { targets: rounds[0]?.targets ?? 0, ms: Math.min(...rounds.map((round) => round.ms)) };
    });
    // Each rung is near its goal, so the smallest rungs of the workflow do not have the same size.
    expect(Math.abs((small?.targets ?? 0) / 1_000 - 1)).toBeLessThan(MOST_OFF_GOAL);
    expect(Math.abs((large?.targets ?? 0) / 10_000 - 1)).toBeLessThan(MOST_OFF_GOAL);
    expect(growthExponent(small?.targets ?? 0, small?.ms ?? 0, large?.targets ?? 0, large?.ms ?? 0)).toBeLessThan(1.6);
  });
});

describe("a rung of the real ontology", () => {
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const folder = mkdtempSync(join(tmpdir(), "rung-test-"));
  afterAll(() => rmSync(folder, { recursive: true, force: true }));

  it("gives the planned count of targets with the kind of the rung, and the check finds no problem", { timeout: 30_000 }, () => {
    cpSync(join(root, "schema"), join(folder, "schema"), { recursive: true });
    cpSync(join(root, "ontology"), join(folder, "ontology"), { recursive: true });
    const real = rungBase(readOntology(folder));
    const records = real.records.map((loaded) => loaded.record);
    const extra = rungKindRecords();
    expect(extra.map((record) => record.kind)).toEqual(["target-kind", "trial"]);
    expect(extra[0]?.id).toBe(RUNG_KIND_ID);
    const withKind = { ...real, records: [...real.records, ...extra.map((record) => ({ path: pathOfId(record.id), record }))] };
    const plan = rungPlan(1, targetsOf(withKind).length, targetsOfOneCopy(withKind, "test", keyedToRelations(real.grammar)));
    const copies = 3;
    const write = (record: EntityRecord): void => {
      const path = join(folder, pathOfId(record.id));
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, recordText(record));
    };
    for (const record of [...records.filter((record) => record.kind === FACT_SET_KIND), ...extra]) write(record);
    for (const record of copyRecords(records, copies, "test", keyedToRelations(real.grammar))) write(record);
    const grown = readOntology(folder);
    expect(checkOntology(grown)).toEqual([]);
    const targets = targetsOf(grown);
    expect(targets.length).toBe(plan.base + plan.perCopy * (copies - 1));
    const ofKind = targets.filter((target) => target.id.startsWith("target.kind.rungs.function-test."));
    expect(ofKind.length).toBeGreaterThan(0);
    // The trial in the state live makes each target of the kind with a home claimable.
    expect(ofKind.some((target) => target.attrs.claimable)).toBe(true);
    expect(copyId("x", 2)).toBe("x-c2");
  });
});
