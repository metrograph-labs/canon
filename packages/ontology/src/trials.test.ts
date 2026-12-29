import { describe, expect, it } from "vitest";
import {
  decideTrial,
  kindStatesOf,
  LIVE_COUNT_LIMIT,
  mergeCounts,
  planTrial,
  programHashOf,
  readTrial,
  type TargetClose,
  type Trial,
  TRIAL_MOST,
  type TrialInput,
  trialRecord,
  type TrialSample,
  trialStatusOf,
  type TrialTarget,
  TRIAL_WAVE,
} from "./trials.ts";
import { TEAM } from "./team.ts";
import type { EntityRecord } from "./types.ts";

const KIND = "target-kind.someone.entries";
const COMMIT = "c".repeat(40);

function kindRecord(program = '{"tag":"lit","value":false}', subject = "function"): EntityRecord {
  return { id: KIND, kind: "target-kind", attrs: { title: "Entries", subject, why: "A need.", proposer: "Someone", program } };
}

/** The targets `target.kind.someone.entries.x<i>`, in the homes `acme/r0` to `acme/r2`. */
function targets(count: number, homeExists = true): TrialTarget[] {
  return Array.from({ length: count }, (_, i) => ({ id: `target.kind.someone.entries.x${String(i)}`, home: `acme/r${String(i % 3)}`, homeExists }));
}

function sample(target: string, outcome: TrialSample["outcome"] = "pending", drawn = "2026-12-01"): TrialSample {
  return { target, home: "acme/r0", drawn, commit: COMMIT, outcome };
}

function input(more: Partial<TrialInput> = {}): TrialInput {
  return { kind: kindRecord(), trial: undefined, targets: targets(8), closes: [], others: 100, date: "2026-12-01", commit: COMMIT, ...more };
}

function trialOf(samples: readonly TrialSample[], state: Trial["state"] = "trial"): Trial {
  return { kind: KIND, programHash: programHashOf(kindRecord()), started: "2026-12-01", state, reason: "A test.", samples };
}

function close(target: string, more: Partial<TargetClose> = {}): TargetClose {
  return { target, repository: "acme/r0", author: "octocat", mergedBy: "keeper", mergedAt: "2026-12-10T12:00:00Z", url: "https://github.com/acme/r0/pull/1", ...more };
}

describe("programHashOf", () => {
  it("ignores the spaces of the program, and changes with the program and the subject", () => {
    expect(programHashOf(kindRecord('{ "tag" : "lit", "value": false }'))).toBe(programHashOf(kindRecord()));
    expect(programHashOf(kindRecord('{"tag":"lit","value":true}'))).not.toBe(programHashOf(kindRecord()));
    expect(programHashOf(kindRecord(undefined, "package"))).not.toBe(programHashOf(kindRecord()));
  });
});

describe("readTrial and trialRecord", () => {
  it("read back the record of a trial, and refuse a record with a sample that is not valid", () => {
    const trial = trialOf([sample("target.kind.someone.entries.x1"), { ...sample("target.kind.someone.entries.x2", "closed"), decided: "2026-12-03", pr: "https://github.com/acme/r0/pull/1", author: "octocat" }]);
    const record = trialRecord(trial);
    expect(record.id).toBe("trial.someone.entries");
    expect(readTrial(record)).toEqual(trial);
    expect(readTrial({ ...record, attrs: { ...record.attrs, samples: [{ target: "t" }] } })).toBeUndefined();
    expect(readTrial({ ...record, attrs: { ...record.attrs, state: "open" } })).toBeUndefined();
    expect(readTrial(undefined)).toBeUndefined();
  });
});

describe("trialStatusOf and kindStatesOf", () => {
  it("give the state trial with no open sample for a kind with no trial or a trial of another program", () => {
    expect(trialStatusOf(kindRecord(), undefined)).toEqual({ state: "trial", open: new Set() });
    expect(trialStatusOf(kindRecord('{"tag":"lit","value":true}'), trialOf([], "live")).state).toBe("trial");
    expect(trialStatusOf(kindRecord(), trialOf([sample("a"), sample("b", "time")]))).toEqual({ state: "trial", open: new Set(["a"]) });
  });

  it("give the state of each target kind of the records", () => {
    const states = kindStatesOf([kindRecord(), trialRecord(trialOf([], "live")), { ...kindRecord(), id: "target-kind.someone.other" }]);
    expect([...states]).toEqual([
      [KIND, "live"],
      ["target-kind.someone.other", "trial"],
    ]);
  });
});

describe("decideTrial", () => {
  const many = (count: number, outcome: TrialSample["outcome"]): TrialSample[] => Array.from({ length: count }, (_, i) => sample(`${outcome}${String(i)}`, outcome));

  it("makes a kind live when the low end of the Wilson interval of the closes reaches the floor, and a pending sample counts as a failure", () => {
    expect(decideTrial(many(5, "closed")).state).toBe("live");
    expect(decideTrial([...many(4, "closed"), ...many(1, "pending")]).state).toBe("trial");
  });

  it("refuses a kind when the floor is not possible, also if each sample that is left closes", () => {
    expect(decideTrial(many(5, "time")).state).toBe("trial");
    const refused = decideTrial(many(6, "time"));
    expect(refused.state).toBe("refused");
    expect(refused.reason).toContain("6 timed out");
  });

  it("does not count a gone sample", () => {
    expect(decideTrial([...many(5, "closed"), ...many(10, "gone")]).state).toBe("live");
  });
});

describe("mergeCounts", () => {
  it("counts the merge of each account but the proposer, and the merge of a person of the team for each kind", () => {
    const person = TEAM.find((account) => account.kind === "person")?.login ?? "";
    const test = TEAM.find((account) => account.kind === "test")?.login ?? "";
    expect(mergeCounts("keeper", "someone")).toBe(true);
    expect(mergeCounts("Someone", "someone")).toBe(false);
    expect(mergeCounts(person.toUpperCase(), person)).toBe(true);
    expect(mergeCounts(test, test)).toBe(false);
    expect(mergeCounts(undefined, "someone")).toBe(false);
  });
});

describe("planTrial", () => {
  it("draws the first wave of samples from the targets with a home, with one result for one commit", () => {
    const first = planTrial(input());
    expect(first.samples).toHaveLength(TRIAL_WAVE);
    expect(first.samples.every((one) => one.outcome === "pending" && one.drawn === "2026-12-01" && one.commit === COMMIT)).toBe(true);
    expect(new Set(first.samples.map((one) => one.target)).size).toBe(TRIAL_WAVE);
    expect(first).toMatchObject({ kind: KIND, started: "2026-12-01", state: "trial" });
    expect(planTrial(input())).toEqual(first);
    expect(planTrial(input({ commit: "d".repeat(40) })).samples.map((one) => one.target)).not.toEqual(first.samples.map((one) => one.target));
  });

  it("gives a home with many targets about the draws of a home with one target", () => {
    const crowd = [...Array.from({ length: 10 }, (_, i) => ({ id: `target.kind.someone.entries.a${String(i)}`, home: "acme/big", homeExists: true })), { id: "target.kind.someone.entries.b", home: "acme/small", homeExists: true }];
    let small = 0;
    for (let run = 0; run < 50; run += 1) {
      const commit = run.toString(16).padStart(40, "0");
      if (planTrial(input({ targets: crowd, commit })).samples.some((one) => one.target === "target.kind.someone.entries.b")) small += 1;
    }
    // A draw with equal weights gives the small home 5 of 11 times, about 23 of 50 runs
    expect(small).toBeGreaterThan(40);
  });

  it("draws no sample when no target has a home", () => {
    const empty = planTrial(input({ targets: targets(4, false) }));
    expect(empty.samples).toEqual([]);
    expect(empty.reason).toContain("no target with a home");
  });

  it("closes a sample only for a merged pull request of another person in its home, in its days, when the kind does not give it now", () => {
    const target = "target.kind.someone.entries.x0";
    const settle = (closes: readonly TargetClose[], present = false): TrialSample | undefined => {
      const left = targets(8).filter((one) => present || one.id !== target);
      return planTrial(input({ trial: trialOf([sample(target)]), targets: left, closes, date: "2026-12-12" })).samples.find((one) => one.target === target);
    };
    expect(settle([close(target)])).toMatchObject({ outcome: "closed", decided: "2026-12-10", author: "octocat", pr: "https://github.com/acme/r0/pull/1" });
    expect(settle([close(target, { repository: "ACME/R0" })])?.outcome).toBe("closed");
    expect(settle([close(target)], true)?.outcome).toBe("pending");
    expect(settle([close(target, { author: "SOMEONE" })])).toMatchObject({ outcome: "gone", decided: "2026-12-12" });
    expect(settle([close(target, { author: "renovate[bot]" })])?.outcome).toBe("gone");
    expect(settle([close(target, { repository: "acme/r1" })])?.outcome).toBe("gone");
    expect(settle([close(target, { mergedAt: "2026-11-30T23:00:00Z" })])?.outcome).toBe("gone");
    expect(settle([close("target.kind.someone.entries.x9")])?.outcome).toBe("gone");
    // A close that the proposer merged does not count, and a close with no known merger does not count
    expect(settle([close(target, { mergedBy: "SomeOne" })])?.outcome).toBe("gone");
    const { mergedBy: _, ...unknown } = close(target);
    expect(settle([unknown])?.outcome).toBe("gone");
    // A contributor with write access merges their own pull request
    expect(settle([close(target, { mergedBy: "octocat" })])?.outcome).toBe("closed");
  });

  it("times out a sample after its days, and refills the wave up to the most samples", () => {
    const target = "target.kind.someone.entries.x0";
    const late = planTrial(input({ trial: trialOf([sample(target)]), date: "2027-01-01" }));
    expect(late.samples.find((one) => one.target === target)).toMatchObject({ outcome: "time", decided: "2027-01-01" });
    expect(late.samples.filter((one) => one.outcome === "pending")).toHaveLength(TRIAL_WAVE);
    const gone = Array.from({ length: TRIAL_MOST - TRIAL_WAVE }, (_, i) => sample(`target.kind.someone.entries.old${String(i)}`, "gone"));
    const full = planTrial(input({ trial: trialOf(gone) }));
    expect(full.samples).toHaveLength(TRIAL_MOST);
    expect(planTrial(input({ trial: full })).samples).toHaveLength(TRIAL_MOST);
  });

  it("refuses a kind when the samples that are left cannot reach the floor", () => {
    const gone = Array.from({ length: TRIAL_MOST - 1 }, (_, i) => sample(`target.kind.someone.entries.old${String(i)}`, "gone"));
    const refused = planTrial(input({ trial: trialOf(gone) }));
    expect(refused.state).toBe("refused");
    expect(refused.samples).toHaveLength(TRIAL_MOST - 1);
  });

  it("ends the trial of a kind with no close as refused, when the second wave times out", () => {
    let trial: Trial | undefined;
    const changes: string[] = [];
    for (let day = 0; day < 100; day++) {
      const date = new Date(Date.UTC(2026, 11, 24 + day)).toISOString().slice(0, 10);
      const next = planTrial(input({ trial, targets: targets(40), date }));
      const failed = next.samples.filter((one) => one.outcome === "time").length;
      if (next.samples.length !== trial?.samples.length || next.state !== trial.state) changes.push(`${date} ${next.state} ${String(failed)}/${String(next.samples.length)}`);
      trial = next;
    }
    expect(changes).toEqual(["2026-12-24 trial 0/5", "2027-01-24 trial 5/10", "2027-02-24 refused 10/10"]);
  });

  it("makes a kind live on its closes, and then keeps the trial as it is", () => {
    const closed = Array.from({ length: 5 }, (_, i) => ({ ...sample(`target.kind.someone.entries.done${String(i)}`, "closed"), decided: "2026-12-05" }));
    const live = planTrial(input({ trial: trialOf(closed), date: "2026-12-06" }));
    expect(live.state).toBe("live");
    expect(planTrial(input({ trial: live, date: "2026-12-20", targets: [] }))).toEqual(live);
  });

  it("keeps a kind in trial when it takes the count past the limit", () => {
    const closed = Array.from({ length: 5 }, (_, i) => ({ ...sample(`target.kind.someone.entries.done${String(i)}`, "closed"), decided: "2026-12-05" }));
    const held = planTrial(input({ trial: trialOf(closed), others: LIVE_COUNT_LIMIT }));
    expect(held.state).toBe("trial");
    expect(held.reason).toContain(`past the limit ${String(LIVE_COUNT_LIMIT)}`);
  });

  it("starts the trial again for another version of the program", () => {
    const old = trialOf([sample("target.kind.someone.entries.x0", "closed")], "live");
    const next = planTrial(input({ kind: kindRecord('{"tag":"lit","value":true}'), trial: old, date: "2026-12-07" }));
    expect(next).toMatchObject({ started: "2026-12-07", state: "trial" });
    expect(next.samples.every((one) => one.outcome === "pending")).toBe(true);
  });
});
