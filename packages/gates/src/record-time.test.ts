import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLOCK_SKEW_MS, readOfRecord, timeProblems } from "./record-time.ts";

const load = (name: string): unknown => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), "utf8"));

/** The finding record of canon#46, as it merged. Its time is later than the time when GitHub got the pull request. */
const fixture = load("observed-after-head.json");

/**
 * The same record with the time 13:00. Its author set `GIT_COMMITTER_DATE` to 13:05 on the head commit. The gate does
 * not read that date, so the record fails.
 */
const futureCommit = load("observed-future-commit.json");

/** The bounds of canon#46: GitHub got the pull request at 12:25:36, and the commit 000371f of the read is at 11:03:12. */
const times = { notAfter: "2026-12-03T12:25:36Z", read: "2026-12-03T11:03:12Z" };

describe("the time gate of a record", () => {
  it("reads the time, the commit and the repository of a finding", () => {
    expect(readOfRecord(fixture, "fixture.json")).toEqual({
      id: "finding.mark1russell7.algebra.statistics",
      observedAt: "2026-12-03T12:40:00Z",
      commit: "000371f1de333a0579a72593eb5e4a31df34cf96",
      repository: "mark1russell7/algebra",
    });
  });

  it("refuses the record of canon#46: its time is later than the time when GitHub got the pull request", () => {
    const problems = timeProblems(readOfRecord(fixture, "fixture.json"), times);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/later than the time when GitHub got the pull request/);
  });

  it("refuses a record whose head commit has a date in the future: the bound is the time of GitHub", () => {
    const read = readOfRecord(futureCommit, "future.json");
    expect(read.observedAt).toBe("2026-12-03T13:00:00Z");
    expect(timeProblems(read, times)[0]).toMatch(/later than the time when GitHub got the pull request/);
    expect(timeProblems(read, { ...times, notAfter: "2026-12-03T13:05:00Z" })).toEqual([]);
  });

  it("permits a skew of the clocks of 2 minutes after the time of GitHub, and no more", () => {
    const at = (ms: number): string => new Date(Date.parse(times.notAfter) + ms).toISOString();
    const base = readOfRecord(fixture, "fixture.json");
    expect(timeProblems({ ...base, observedAt: at(CLOCK_SKEW_MS) }, times)).toEqual([]);
    expect(timeProblems({ ...base, observedAt: at(CLOCK_SKEW_MS + 1000) }, times)).toHaveLength(1);
  });

  it("throws when the upper bound is not a time", () => {
    expect(() => timeProblems(readOfRecord(fixture, "fixture.json"), { notAfter: "" })).toThrow(/not a time/);
  });

  it("passes the same record with a time between the two bounds, and at each end", () => {
    for (const observedAt of ["2026-12-03T12:20:00Z", times.notAfter, times.read]) {
      expect(timeProblems({ ...readOfRecord(fixture, "fixture.json"), observedAt }, times), observedAt).toEqual([]);
    }
  });

  it("refuses a time earlier than the commit that the record reads", () => {
    expect(timeProblems({ ...readOfRecord(fixture, "fixture.json"), observedAt: "2026-12-03T11:00:00Z" }, times)[0]).toMatch(/earlier than the commit/);
  });

  it("compares the instants, not the texts of the times", () => {
    const read = { ...readOfRecord(fixture, "fixture.json"), observedAt: "2026-12-03T07:20:00-05:00" };
    expect(timeProblems(read, times)).toEqual([]);
    expect(timeProblems({ ...read, observedAt: "2026-12-03T07:40:00-05:00" }, times)).toHaveLength(1);
  });

  it("refuses a text that is not a time, and passes a record with no time", () => {
    expect(timeProblems({ ...readOfRecord(fixture, "fixture.json"), observedAt: "today" }, times)[0]).toMatch(/is not a time/);
    expect(timeProblems(readOfRecord({ id: "package.x", attrs: {}, envelope: {} }, "x.json"), times)).toEqual([]);
  });

  it("takes the repository of a result record from its attributes, and no repository with no commit", () => {
    expect(readOfRecord({ id: "result.x", attrs: { repository: "owner/name", commit: "c" } }, "x.json").repository).toBe("owner/name");
    expect(readOfRecord({ id: "finding.x", attrs: {}, edges: [{ type: "about", to: "repository.owner.name" }] }, "x.json").repository).toBeUndefined();
    expect(readOfRecord({ id: "finding.x", attrs: { commit: "c" }, edges: [{ type: "part-of", to: "repository.owner.my.name" }] }, "x.json").repository).toBe("owner/my.name");
  });
});
