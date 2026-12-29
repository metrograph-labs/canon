import { wilson } from "@mark1russell7/rigor-statistics";
import { describe, expect, it } from "vitest";
import { type CloseSample, type CloseSampleRow, closeSampleProblems, closesOfRow, shareOfSample } from "./close-sample.ts";
import { mergeCloses, mergerClassOf } from "./merger.ts";

const row = (index: number, more: Partial<CloseSampleRow> = {}): CloseSampleRow => ({
  repository: `acme/r${String(index)}`,
  claimable: 30,
  sampled: 10,
  skipped: 0,
  closed: { owner: 1, person: 2, bot: 1, agent: 3 },
  other: { noPull: 1, unknown: 0 },
  source: "https://github.com/search",
  ...more,
});
const sampleOf = (rows: readonly CloseSampleRow[]): CloseSample => ({ frame: "stars:>1", framed: 100, labels: ["help wanted"], day: "2026-11-01", days: 30, seed: "s", each: 10, read: "2026-12-01", rows });
const whole = sampleOf(Array.from({ length: 20 }, (_, index) => row(index)));

describe("mergerClassOf", () => {
  it("gives the class of the account that merged, and no class for an account that is not known", () => {
    const of = (mergedBy: string | undefined, author = "octocat"): string | undefined => mergerClassOf({ author, mergedBy, owner: "Acme" });
    expect(of("acme")).toBe("owner");
    expect(of("keeper")).toBe("person");
    expect(of("OctoCat")).toBe("agent");
    // The owner that merges their own work is the author, not a second person
    expect(of("acme", "ACME")).toBe("agent");
    for (const bot of ["mergify[bot]", "k8s-ci-robot", "acme-bot", "pytorchmergebot"]) expect(of(bot), bot).toBe("bot");
    expect(of("mergify[bot]", "mergify[bot]")).toBe("bot");
    expect(of("talbot")).toBe("person");
    expect(of(undefined)).toBeUndefined();
  });

  it("closes a target only with the merge of a person who did not write the pull request", () => {
    expect((["owner", "person", "bot", "agent", undefined] as const).filter(mergeCloses)).toEqual(["owner", "person"]);
  });
});

describe("shareOfSample", () => {
  it("counts the closes of the owner and of another person, with the Wilson interval", () => {
    expect(closesOfRow(row(0))).toBe(3);
    const { low, high } = wilson(60, 200);
    expect(shareOfSample(whole)).toEqual({ days: 30, share: 0.3, low, high });
  });

  it("does not count a close of a bot or of the author of the pull request", () => {
    const only = (closed: Partial<CloseSampleRow["closed"]>): CloseSample => sampleOf(whole.rows.map((one) => ({ ...one, closed: { owner: 0, person: 0, bot: 0, agent: 0, ...closed } })));
    expect(shareOfSample(only({ bot: 5, agent: 4 })).share).toBe(0);
    expect(shareOfSample(only({ owner: 1 })).share).toBeCloseTo(0.1, 12);
  });

  it("refuses a sample that is too small, read too early, or with counts that do not agree", () => {
    const problems = (rows: readonly CloseSampleRow[], more: Partial<CloseSample> = {}): string => closeSampleProblems({ ...sampleOf(rows), ...more }).join(" ");
    expect(problems(whole.rows)).toBe("");
    expect(problems(whole.rows.slice(1))).toBe("The sample has 190 issues, fewer than 200. The sample has issues of 19 repositories, fewer than 20.");
    expect(problems([...whole.rows, row(0)])).toContain("two rows");
    expect(problems(whole.rows, { read: "2026-11-30" })).toContain("before the end of the 30 days");
    for (const bad of [{ sampled: 9 }, { claimable: 4 }, { other: { noPull: 9, unknown: 0 } }, { closed: { owner: -1, person: 0, bot: 0, agent: 0 } }]) expect(problems([...whole.rows, row(20, bad)]), JSON.stringify(bad)).toContain("acme/r20 do not agree");
    expect(() => shareOfSample(sampleOf([]))).toThrow("fewer than 200");
  });
});
