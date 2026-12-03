import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readOfRecord, timeProblems } from "./record-time.ts";

/** The finding record of canon#46, as it merged. Its time is later than its head commit. */
const fixture: unknown = JSON.parse(readFileSync(new URL("../fixtures/observed-after-head.json", import.meta.url), "utf8"));

/** The commit times of canon#46: the head commit 63acff2, and the commit 000371f of the read. */
const times = { head: "2026-12-03T12:24:58Z", read: "2026-12-03T11:03:12Z" };

describe("the time gate of a record", () => {
  it("reads the time, the commit and the repository of a finding", () => {
    expect(readOfRecord(fixture, "fixture.json")).toEqual({
      id: "finding.mark1russell7.algebra.statistics",
      observedAt: "2026-12-03T12:40:00Z",
      commit: "000371f1de333a0579a72593eb5e4a31df34cf96",
      repository: "mark1russell7/algebra",
    });
  });

  it("refuses the record of canon#46: its time is later than its head commit", () => {
    const problems = timeProblems(readOfRecord(fixture, "fixture.json"), times);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/later than the head commit/);
  });

  it("passes the same record with a time between the two commits, and at each end", () => {
    for (const observedAt of ["2026-12-03T12:20:00Z", times.head, times.read]) {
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
