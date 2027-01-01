// The procedures of the measured closes (roadmap C116). A program with an OpenTelemetry SDK gets a span and a point of
// the duration for each call, a log record for its result, and an error record for a sample that gives no limits.
import {
  closeRateOf,
  type CloseSample,
  closeSampleProblems,
  type CloseShare,
  githubPullSearch,
  limitsRead,
  readOntology,
  targetSpansOf,
  trialLimits,
  type TrialLimits,
  type TrialPlan,
  trialPlanOf,
  withMergers,
} from "@mark1russell7/canon-ontology";
import { diagnostics } from "@mark1russell7/otel-ts/log";
import type { RestClient } from "@procedures/gh";
import { z } from "zod";
import { type CloseClass, readTargetCloses } from "./close-rate-reads.ts";
import { CLOSE_SAMPLE_PLAN, type CloseSamplePlan, readCloseSample } from "./close-sample.ts";
import { mapOwnersOf, mapRepositoriesOf } from "./ledger.ts";
import { type Git, gitOf, readTargetHistory } from "./target-history.ts";
import { readProcedure, type TypedProcedure } from "./typed-procedure.ts";

/** The logger of the closes. A record goes to the SDK of the program, with the trace of its span. */
const log = diagnostics("@canon/gates");

/** The longest time of the reads of one call, in milliseconds. */
const READ_MS = 10 * 60_000;

/** The effects of a read of GitHub. */
const NETWORK = { reads: ["filesystem", "network"], writes: [] };

const whole = z.number().int().nonnegative();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const texts = z.array(z.string()).readonly();
const shareSchema = z.object({ days: z.number(), share: z.number(), low: z.number(), high: z.number() });
const limitsSchema = z.object({ wave: whole, most: whole, days: z.number(), floor: z.number(), poor: z.object({ share: z.number(), wrong: z.number() }).optional() });
const planSchema = z.object({ limits: limitsSchema, closes: whole, needed: whole, decides: z.boolean(), power: z.number(), wrong: z.number() });
const classesSchema = z.object({ owner: whole, person: whole, bot: whole, agent: whole });
const rowSchema = z.object({ repository: z.string(), claimable: whole, sampled: whole, skipped: whole.optional(), closed: classesSchema, other: z.object({ noPull: whole, unknown: whole }), source: z.string() });
const sampleSchema = z.object({ frame: z.string(), framed: whole, labels: texts, day, days: z.number(), seed: z.string(), each: whole, read: day, rows: z.array(rowSchema).readonly() });
const samplePlanSchema = z.object({ frame: z.string(), labels: texts, day, days: z.number().positive(), seed: z.string().min(1), repositories: whole, each: whole });

/** The input of the sample. The default plan is `CLOSE_SAMPLE_PLAN`. */
export interface SampleInput {
  readonly plan?: CloseSamplePlan | undefined;
  /** The UTC date of the read. */
  readonly read: string;
}

/** The input of the rate. */
export interface RateInput {
  readonly root: string;
  /** The reference of git whose history the call reads. */
  readonly ref: string;
  readonly days: number;
  /** The time of the measure, in milliseconds since 1970. */
  readonly now: number;
}

/** The measured rate of closes of canon, and what it tells about the limits of today. */
export interface RateOutput {
  readonly targets: number;
  readonly closed: number;
  /** The count of the targets with a merged pull request, by the class of the merger. With no read of GitHub, there is no count. */
  readonly classes?: Readonly<Record<CloseClass, number>> | undefined;
  readonly window?: CloseShare | undefined;
  readonly latest: CloseShare;
  /** The plan of a trial at the share of the window. */
  readonly plan?: TrialPlan | undefined;
  readonly now: TrialLimits;
  readonly read: "agree" | "disagree" | "no read";
}

/** The procedures of the closes. */
export interface CloseProcedures {
  /** This procedure reads the closes of public repositories by the plan of a sample. */
  readonly sample: TypedProcedure<SampleInput, { readonly sample: CloseSample; readonly problems: readonly string[] }>;
  /** This procedure measures the closes of the targets of canon and compares them with the limits of today. */
  readonly rate: TypedProcedure<RateInput, RateOutput>;
}

/**
 * This function makes the procedures of the closes over a client of GitHub. With no client, the sample is not possible,
 * and the rate counts each target that left the list as closed. The function `git` gives git in a repository.
 */
export function closeProcedures(client: Pick<RestClient, "request"> | undefined, git: (root: string) => Git = gitOf): CloseProcedures {
  return {
    sample: readProcedure(
      "closes",
      "sample",
      "Reads how many claimable issues of public repositories close in the days after one day.",
      z.object({ plan: samplePlanSchema.optional(), read: day }),
      z.object({ sample: sampleSchema, problems: texts }),
      async ({ plan = CLOSE_SAMPLE_PLAN, read }) => {
        if (client === undefined) throw new Error("The sample reads the issues of GitHub. Set GITHUB_TOKEN.");
        const onRow = ({ repository, claimable, sampled }: { readonly repository: string; readonly claimable: number; readonly sampled: number }): void => log.info("the closes of a repository", { repository, claimable, sampled });
        const sample = await readCloseSample(client, plan, { signal: AbortSignal.timeout(READ_MS), read, onRow });
        const problems = closeSampleProblems(sample);
        for (const problem of problems) log.error("the sample gives no limits", new Error(problem), { day: plan.day });
        return { sample, problems };
      },
      NETWORK,
    ),
    rate: readProcedure(
      "closes",
      "rate",
      "Measures the share of the claimable targets of canon that close, and compares it with the limits of a trial.",
      z.object({ root: z.string(), ref: z.string().min(1), days: z.number().positive(), now: z.number() }),
      z.object({
        targets: whole,
        closed: whole,
        classes: classesSchema.extend({ unknown: whole }).optional(),
        window: shareSchema.optional(),
        latest: shareSchema,
        plan: planSchema.optional(),
        now: limitsSchema,
        read: z.enum(["agree", "disagree", "no read"]),
      }),
      async ({ root, ref, days, now }) => {
        const spans = targetSpansOf(await readTargetHistory(git(root), ref));
        const signal = AbortSignal.timeout(READ_MS);
        const closes =
          client === undefined
            ? undefined
            : await readTargetCloses(
                spans,
                { search: githubPullSearch(client, signal, mapOwnersOf(mapRepositoriesOf(readOntology(root, { derivedTargets: false })))), mergers: (all) => withMergers(client, signal, all, "no merger") },
                now,
              );
        const rate = closeRateOf(spans, { now, days, ...(closes === undefined ? {} : { isClose: (target: string) => closes.closed.has(target) }) });
        if (rate === undefined) throw new Error("The history has no claimable target.");
        const read = limitsRead(trialLimits(), rate.window);
        log.info("the measured rate of closes", { targets: rate.targets, closed: rate.closed, read });
        if (read === "disagree") log.error("the limits of a trial do not agree with the share", new Error("The limits of a trial do not agree with the measured share."), { share: rate.window?.share ?? 0 });
        return { targets: rate.targets, closed: rate.closed, classes: closes?.classes, window: rate.window, latest: rate.latest, plan: rate.window === undefined ? undefined : trialPlanOf(rate.window), now: trialLimits(), read };
      },
      NETWORK,
    ),
  };
}
