import { seedOf } from "@mark1russell7/rigor-generators";
import { binomialTest } from "@mark1russell7/rigor-statistics";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { shareOfSample } from "./close-sample.ts";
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
  type TrialInput,
  trialRecord,
  type TrialSample,
  trialStatusOf,
  type TrialTarget,
} from "./trials.ts";
import { TEAM } from "./team.ts";
import { CLOSE_SAMPLE, RATE_POOR, RATE_WRONG, trialLimits, trialChances, type TrialLimits, trialPlanOf } from "./trial-limits.ts";
import type { EntityRecord } from "./types.ts";

/** The count of closes that takes a kind live with the limits of today. */
const CLOSES = trialChances(trialLimits(), 0.5).closes ?? 0;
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
  return { kind: kindRecord(), trial: undefined, targets: targets(2 * trialLimits().wave), closes: [], others: 100, date: "2026-12-01", commit: COMMIT, ...more };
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

  it("makes a kind live only at the count of closes of the limits, so an early wave with one close does not", () => {
    expect(CLOSES).toBeGreaterThan(1);
    expect(decideTrial(many(CLOSES, "closed")).state).toBe("live");
    expect(decideTrial([...many(CLOSES, "closed"), ...many(trialLimits().most - CLOSES, "time")]).state).toBe("live");
    expect(decideTrial(many(CLOSES - 1, "closed")).state).toBe("trial");
    expect(decideTrial([...many(CLOSES - 1, "closed"), ...many(1, "pending")]).state).toBe("trial");
  });

  it("refuses a kind when the floor is not possible, also if each sample that is left closes", () => {
    const last = trialLimits().most - CLOSES;
    expect(decideTrial(many(last, "time")).state).toBe("trial");
    const refused = decideTrial(many(last + 1, "time"));
    expect(refused.state).toBe("refused");
    expect(refused.reason).toContain(`${String(last + 1)} timed out`);
  });

  it("does not let gone samples lower the closes that a kind needs", () => {
    expect(decideTrial([...many(CLOSES, "closed"), ...many(10, "gone")]).state).toBe("live");
    expect(decideTrial([...many(CLOSES - 1, "closed"), ...many(trialLimits().most - CLOSES, "gone")]).state).toBe("trial");
    expect(decideTrial([...many(CLOSES - 1, "closed"), ...many(trialLimits().most - CLOSES + 1, "gone")]).state).toBe("refused");
    expect(decideTrial(many(trialLimits().most, "gone")).state).toBe("refused");
  });

  it("holds the chance of a poor kind at each measured share and each count of samples, also where the floor permits more", () => {
    let held = 0;
    for (const share of [0.01, 0.0247, 0.0258, 0.05, 0.1]) {
      const limits = trialPlanOf({ days: 30, share, low: share, high: share })?.limits;
      if (limits?.poor === undefined) throw new Error(`no plan for ${String(share)}`);
      for (let most = 1; most <= limits.most; most++) {
        for (let closes = 1; closes <= Math.min(most, 6); closes++) {
          const samples = Array.from({ length: most }, (_, i) => sample(`target.kind.a.b.x${String(i)}`, i < closes ? "closed" : "time"));
          const { state, reason } = decideTrial(samples, { ...limits, most });
          if (state === "live") expect(binomialTest(closes, most, limits.poor.share, "greater"), `${String(closes)} of ${String(most)} at ${String(share)}`).toBeLessThanOrEqual(RATE_WRONG);
          else if (decideTrial(samples, { ...limits, most, poor: undefined }).state === "live") {
            expect(reason).toMatch(/A poor kind gives \d+ closes of \d+ samples too often/u);
            held += 1;
          }
        }
      }
    }
    expect(held).toBeGreaterThan(0);
  });

  it("reads the floor and the count of the limits that it gets", () => {
    expect(decideTrial(many(5, "closed"), { most: 20, floor: 0.5 }).state).toBe("trial");
    expect(decideTrial(many(5, "closed"), { most: 5, floor: 0.5 }).state).toBe("live");
  });
});

describe("mergeCounts", () => {
  it("counts the merge of a person who is not the author and not the proposer, and of a person of the team for each kind", () => {
    const counts = (mergedBy: string | undefined, proposer: string, author = "octocat"): boolean => mergeCounts({ author, repository: "acme/r0", ...(mergedBy === undefined ? {} : { mergedBy }) }, proposer);
    const person = TEAM.find((account) => account.kind === "person")?.login ?? "";
    const test = TEAM.find((account) => account.kind === "test")?.login ?? "";
    expect(counts("keeper", "someone")).toBe(true);
    expect(counts("Someone", "someone")).toBe(false);
    expect(counts(person.toUpperCase(), person)).toBe(true);
    expect(counts(test, test)).toBe(false);
    expect(counts(undefined, "someone")).toBe(false);
    // The agent of the trial that merges its own work does not count, also when it is a person of the team
    expect(counts("OctoCat", "someone")).toBe(false);
    expect(counts(person, "someone", person)).toBe(false);
    for (const bot of ["mergify[bot]", "acme-bot"]) expect(counts(bot, "someone"), bot).toBe(false);
  });
});

describe("planTrial", () => {
  it("draws the first wave of samples from the targets with a home, with one result for one commit", () => {
    const first = planTrial(input());
    expect(first.samples).toHaveLength(trialLimits().wave);
    expect(first.samples.every((one) => one.outcome === "pending" && one.drawn === "2026-12-01" && one.commit === COMMIT)).toBe(true);
    expect(new Set(first.samples.map((one) => one.target)).size).toBe(trialLimits().wave);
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
      const left = targets(2 * trialLimits().wave).filter((one) => present || one.id !== target);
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
    // The agent that wrote the pull request merged it, or a bot merged it: no person decided the close
    expect(settle([close(target, { mergedBy: "octocat" })])?.outcome).toBe("gone");
    expect(settle([close(target, { mergedBy: "mergify[bot]" })])?.outcome).toBe("gone");
    // A later close with the merge of a person counts
    expect(settle([close(target, { mergedBy: "octocat" }), close(target, { mergedBy: "acme" })])?.outcome).toBe("closed");
  });

  it("takes the wave, the count, the days and the floor from the limits that it gets", () => {
    const limits: TrialLimits = { wave: 2, most: 3, days: 7, floor: 0.4 };
    const first = planTrial(input({ limits }));
    expect(first.samples).toHaveLength(2);
    expect(planTrial(input({ limits, trial: first, date: "2026-12-08" })).samples.map((one) => one.outcome)).toEqual(["pending", "pending"]);
    const late = planTrial(input({ limits, trial: first, date: "2026-12-09" }));
    // The two samples time out after 7 days, and one close of three is below the floor
    expect(late.samples.map((one) => one.outcome)).toEqual(["time", "time"]);
    expect(late.state).toBe("refused");
    expect(planTrial(input({ limits: { ...limits, floor: 0.05 }, trial: first, date: "2026-12-09" })).samples.map((one) => one.outcome)).toEqual(["time", "time", "pending"]);
  });

  it("times out a sample after its days, and refills the wave up to the most samples", () => {
    const target = "target.kind.someone.entries.x0";
    const late = planTrial(input({ trial: trialOf([sample(target)]), date: "2027-01-01" }));
    expect(trialLimits().days).toBe(30);
    expect(late.samples.find((one) => one.target === target)).toMatchObject({ outcome: "time", decided: "2027-01-01" });
    expect(late.samples.filter((one) => one.outcome === "pending")).toHaveLength(trialLimits().wave);
    const gone = Array.from({ length: trialLimits().most - trialLimits().wave }, (_, i) => sample(`target.kind.someone.entries.old${String(i)}`, "gone"));
    const full = planTrial(input({ trial: trialOf(gone) }));
    expect(full.samples).toHaveLength(trialLimits().most);
    expect(planTrial(input({ trial: full })).samples).toHaveLength(trialLimits().most);
  });

  it("refuses a kind when the samples that are left cannot reach the floor", () => {
    const gone = Array.from({ length: trialLimits().most - 1 }, (_, i) => sample(`target.kind.someone.entries.old${String(i)}`, "gone"));
    const refused = planTrial(input({ trial: trialOf(gone) }));
    expect(refused.state).toBe("refused");
    expect(refused.samples).toHaveLength(trialLimits().most - 1);
  });

  it("ends the trial of a kind with no close as refused, when the second wave times out", () => {
    // these limits refuse a kind after 10 samples with no close, so the trial ends before all samples are drawn
    const limits: TrialLimits = { wave: 5, most: 20, days: 30, floor: 0.5 };
    let trial: Trial | undefined;
    const changes: string[] = [];
    for (let day = 0; day < 100; day++) {
      const date = new Date(Date.UTC(2026, 11, 24 + day)).toISOString().slice(0, 10);
      const next = planTrial(input({ limits, trial, targets: targets(40), date }));
      const failed = next.samples.filter((one) => one.outcome === "time").length;
      if (next.samples.length !== trial?.samples.length || next.state !== trial.state) changes.push(`${date} ${next.state} ${String(failed)}/${String(next.samples.length)}`);
      trial = next;
    }
    expect(changes).toEqual(["2026-12-24 trial 0/5", "2027-01-24 trial 5/10", "2027-02-24 refused 10/10"]);
  });

  /** This function plans a trial one time at each end of the days of a sample, until it ends. It gives each plan. */
  function plansOf(more: Partial<TrialInput>, plans: number): readonly Trial[] {
    const made: Trial[] = [];
    for (let plan = 0; plan < plans && (made.at(-1)?.state ?? "trial") === "trial"; plan++) {
      const date = new Date(Date.UTC(2026, 11, 1 + plan * (trialLimits().days + 1))).toISOString().slice(0, 10);
      made.push(planTrial(input({ ...more, trial: made.at(-1), date })));
    }
    return made;
  }

  it("ends each trial, also when the kind gives fewer targets than the trial can draw", () => {
    const { most, wave } = trialLimits();
    fc.assert(
      fc.property(fc.integer({ min: 1, max: most + wave }), (count) => {
        const last = plansOf({ targets: targets(count) }, Math.ceil(most / wave) + 1).at(-1);
        expect(last?.state, `${String(count)} targets`).toBe("refused");
        expect(last?.samples.length).toBeLessThanOrEqual(count);
      }),
      { seed: seedOf("trial-end"), numRuns: 60 },
    );
  });

  it("waits for new targets until the days of the last draw are over, and then ends with the samples that it has", () => {
    const two = targets(2);
    const done = trialOf([{ ...sample(two[0]!.id, "gone"), decided: "2026-12-03" }, { ...sample(two[1]!.id, "gone"), decided: "2026-12-03" }]);
    // The samples are from 2026-12-01, and the days of the limits are 30
    expect(planTrial(input({ trial: done, targets: [], date: "2026-12-31" }))).toMatchObject({ state: "trial", samples: done.samples });
    const end = planTrial(input({ trial: done, targets: [], date: "2027-01-01" }));
    expect(end.state).toBe("refused");
    expect(end.reason).toMatch(/gives no other target, so the trial ends with its 2 samples\.$/u);
    // A new target keeps the trial open, also when its home does not exist at this time
    expect(planTrial(input({ trial: done, targets: targets(3).slice(2), date: "2027-01-01" }))).toMatchObject({ state: "trial", samples: { length: 3 } });
    expect(planTrial(input({ trial: done, targets: targets(3, false).slice(2), date: "2027-01-01" }))).toMatchObject({ state: "trial", samples: { length: 2 } });
    // A program that fails gives no complete list of targets
    expect(planTrial(input({ trial: done, targets: [], failures: 1, date: "2027-01-01" }))).toMatchObject({ state: "trial", samples: done.samples });
  });

  it("makes a small kind live on its closes, with the error of the design for a poor kind", () => {
    const { most, poor } = trialLimits();
    expect(poor).toEqual({ share: shareOfSample(CLOSE_SAMPLE).low * RATE_POOR, wrong: RATE_WRONG });
    const endOf = (closed: number, count: number): Trial["state"] =>
      planTrial(input({ trial: trialOf(targets(count).map(({ id }, i) => sample(id, i < closed ? "closed" : "time"))), targets: [], date: "2027-01-01" })).state;
    for (let count = 1; count < most; count++) {
      let closes = 0;
      while (closes <= count && endOf(closes, count) !== "live") closes++;
      expect(closes, String(count)).toBeGreaterThan(0);
      expect(closes, String(count)).toBeLessThanOrEqual(Math.min(CLOSES, count));
      expect(binomialTest(closes, count, poor?.share ?? 1, "greater"), `${String(closes)} of ${String(count)}`).toBeLessThanOrEqual(RATE_WRONG);
    }
    // The limit of the live targets holds for a small kind also
    const held = planTrial(input({ trial: trialOf([sample("target.kind.someone.entries.x0", "closed")]), targets: [], others: LIVE_COUNT_LIMIT + 1, date: "2027-01-01" }));
    expect(held).toMatchObject({ state: "trial", samples: { length: 1 } });
  });

  it("makes a kind live on its closes, and then keeps the trial as it is", () => {
    const closed = Array.from({ length: CLOSES }, (_, i) => ({ ...sample(`target.kind.someone.entries.done${String(i)}`, "closed"), decided: "2026-12-05" }));
    const live = planTrial(input({ trial: trialOf(closed), date: "2026-12-06" }));
    expect(live.state).toBe("live");
    expect(planTrial(input({ trial: live, date: "2026-12-20", targets: [] }))).toEqual(live);
  });

  it("keeps a kind in trial when it takes the count past the limit", () => {
    const closed = Array.from({ length: CLOSES }, (_, i) => ({ ...sample(`target.kind.someone.entries.done${String(i)}`, "closed"), decided: "2026-12-05" }));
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
