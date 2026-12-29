// The size of the site against the limit of its store (roadmap C115). The build of each rung gives the size of the site.
// The law of these sizes predicts the site at a multiple of the targets of today, so the gate fails before the limit comes.
import { err, flatMapResult, ok, type Result } from "@mark1russell7/optional";
import { costAt, costLaw, type CostLaw, type CostRange, costText, type Verdict, verdictOf } from "./rung-laws.ts";
import { STANDARD_RUNNER } from "./rung-limits.ts";
import { type RungLine, targetsOfRung } from "./rungs.ts";

/** The factor of the gate: the site has room for ten times the targets of today. */
export const SITE_FACTOR = 10;

/** The most difference between a size that a run measures and the size of the file `site-size.json`, as a part of the size. */
export const SITE_DRIFT = 0.1;

/** The file of the runs in the build of the site. */
export const RUNS_FILE = "runs.json";

/** The size of the site at one count of targets. */
export interface SiteSize {
  readonly targets: number;
  readonly bytes: number;
}

/** The sizes of the site at some rungs: the file `data/site-size.json`. The gate of each request reads it. */
export interface SiteSizes {
  /** The commit of the build of each size. */
  readonly commit: string;
  /** The size of the runs of the pull requests on the site. It changes with the day and not with the targets, so `sizes` do not have it. */
  readonly runsBytes: number;
  readonly sizes: readonly SiteSize[];
}

/** A size with the two ends of its interval. */
export type SiteRange = Required<CostRange>;

/** The predicted size of the site against the limit of its store. */
export interface SiteRead {
  readonly targets: number;
  /** The size with its interval. The error of the law at an unseen rung gives the two ends. */
  readonly size: SiteRange;
  readonly limit: number;
  readonly verdict: Verdict;
  /** The largest count of targets at which the upper end is within the limit. */
  readonly most: number;
}

/** This function gives the part of the site that a file is of, from its path in the build. */
function partOf(path: string): string {
  const [first = "", second = "", third] = path.replaceAll("\\", "/").split("/");
  if (first === "data" && second === "targets") return third?.endsWith(".json") === false ? `target index ${third}` : "target index";
  if (first === "data" && third !== undefined) return second;
  // One script has the points of the scene, and the others have only code. So each script is a part of its own.
  if (path.endsWith(".js")) return `script ${second.replace(/-[\w-]{8}\.js$/, "")}`;
  return path.endsWith(".svg") ? "stills" : "other";
}

/**
 * This function gives the size of the largest file of each part of the site as facts of a line. One largest file for the
 * full site changes its part between two rungs, and that bend looks like growth. The file of the runs has no fact here,
 * because it changes with the day and not with the targets.
 */
export function largestByPart(files: readonly { readonly path: string; readonly bytes: number }[]): Readonly<Record<string, number>> {
  const facts: Record<string, number> = {};
  for (const { path, bytes } of files) {
    if (path === RUNS_FILE) continue;
    const name = `${partOf(path)} largestBytes`;
    facts[name] = Math.max(facts[name] ?? 0, bytes);
  }
  return facts;
}

/** The largest count of targets that the search of `most` tries. */
const MOST_TARGETS = 1e9;

/** This function adds the file of the runs to each size, because the store holds that file too. */
export function withRuns(sizes: readonly SiteSize[], runsBytes: number): readonly SiteSize[] {
  return sizes.map(({ targets, bytes }) => ({ targets, bytes: bytes + runsBytes }));
}

/**
 * This function gives the size of the site at each rung of some lines, in the order of the targets. A build with no token of
 * GitHub has an empty file of the runs, and a build of CI has a full one. So these sizes do not have that file.
 */
export function siteSizesOf(lines: readonly RungLine[]): readonly SiteSize[] {
  return lines
    .flatMap((line): readonly SiteSize[] => {
      const bytes = line.step === "payload" ? line.facts?.["distBytes"] : undefined;
      return bytes === undefined ? [] : [{ targets: targetsOfRung(lines, line.rung), bytes: bytes - (line.facts?.["runsBytes"] ?? 0) }];
    })
    .sort((a, b) => a.targets - b.targets);
}

/**
 * This function gives the size of a law with its interval. A size has no rounds, so its law has no interval of its own. The
 * error of the law widens each size, also between the rungs.
 */
function sizeAt(law: CostLaw, targets: number): SiteRange {
  const value = costAt(law, targets)?.value ?? Number.NaN;
  return { value, low: value * Math.max(0, 1 - law.heldOut), high: value * (1 + law.heldOut) };
}

/** This function predicts the size of the site at a count of targets. The result is an error when the sizes give no law. */
export function siteRead(sizes: readonly SiteSize[], targets: number, limit: number = STANDARD_RUNNER.siteBytes): Result<SiteRead, string> {
  const points = sizes.map(({ targets: count, bytes }) => ({ targets: count, value: bytes }));
  return flatMapResult(costLaw({ id: "site", unit: "bytes", points, faults: [] }), (law): Result<SiteRead, string> => {
    if (!Number.isFinite(law.heldOut)) return err("the law has no known error");
    const fits = (count: number): boolean => sizeAt(law, count).high <= limit;
    let most = 0;
    // The size grows with the targets, so each step halves the search
    for (let step = 2 ** Math.floor(Math.log2(MOST_TARGETS)); step >= 1; step /= 2) if (fits(most + step)) most += step;
    const size = sizeAt(law, targets);
    return ok({ targets, size, limit, verdict: verdictOf(size, limit), most });
  });
}

/**
 * This function gives the problems of the gate. Only a size whose upper end is within the limit passes. Thus the gate also
 * fails when the interval holds the limit, and when the sizes give no law.
 */
export function siteProblems(read: Result<SiteRead, string>): readonly string[] {
  if (read.tag === "err") return [`The size of the site has no law: ${read.error}.`];
  const { targets, size, limit, verdict } = read.value;
  if (verdict === "within") return [];
  return [`The site needs up to ${costText("bytes", size.high)} at ${targets.toLocaleString("en-US")} targets, and its store holds ${costText("bytes", limit)}. docs/STORAGE.md has the next store.`];
}

/**
 * This function compares the sizes of a run with the sizes of the file. The gate of each request reads the file, so an old
 * file gives a wrong prediction. A size that the law of the file does not give within `SITE_DRIFT` is a problem.
 */
export function siteDrift(file: readonly SiteSize[], run: readonly SiteSize[]): readonly string[] {
  const law = costLaw({ id: "site", unit: "bytes", points: file.map(({ targets, bytes }) => ({ targets, value: bytes })), faults: [] });
  if (law.tag === "err") return [`The file of the sizes has no law: ${law.error}.`];
  return run.flatMap(({ targets, bytes }) => {
    const expected = costAt(law.value, targets)?.value ?? Number.NaN;
    if (Math.abs(bytes / expected - 1) <= SITE_DRIFT) return [];
    return [`The site has ${costText("bytes", bytes)} at ${targets.toLocaleString("en-US")} targets, and the file of the sizes gives ${costText("bytes", expected)}. Write data/site-size.json again.`];
  });
}

/** This function gives the text of the prediction for the summary of a run. */
export function siteText({ targets, size, limit, verdict, most }: SiteRead): string {
  const text = (value: number): string => costText("bytes", value);
  return [
    `At ${targets.toLocaleString("en-US")} targets, ${String(SITE_FACTOR)} times the targets of today, the site has ${text(size.value)} (${text(size.low)} to ${text(size.high)}).`,
    `Its store holds ${text(limit)}, so the answer is: ${verdict}.`,
    `The store holds the site up to approximately ${most.toLocaleString("en-US")} targets.`,
  ].join("\n");
}
