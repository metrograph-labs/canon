// The record of the measured share of closes (roadmap C116): how many claimable issues of public repositories close in the
// days after one day. The limits of a trial come from this share. The program `packages/gates/src/close-sample-main.ts`
// writes the record.
import { wilson } from "@mark1russell7/rigor-statistics";
import type { MergerClass } from "./merger.ts";
import { mergeCloses } from "./merger.ts";

/** A share of closed targets with its 95% interval. */
export interface CloseShare {
  /** The days in which a target can close. */
  readonly days: number;
  readonly share: number;
  readonly low: number;
  readonly high: number;
}

/** The counts of one repository of the sample. A row has no name of a person, only the class of the account that merged. */
export interface CloseSampleRow {
  /** The repository, as owner/name. */
  readonly repository: string;
  /** The count of the claimable issues on the day of the sample. */
  readonly claimable: number;
  /** The count of these issues that the seed drew. */
  readonly sampled: number;
  /**
   * The issues of the search with too many events for the read. Their state on the day is not known, so the seed cannot
   * draw them. With no value, the read did not count them.
   */
  readonly skipped?: number | undefined;
  /** The drawn issues that a merged pull request closed in the days of the sample, by the class of the merger. */
  readonly closed: Readonly<Record<MergerClass, number>>;
  /** The drawn issues that closed with no merged pull request, or with a merger that is not known. They do not count as closed. */
  readonly other: { readonly noPull: number; readonly unknown: number };
  /** The page of GitHub that shows the issues of the row. */
  readonly source: string;
}

/** The sample of the claimable issues of public repositories, with its plan. */
export interface CloseSample {
  /** The search of GitHub that gave the repositories to draw from. */
  readonly frame: string;
  /** The count of the repositories of the frame at the read. */
  readonly framed: number;
  /** An issue is claimable with one of these labels and with no assignee. */
  readonly labels: readonly string[];
  /** The UTC date of the count. */
  readonly day: string;
  /** The days after the count in which an issue can close. */
  readonly days: number;
  /** This text seeds the draw of the repositories and of the issues. */
  readonly seed: string;
  /** The most drawn issues of one repository. */
  readonly each: number;
  /** The UTC date of the read. */
  readonly read: string;
  readonly rows: readonly CloseSampleRow[];
}

/** The fewest issues and the fewest repositories with an issue that make a sample. */
export const SAMPLE_LEAST = { targets: 200, repositories: 20 } as const;

/** This function gives the count of the drawn issues of a row that count as closed. */
export function closesOfRow({ closed }: Pick<CloseSampleRow, "closed">): number {
  const classes: readonly MergerClass[] = ["owner", "person", "bot", "agent"];
  return classes.reduce((sum, merger) => sum + (mergeCloses(merger) ? closed[merger] : 0), 0);
}

/** This function gives the count of the drawn issues of all rows. */
function sampledOf(rows: readonly CloseSampleRow[]): number {
  return rows.reduce((sum, row) => sum + row.sampled, 0);
}

/** This function gives the problems of a sample. A sample with a problem gives no limits. */
export function closeSampleProblems({ rows, day, days, read, each }: CloseSample): readonly string[] {
  const problems: string[] = [];
  const targets = sampledOf(rows);
  const repositories = rows.filter((row) => row.sampled > 0).length;
  if (targets < SAMPLE_LEAST.targets) problems.push(`The sample has ${String(targets)} issues, fewer than ${String(SAMPLE_LEAST.targets)}.`);
  if (repositories < SAMPLE_LEAST.repositories) problems.push(`The sample has issues of ${String(repositories)} repositories, fewer than ${String(SAMPLE_LEAST.repositories)}.`);
  if (new Set(rows.map((row) => row.repository.toLowerCase())).size !== rows.length) problems.push("A repository has two rows.");
  if (!(Date.parse(read) >= Date.parse(day) + days * 86_400_000)) problems.push(`The read of ${read} is before the end of the ${String(days)} days.`);
  for (const { repository, claimable, sampled, skipped, closed, other } of rows) {
    const counts = [claimable, sampled, skipped ?? 0, ...Object.values(closed), ...Object.values(other)];
    const ends = [...Object.values(closed), ...Object.values(other)].reduce((sum, count) => sum + count, 0);
    if (!counts.every((count) => Number.isSafeInteger(count) && count >= 0) || sampled !== Math.min(claimable, each) || ends > sampled) problems.push(`The counts of ${repository} do not agree.`);
  }
  return problems;
}

/**
 * This function gives the share of the drawn issues that a person closed, with its Wilson interval. The interval treats
 * each issue as independent. The issues of one repository are not, so the true interval is wider. A sample with a problem
 * throws an error.
 */
export function shareOfSample(sample: CloseSample): CloseShare {
  const [problem] = closeSampleProblems(sample);
  if (problem !== undefined) throw new Error(`The sample of the closes of ${sample.day} is not valid. ${problem}`);
  const targets = sampledOf(sample.rows);
  let closed = 0;
  for (const row of sample.rows) closed += closesOfRow(row);
  const { low, high } = wilson(closed, targets);
  return { days: sample.days, share: closed / targets, low, high };
}
