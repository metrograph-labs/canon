// The review of a target kind (roadmaps C98 and C99): an agent opens a seeded sample of the targets of a kind and tells
// if each one is right, new and possible in one session. The plan with its sample, its limits and its prediction is a
// file from before the first judgment. The verdict is a function of the judgments, so nobody writes it by hand.
import { plackettLuceOrder, seedOf } from "@mark1russell7/rigor-generators";
import { wilson } from "@mark1russell7/rigor-statistics";
import { z } from "zod";

/** The verdict of a review. `keep`: the kind is good as it is. `change`: the sample does not decide. `drop`: most of the targets are not good. */
export type ReviewVerdict = "keep" | "change" | "drop";

const texts = z.array(z.string().min(1)).readonly();
const whole = z.number().int().nonnegative();

/** The schema of the judgment of one target. */
const judgment = z.strictObject({
  /** The key of the row that gives the target. */
  key: z.string().min(1),
  /** The target tells the truth about the code or the range. */
  right: z.boolean(),
  /** No record, no source and no other target with an earlier key has the work already. */
  new: z.boolean(),
  /** A person or an agent can do the work in one session. */
  possible: z.boolean(),
  /** The class of the fault. Each target that is not good has one, and a good target has none. */
  fault: z.string().min(1).optional(),
  /** The facts of the judgment, which another person can read again. */
  evidence: z.string().min(1),
});

/** The schema of the file of a review. */
const reviewFile = z.strictObject({
  kind: z.string().min(1),
  round: z.number().int().positive(),
  /** The date of the plan, in UTC. */
  planned: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),
  /** The fact set and the hash of its rows at the time of the draw. */
  set: z.strictObject({ id: z.string().min(1), sha256: z.string().regex(/^[0-9a-f]{64}$/u) }),
  seed: z.string().min(1),
  /** The count of targets of the sample, or of each group when `grouped` is `true`. */
  size: z.number().int().positive(),
  /** The draw takes `size` keys from each group. The group of a key is the key with no last part. */
  grouped: z.boolean(),
  /** The lowest share of good targets of a kind that stays as it is. */
  floor: z.number().gt(0).lt(1),
  /** The prediction from before the first judgment. The count of good targets is in the range from `least` to `most`. */
  prediction: z.strictObject({ least: whole, most: whole, verdict: z.enum(["keep", "change", "drop"]), fault: z.string().min(1), against: z.string().min(1) }),
  /** The keys that the draw reads. */
  population: texts,
  sample: texts,
  judgments: z.array(judgment).readonly(),
});

/** The judgment of one target of a sample. */
export type Judgment = z.infer<typeof judgment>;

/** The file of a review: the plan, and the judgments after the work. */
export type KindReview = z.infer<typeof reviewFile>;

/** The result of a review. */
export interface ReviewScore {
  /** The count of the targets that are right, new and possible. */
  readonly good: number;
  readonly judged: number;
  /** The Wilson interval of the share of good targets, at 95%. */
  readonly low: number;
  readonly high: number;
  /** The count of the targets with each class of fault, the largest first. */
  readonly faults: readonly { readonly fault: string; readonly count: number }[];
  readonly verdict: ReviewVerdict;
  /** This field is `true` when the count of good targets and the verdict are as the plan predicts. */
  readonly predicted: boolean;
}

/** This function gives the group of a key: the key with no last part. */
export function groupOf(key: string): string {
  const end = key.lastIndexOf(".");
  return end < 0 ? key : key.slice(0, end);
}

/**
 * This function draws the sample of a review, without replacement. The seed and the keys give the draw, and the order
 * of the keys does not change it. With `grouped`, it takes `size` keys of each group.
 */
export function drawSample({ population, seed, size, grouped }: Pick<KindReview, "population" | "seed" | "size" | "grouped">): readonly string[] {
  const order = plackettLuceOrder(seedOf(seed), [...new Set(population)], () => 0, (key) => key);
  if (!grouped) return order.slice(0, size);
  const groups = new Map<string, string[]>();
  for (const key of order) groups.set(groupOf(key), [...(groups.get(groupOf(key)) ?? []), key]);
  return [...groups.keys()].sort().flatMap((group) => (groups.get(group) ?? []).slice(0, size));
}

/** This function tells if a target is good: right, new and possible. */
function isGood(judged: Judgment): boolean {
  return judged.right && judged.new && judged.possible;
}

/**
 * This function gives the verdict of a review from its judgments.
 *
 * - `keep`: the low end of the Wilson interval of the share of good targets is at the floor or above it.
 * - `drop`: the high end of the interval is below the floor.
 * - `change`: the interval has the floor in it.
 */
export function scoreOf(review: Pick<KindReview, "judgments" | "floor" | "prediction">): ReviewScore {
  const good = review.judgments.filter(isGood).length;
  const judged = review.judgments.length;
  const { low, high } = wilson(good, judged);
  const counts = new Map<string, number>();
  for (const { fault } of review.judgments) if (fault !== undefined) counts.set(fault, (counts.get(fault) ?? 0) + 1);
  const verdict = low >= review.floor ? "keep" : high < review.floor ? "drop" : "change";
  return {
    good,
    judged,
    low,
    high,
    faults: [...counts].map(([fault, count]) => ({ fault, count })).sort((a, b) => b.count - a.count || (a.fault < b.fault ? -1 : 1)),
    verdict,
    predicted: good >= review.prediction.least && good <= review.prediction.most && verdict === review.prediction.verdict,
  };
}

/** This function reads the text of the file of a review. A text of another form throws, and the error names the field. */
export function readReview(text: string): KindReview {
  return reviewFile.parse(JSON.parse(text));
}

/**
 * This function gives a problem when the population of a review is not the keys of its fact set. A set with another hash
 * is a later set, so it tells nothing about the review.
 */
export function populationProblems(review: Pick<KindReview, "set" | "population">, set: { readonly id: string; readonly sha256: string; readonly keys: readonly string[] }): readonly string[] {
  if (review.set.id !== set.id || review.set.sha256 !== set.sha256) return [];
  return [...review.population].sort().join("\n") === [...set.keys].sort().join("\n") ? [] : [`The population is not the keys of ${set.id} with the hash ${set.sha256}.`];
}

/**
 * This function gives the problems of a review. The sample is the draw of the seed. The judgments are none, or one for
 * each key of the sample in its order. A target has a class of fault only when it is not good.
 */
export function reviewProblems(review: KindReview): readonly string[] {
  const problems: string[] = [];
  if (drawSample(review).join("\n") !== review.sample.join("\n")) problems.push("The sample is not the draw of the seed over the population.");
  if (review.judgments.length > 0 && review.judgments.map(({ key }) => key).join("\n") !== review.sample.join("\n")) problems.push("The judgments are not one for each target of the sample, in its order.");
  for (const judged of review.judgments) {
    if (isGood(judged) && judged.fault !== undefined) problems.push(`The good target ${judged.key} has a class of fault.`);
    if (!isGood(judged) && judged.fault === undefined) problems.push(`The target ${judged.key} is not good, and it has no class of fault.`);
  }
  return problems;
}

/** This function writes a share as a percentage with no decimals. */
function percent(share: number): string {
  return `${String(Math.round(share * 100))}%`;
}

/** This function writes `yes` or `no`. */
function yesNo(value: boolean): string {
  return value ? "yes" : "no";
}

/** This function gives the result of a review as Markdown: the table of the judgments and the line of the verdict. */
export function reviewTable(review: KindReview): string {
  const score = scoreOf(review);
  const faults = score.faults.map(({ fault, count }) => `\`${fault}\` ${String(count)}`).join(", ");
  return [
    "| Target | Right | New | One session | Class of the fault |",
    "| --- | --- | --- | --- | --- |",
    ...review.judgments.map((judged) => `| \`${judged.key}\` | ${yesNo(judged.right)} | ${yesNo(judged.new)} | ${yesNo(judged.possible)} | ${judged.fault === undefined ? "none" : `\`${judged.fault}\``} |`),
    "",
    `**Verdict of round ${String(review.round)}: ${score.verdict}.** ${String(score.good)} of ${String(score.judged)} targets are good. The interval is ${percent(score.low)} to ${percent(score.high)}, and the floor is ${percent(review.floor)}. Faults: ${faults === "" ? "none" : faults}.`,
  ].join("\n");
}
