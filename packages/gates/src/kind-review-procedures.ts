// The procedures of the review of a target kind. A program with an OpenTelemetry SDK gets a span and a point of the
// duration for each call, a log record for its result, and an error record for each problem of a review.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { diagnostics } from "@mark1russell7/otel-ts/log";
import { kindTargetsOf, readFactRows, readOntology } from "@mark1russell7/canon-ontology";
import { z } from "zod";
import { checkRange } from "./range-checks.ts";
import { drawSample, readReview, reviewProblems, reviewTable, scoreOf } from "./kind-review.ts";
import { readProcedure, type TypedProcedure } from "./typed-procedure.ts";

/** The logger of the reviews. A record goes to the SDK of the program, with the trace of its span. */
const log = diagnostics("@canon/gates");

const names = z.array(z.string()).readonly();

/** The most failures of one dry run that get a log record. */
const SHOWN_FAILURES = 5;

/** The input of the draw. */
export interface DrawInput {
  readonly root: string;
  /** The id of the fact set that the kind reads. */
  readonly set: string;
  readonly seed: string;
  readonly size: number;
  readonly grouped: boolean;
}

/** The draw of a review: the fields of its file that come from the fact set. */
export interface DrawOutput {
  readonly set: { readonly id: string; readonly sha256: string };
  readonly population: readonly string[];
  readonly sample: readonly string[];
}

/** The input of the dry run of a kind. */
export interface DryRunInput {
  readonly root: string;
  /** The id of the target kind. */
  readonly kind: string;
  readonly seed: string;
  /** The count of examples. */
  readonly size: number;
}

/** A target that the dry run shows. */
export interface DryRunExample {
  readonly id: string;
  readonly title: string;
  /** The words that tell when the target is closed. */
  readonly acceptance: string;
}

/** The result of the dry run: the count of all targets of the kind, and examples in the order of the draw. */
export interface DryRunOutput {
  readonly kind: string;
  readonly targets: number;
  /** The count of the records at which the program of the kind fails. Such a record has no target. */
  readonly failed: number;
  readonly examples: readonly DryRunExample[];
}

/** The result of the read of a review: the verdict, the table and the problems. A review with no judgment has no verdict. */
export interface VerdictOutput {
  readonly kind: string;
  readonly round: number;
  readonly verdict: "keep" | "change" | "drop" | "planned";
  readonly good: number;
  readonly judged: number;
  readonly predicted: boolean;
  readonly table: string;
  readonly problems: readonly string[];
}

/** The result of the program of a range. */
export interface RangeOutput {
  readonly holds: boolean;
  /** The first value with no witness, when `holds` is `false`. */
  readonly failsAt?: number | undefined;
  readonly settled: number;
  readonly certificateBytes: number;
  readonly detail: Readonly<Record<string, number>>;
}

/** The procedures of the review of a target kind. */
export interface KindReviewProcedures {
  /** This procedure draws the sample of a review from the rows of a fact set. */
  readonly draw: TypedProcedure<DrawInput, DrawOutput>;
  /** This procedure counts the targets that a kind gives on the records of a folder, and shows a seeded draw of them. */
  readonly dryRun: TypedProcedure<DryRunInput, DryRunOutput>;
  /** This procedure gives the verdict of the file of a review. */
  readonly verdict: TypedProcedure<{ readonly file: string }, VerdictOutput>;
  /** This procedure settles the range of a row of the fact set `computation-ranges` with the program of its statement. */
  readonly range: TypedProcedure<{ readonly key: string }, RangeOutput>;
}

/** The procedures of the review of a target kind. */
export const kindReviewProcedures: KindReviewProcedures = {
  draw: readProcedure(
    "kindReviews",
    "draw",
    "Draws the sample of a review from the rows of a fact set. The seed and the rows give the draw.",
    z.object({ root: z.string(), set: z.string().min(1), seed: z.string().min(1), size: z.number().int().positive(), grouped: z.boolean() }),
    z.object({ set: z.object({ id: z.string(), sha256: z.string() }), population: names, sample: names }),
    ({ root, set, seed, size, grouped }) => {
      const record = readOntology(root, { derivedTargets: false }).records.find(({ record: one }) => one.id === set)?.record;
      if (record === undefined) throw new Error(`The ontology has no record ${set}.`);
      const rows = readFactRows(record);
      if (typeof rows === "string") throw new Error(rows);
      const population = rows.map((row) => row.key);
      const sample = drawSample({ population, seed, size, grouped });
      log.info("the draw of a review", { set, seed, rows: population.length, drawn: sample.length });
      return Promise.resolve({ set: { id: set, sha256: String(record.attrs["sha256"]) }, population, sample });
    },
  ),
  dryRun: readProcedure(
    "kindReviews",
    "dryRun",
    "Counts the targets of a kind on the records of a folder, and shows examples. The seed and the targets give the examples. A record where the program fails has no target, and its count is `failed`.",
    z.object({ root: z.string(), kind: z.string().min(1), seed: z.string().min(1), size: z.number().int().positive() }),
    z.object({ kind: z.string(), targets: z.number(), failed: z.number(), examples: z.array(z.object({ id: z.string(), title: z.string(), acceptance: z.string() })).readonly() }),
    ({ root, kind, seed, size }) => {
      const ontology = readOntology(root, { derivedTargets: false });
      const record = ontology.records.find(({ record: one }) => one.id === kind && one.kind === "target-kind")?.record;
      if (record === undefined) throw new Error(`The ontology has no target kind ${kind}.`);
      const { targets, failures } = kindTargetsOf(ontology, { kinds: [record], ignoreTrials: true });
      const whole = failures.find((failure) => failure.subject === undefined);
      if (whole !== undefined) throw new Error(`The program of ${kind} fails: ${whole.reason}`);
      for (const failure of failures.slice(0, SHOWN_FAILURES)) log.error("the program of a kind fails at a record", new Error(failure.reason), { kind, record: failure.subject ?? "" });
      const byId = new Map(targets.map((target) => [target.id, target]));
      const examples = drawSample({ population: [...byId.keys()], seed, size, grouped: false }).flatMap((id) => {
        const attrs = byId.get(id)?.attrs;
        return attrs === undefined ? [] : [{ id, title: attrs.title, acceptance: attrs.acceptance.text }];
      });
      log.info("the dry run of a kind", { kind, targets: targets.length, failed: failures.length, shown: examples.length });
      return Promise.resolve({ kind, targets: targets.length, failed: failures.length, examples });
    },
  ),
  verdict: readProcedure(
    "kindReviews",
    "verdict",
    "Gives the verdict of the file of a review from its judgments, and the problems of the file.",
    z.object({ file: z.string().min(1) }),
    z.object({ kind: z.string(), round: z.number(), verdict: z.enum(["keep", "change", "drop", "planned"]), good: z.number(), judged: z.number(), predicted: z.boolean(), table: z.string(), problems: names }),
    ({ file }) => {
      const review = readReview(readFileSync(file, "utf8"));
      const problems = reviewProblems(review);
      for (const problem of problems) log.error("the review has a problem", new Error(problem), { kind: review.kind, round: review.round });
      const { kind, round } = review;
      if (review.judgments.length === 0) return Promise.resolve({ kind, round, verdict: "planned" as const, good: 0, judged: 0, predicted: false, table: "", problems });
      const { verdict, good, judged, predicted } = scoreOf(review);
      log.info("the verdict of a review", { kind, round, verdict, good, judged });
      return Promise.resolve({ kind, round, verdict, good, judged, predicted, table: reviewTable(review), problems });
    },
  ),
  range: readProcedure(
    "kindReviews",
    "range",
    "Settles the range of a row of the fact set computation-ranges, and gives the size of a certificate.",
    z.object({ key: z.string().min(1) }),
    z.object({ holds: z.boolean(), failsAt: z.number().optional(), settled: z.number(), certificateBytes: z.number(), detail: z.record(z.string(), z.number()) }),
    ({ key }) => {
      const check = checkRange(key);
      log.info("the check of a range", { key, holds: check.holds, settled: check.settled });
      return Promise.resolve(check);
    },
  ),
};

/** The folder of the files of the reviews, from the root of the repository. */
export const REVIEW_FOLDER: string = join("packages", "gates", "data", "kind-reviews");
