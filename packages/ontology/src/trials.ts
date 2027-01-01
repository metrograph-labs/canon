// The trial of a target kind. A new kind gives no claimable target. The import job draws a few of its targets, and
// people close them. The share of the closes decides if the kind goes live or is refused.
import { arrayOf, readArray, textOf } from "@mark1russell7/optional/read";
import { canonicalHash, deriveSeed, plackettLuceOrder, seedOf } from "@mark1russell7/rigor-generators";
import { binomialTest, wilson } from "@mark1russell7/rigor-statistics";
import { isLive } from "./grammar.ts";
import { mergeCloses, mergerClassOf } from "./merger.ts";
import { TEAM } from "./team.ts";
import { trialLimits, type TrialLimits } from "./trial-limits.ts";
import type { EntityRecord } from "./types.ts";

/**
 * The most targets of the ontology with a new live kind. A kind that takes the count past this limit stays in the
 * state trial. The limit goes up when the measures of the read path (the count, the board, the site and the queries)
 * show that they hold at the next rung.
 */
export const LIVE_COUNT_LIMIT = 10_000;

/** The milliseconds of one day. */
const DAY_MS = 86_400_000;

/** The state of a trial. `trial`: only the open samples are claimable. `live`: each target with a home is claimable. `refused`: no target is claimable. */
export type TrialState = "trial" | "live" | "refused";

/**
 * The outcome of a sample. `pending`: it is open. `closed`: a merged pull request of another person names it, and the
 * kind does not give it at this time. A person who is not its author and not the proposer merged that pull request.
 * `gone`: the kind does not give it at this time, and no such pull request names it. `time`: it was open for more than
 * the days of the limits.
 */
export type SampleOutcome = "pending" | "closed" | "gone" | "time";

/** One target that the trial drew. */
export interface TrialSample {
  /** The id of the target. */
  readonly target: string;
  /** The home of the target, as owner/name. */
  readonly home: string;
  /** The UTC date of the draw. */
  readonly drawn: string;
  /** The commit of main that seeded the draw. */
  readonly commit: string;
  readonly outcome: SampleOutcome;
  /** The UTC date of the outcome. A pending sample has no date. */
  readonly decided?: string;
  /** The URL of the pull request that closed the sample. */
  readonly pr?: string;
  /** The GitHub login of the author of that pull request. */
  readonly author?: string;
}

/** The trial of one target kind. */
export interface Trial {
  /** The id of the target kind. */
  readonly kind: string;
  /** The content hash of the subject and the program of the kind. A change of the program starts a new trial. */
  readonly programHash: string;
  /** The UTC date of the start of the trial. */
  readonly started: string;
  readonly state: TrialState;
  /** The reason of the state, in one sentence. */
  readonly reason: string;
  readonly samples: readonly TrialSample[];
}

/** A merged pull request that names a target, as the search of GitHub gives it. */
export interface TargetClose {
  /** The id of the target that a line `Target: <id>` of the body names. */
  readonly target: string;
  /** The repository of the pull request, as owner/name. */
  readonly repository: string;
  /** The GitHub login of the author. */
  readonly author: string;
  /** The GitHub login of the account that merged the pull request. With no value, the search did not read it. */
  readonly mergedBy?: string;
  /** The time of the merge, as an ISO 8601 text. */
  readonly mergedAt: string;
  readonly url: string;
}

/** A target of a kind, as the trial reads it. */
export interface TrialTarget {
  readonly id: string;
  readonly home: string;
  /** This field is `true` when the home repository exists. */
  readonly homeExists: boolean;
}

/** The facts of one plan of a trial. */
export interface TrialInput {
  /** The record of the target kind. */
  readonly kind: EntityRecord;
  /** The trial record of the kind, or `undefined` before the first plan. */
  readonly trial: Trial | undefined;
  /** Each target that the kind gives at this time. */
  readonly targets: readonly TrialTarget[];
  /** The count of the records where the program of the kind fails. The default is 0. With a failure, the targets are not complete. */
  readonly failures?: number | undefined;
  /** The merged pull requests that name a target of the kind. */
  readonly closes: readonly TargetClose[];
  /** The count of the targets of the ontology that the kind does not give. */
  readonly others: number;
  /** The UTC date of the plan. */
  readonly date: string;
  /** The commit of main: the seed of the draws. */
  readonly commit: string;
  /** The limits of the trial. The default is `trialLimits`. */
  readonly limits?: TrialLimits | undefined;
}

/** This function gives the id of the trial record of the target kind `kindId`: `trial.<proposer>.<name>`. */
export function trialIdOf(kindId: string): string {
  return `trial.${kindId.slice("target-kind.".length)}`;
}

/** This function gives the content hash of the subject and the program of a kind. Spaces in the JSON of the program do not count. */
export function programHashOf(kind: EntityRecord): string {
  const text = textOf(kind.attrs, "program") ?? "";
  let program: unknown = text;
  try {
    program = JSON.parse(text);
  } catch {
    // A program that is not JSON keeps its text. The check of the kind reports it.
  }
  return canonicalHash({ subject: textOf(kind.attrs, "subject") ?? "", program });
}

/** This function reads one sample of a trial record, or gives `undefined` for a sample that is not valid. */
function sampleOf(value: unknown): TrialSample | undefined {
  const target = textOf(value, "target");
  const home = textOf(value, "home");
  const drawn = textOf(value, "drawn");
  const commit = textOf(value, "commit");
  const outcome = textOf(value, "outcome");
  if (target === undefined || home === undefined || drawn === undefined || commit === undefined) return undefined;
  if (outcome !== "pending" && outcome !== "closed" && outcome !== "gone" && outcome !== "time") return undefined;
  const decided = textOf(value, "decided");
  const pr = textOf(value, "pr");
  const author = textOf(value, "author");
  return { target, home, drawn, commit, outcome, ...(decided === undefined ? {} : { decided }), ...(pr === undefined ? {} : { pr }), ...(author === undefined ? {} : { author }) };
}

/** This function reads a trial record, or gives `undefined` when the record is missing or not a valid trial. */
export function readTrial(record: EntityRecord | undefined): Trial | undefined {
  if (record?.kind !== "trial") return undefined;
  const kind = textOf(record.attrs, "target_kind");
  const programHash = textOf(record.attrs, "program_hash");
  const started = textOf(record.attrs, "started");
  const state = textOf(record.attrs, "state");
  const reason = textOf(record.attrs, "reason") ?? "";
  const samples = arrayOf(record.attrs, "samples", sampleOf);
  const all = readArray(record.attrs["samples"], (value) => value);
  if (kind === undefined || programHash === undefined || started === undefined || samples === undefined || samples.length !== all?.length) return undefined;
  if (state !== "trial" && state !== "live" && state !== "refused") return undefined;
  return { kind, programHash, started, state, reason, samples };
}

/** This function gives the record of a trial. Its id is `trial.<proposer>.<name>`, and the keys keep one order. */
export function trialRecord(trial: Trial): EntityRecord {
  return {
    id: trialIdOf(trial.kind),
    kind: "trial",
    attrs: {
      target_kind: trial.kind,
      program_hash: trial.programHash,
      started: trial.started,
      state: trial.state,
      reason: trial.reason,
      samples: trial.samples.map((sample) => ({
        target: sample.target,
        home: sample.home,
        drawn: sample.drawn,
        commit: sample.commit,
        outcome: sample.outcome,
        ...(sample.decided === undefined ? {} : { decided: sample.decided }),
        ...(sample.pr === undefined ? {} : { pr: sample.pr }),
        ...(sample.author === undefined ? {} : { author: sample.author }),
      })),
    },
  };
}

/** The state of a kind for the target query: its state, and the open samples, which are claimable in the state trial. */
export interface TrialStatus {
  readonly state: TrialState;
  readonly open: ReadonlySet<string>;
}

/**
 * This function gives the state of a kind from its trial record. With no trial record, or a record of another version
 * of the program, the kind is in the state trial with no open sample.
 */
export function trialStatusOf(kind: EntityRecord, trial: Trial | undefined): TrialStatus {
  if (trial === undefined || trial.kind !== kind.id || trial.programHash !== programHashOf(kind)) return { state: "trial", open: new Set() };
  return { state: trial.state, open: new Set(trial.samples.filter((sample) => sample.outcome === "pending").map((sample) => sample.target)) };
}

/** This function gives the state of each live target kind of the records, by its id, in the order of the ids. */
export function kindStatesOf(records: readonly EntityRecord[]): Map<string, TrialState> {
  const trials = new Map(records.filter((record) => record.kind === "trial").map((record) => [record.id, record]));
  const kinds = records.filter((record) => record.kind === "target-kind" && isLive(record)).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return new Map(kinds.map((kind) => [kind.id, trialStatusOf(kind, readTrial(trials.get(trialIdOf(kind.id)))).state]));
}

/** The decision of the samples of a trial. */
export interface TrialDecision {
  readonly state: TrialState;
  readonly reason: string;
}

/**
 * This function decides a trial from its samples. A kind goes live when its closes reach the floor, also if each open
 * sample and each draw that is left does not close. So an early wave with one close does not make a kind live, and the
 * trial has the errors of its plan. The kind is refused when it cannot reach the floor, also if each open sample and
 * each draw that is left closes. A gone sample is no close, but it keeps its place in the count. So gone samples do not
 * lower the closes that a kind needs, and a trial whose samples are all gone is refused. With the field `poor` of the
 * limits, the closes must also be too many for a poor kind.
 */
export function decideTrial(samples: readonly TrialSample[], { most, floor, poor }: Pick<TrialLimits, "most" | "floor" | "poor"> = trialLimits()): TrialDecision {
  const closed = samples.filter((sample) => sample.outcome === "closed").length;
  const failed = samples.filter((sample) => sample.outcome === "time").length;
  const pending = samples.filter((sample) => sample.outcome === "pending").length;
  const rest = Math.max(0, most - samples.length);
  const shares = `${String(closed)} of ${String(closed + failed + pending)} samples closed`;
  const count = Math.max(most, samples.length);
  const isPoor = (closes: number): boolean => poor !== undefined && binomialTest(Math.min(closes, count), count, poor.share, "greater") > poor.wrong;
  const reaches = (closes: number): boolean => closes > 0 && wilson(closes, count).low >= floor && !isPoor(closes);
  if (reaches(closed)) return { state: "live", reason: `${shares}. The low end is at or above the floor ${String(floor)}, also if no other sample closes.` };
  const best = closed + pending + rest;
  if (!reaches(best)) {
    if (wilson(best, count).low >= floor && isPoor(best)) {
      return { state: "refused", reason: `${shares}, and ${String(failed)} timed out. A poor kind gives ${String(best)} closes of ${String(count)} samples too often.` };
    }
    return { state: "refused", reason: `${shares}, and ${String(failed)} timed out. The floor ${String(floor)} is not possible with the samples that are left.` };
  }
  return { state: "trial", reason: `${shares}, and ${String(pending)} are open.` };
}

/** This function gives the time of the start of a UTC date, in milliseconds. */
function dayOf(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

/** The logins of the people of the team, in lower case. */
const TEAM_PEOPLE: ReadonlySet<string> = new Set(TEAM.filter((account) => account.kind === "person").map((account) => account.login.toLowerCase()));

/**
 * This function tells if the merge of a close counts for a kind of `proposer`. The merge must be the decision of a person
 * who did not write the pull request. So the agent that closes a sample cannot merge its own work, and a bot cannot pass
 * it. The proposer cannot pass their own kind with a merge. A person of the team merges the pull requests of each
 * contributor, so their merge counts also for a kind that they proposed. A close whose merger is not known does not count.
 */
export function mergeCounts({ author, mergedBy, repository }: Pick<TargetClose, "author" | "mergedBy" | "repository">, proposer: string): boolean {
  if (mergedBy === undefined || !mergeCloses(mergerClassOf({ author, mergedBy, owner: repository.slice(0, repository.indexOf("/")) }))) return false;
  const merger = mergedBy.toLowerCase();
  return merger !== proposer.toLowerCase() || TEAM_PEOPLE.has(merger);
}

/** This function gives the outcome of an open sample from the closes and the targets of today. */
function settle(sample: TrialSample, input: TrialInput, present: ReadonlySet<string>, proposer: string, days: number): TrialSample {
  const start = dayOf(sample.drawn);
  const end = start + (days + 1) * DAY_MS;
  const close = input.closes.find((candidate) => {
    const merged = Date.parse(candidate.mergedAt);
    const author = candidate.author.toLowerCase();
    return (
      candidate.target === sample.target &&
      candidate.repository.toLowerCase() === sample.home.toLowerCase() &&
      author !== proposer &&
      !author.endsWith("[bot]") &&
      mergeCounts(candidate, proposer) &&
      merged >= start &&
      merged < end
    );
  });
  if (close !== undefined && !present.has(sample.target)) {
    return { ...sample, outcome: "closed", decided: close.mergedAt.slice(0, 10), pr: close.url, author: close.author };
  }
  if (!present.has(sample.target)) return { ...sample, outcome: "gone", decided: input.date };
  if (dayOf(input.date) >= end) return { ...sample, outcome: "time", decided: input.date };
  return sample;
}

/**
 * This function draws `count` targets from the candidates, without replacement. A home with many candidates does not
 * get many draws. The weight of a candidate is one over the count of the candidates of its home. The commit and the
 * count of the samples seed the draw, so one plan gives one draw.
 */
function draw(candidates: readonly TrialTarget[], count: number, kindId: string, commit: string, drawn: number): readonly TrialTarget[] {
  const perHome = new Map<string, number>();
  for (const candidate of candidates) perHome.set(candidate.home.toLowerCase(), (perHome.get(candidate.home.toLowerCase()) ?? 0) + 1);
  const seed = deriveSeed(seedOf(commit), `${kindId}:${String(drawn)}`);
  return plackettLuceOrder(seed, candidates, (candidate) => -Math.log(perHome.get(candidate.home.toLowerCase()) ?? 1), (candidate) => candidate.id).slice(0, count);
}

/**
 * This function gives the next version of the trial of a kind. A trial of another version of the program starts again.
 * A live or refused trial does not change. The plan settles each open sample and decides the state from the settled
 * samples. While the kind stays in trial, the plan draws new samples up to the wave and the count of the limits.
 * A kind can give fewer targets than that count. When each one is a settled sample, the trial waits for new targets until
 * the days of the last draw are over. Then it ends, and the limits apply to the samples that it has. A target that waits
 * for its home keeps the trial open. A program that fails at a record also keeps it open, because its targets are not complete.
 * A kind that takes the count past `LIVE_COUNT_LIMIT` stays in the state trial, with no new draw.
 */
export function planTrial(input: TrialInput): Trial {
  const limits = input.limits ?? trialLimits();
  const programHash = programHashOf(input.kind);
  const old = input.trial !== undefined && input.trial.kind === input.kind.id && input.trial.programHash === programHash ? input.trial : undefined;
  if (old !== undefined && old.state !== "trial") return old;
  const proposer = (textOf(input.kind.attrs, "proposer") ?? "").toLowerCase();
  const present = new Set(input.targets.map((target) => target.id));
  const settled = (old?.samples ?? []).map((sample) => (sample.outcome === "pending" ? settle(sample, input, present, proposer, limits.days) : sample));
  const base = { kind: input.kind.id, programHash, started: old?.started ?? input.date };
  const sampled = new Set(settled.map((sample) => sample.target));
  const candidates = input.targets.filter((target) => target.homeExists && !sampled.has(target.id)).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const pending = settled.filter((sample) => sample.outcome === "pending").length;
  if (settled.length > 0) {
    const complete = (input.failures ?? 0) === 0 && input.targets.every((target) => sampled.has(target.id));
    const ended = pending === 0 && complete && dayOf(input.date) >= Math.max(...settled.map((sample) => dayOf(sample.drawn))) + (limits.days + 1) * DAY_MS;
    const decided = decideTrial(settled, ended ? { ...limits, most: settled.length } : limits);
    const decision = ended ? { ...decided, reason: `${decided.reason} The kind gives no other target, so the trial ends with its ${String(settled.length)} samples.` } : decided;
    const total = input.others + input.targets.length;
    if (decision.state === "live" && total > LIVE_COUNT_LIMIT) {
      return { ...base, samples: settled, state: "trial", reason: `${decision.reason} The kind stays in trial: it takes the count to ${String(total)}, past the limit ${String(LIVE_COUNT_LIMIT)}.` };
    }
    if (decision.state !== "trial") return { ...base, samples: settled, ...decision };
  }
  const count = Math.min(limits.wave - pending, limits.most - settled.length);
  const drawn = count > 0 ? draw(candidates, count, input.kind.id, input.commit, settled.length) : [];
  const samples = [...settled, ...drawn.map((target): TrialSample => ({ target: target.id, home: target.home, drawn: input.date, commit: input.commit, outcome: "pending" }))];
  if (samples.length === 0) return { ...base, samples, state: "trial", reason: "The kind gives no target with a home, so the trial has no sample." };
  // New open samples lower the share of the closes and keep the best case, so the state stays trial
  return { ...base, samples, ...decideTrial(samples, limits) };
}
