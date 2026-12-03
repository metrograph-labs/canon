/**
 * The pure parts of the view of the contribution runs (roadmap C19). The build reads the runs from GitHub and writes
 * them to `runs.json`, in the form `RunsRead` of `@canon/gates`. This module reads that file and filters the runs. It
 * gives the rows of the list, the dots of the chart and the bars of each waterfall. The effects are in `runs-view.ts`.
 */
import { arrayOf, booleanOf, numberOf, readText, textOf } from "@mark1russell7/optional/read";
import { median } from "@mark1russell7/rigor-statistics";
import { agoOf, durationOf } from "@mark1russell7/text/english";

export { RUNS_FILE } from "./runs-file.ts";

/** The number of runs that the list shows before the button "Show more runs". */
export const RUNS_SHOWN = 20;

/** The result of a run: its pull request merged, closed with no merge, or is open. */
export type RunResult = "merged" | "closed" | "open";

/** The status of a span: `ok`, `error`, or `unset` for a span that did not end. */
export type SpanStatus = "ok" | "error" | "unset";

/** One span of a run, as the page shows it. Each time is in milliseconds since 1970. */
export interface PageSpan {
  readonly kind: string;
  readonly name: string;
  readonly start: number;
  readonly end?: number | undefined;
  readonly status: SpanStatus;
  readonly url?: string | undefined;
  readonly conclusion?: string | undefined;
}

/** One run, as the page shows it. The first span is the span of the whole run. */
export interface PageRun {
  readonly traceId: string;
  readonly number: number;
  readonly title: string;
  readonly url: string;
  readonly author: string;
  readonly bot: boolean;
  readonly targets: readonly string[];
  readonly roadmap: readonly string[];
  readonly result: RunResult;
  readonly start: number;
  readonly end?: number | undefined;
  readonly checksComplete: boolean;
  readonly spans: readonly PageSpan[];
}

/** The runs of one build, as the page shows them. */
export interface PageRuns {
  readonly readAt: number | undefined;
  readonly runs: readonly PageRun[];
  readonly complete: boolean;
  readonly note: string | undefined;
}

const RESULTS: readonly RunResult[] = ["merged", "closed", "open"];
const STATUSES: readonly SpanStatus[] = ["ok", "error", "unset"];

function oneOf<T extends string>(values: readonly T[], value: unknown): T | undefined {
  return values.find((item) => item === value);
}

function spanOf(value: unknown): PageSpan | undefined {
  const kind = textOf(value, "kind");
  const name = textOf(value, "name");
  const start = numberOf(value, "start");
  const status = oneOf(STATUSES, textOf(value, "status"));
  if (kind === undefined || name === undefined || start === undefined || status === undefined) return undefined;
  return { kind, name, start, end: numberOf(value, "end"), status, url: textOf(value, "url"), conclusion: textOf(value, "conclusion") };
}

function runOf(value: unknown): PageRun | undefined {
  const number = numberOf(value, "number");
  const title = textOf(value, "title");
  const url = textOf(value, "url");
  const result = oneOf(RESULTS, textOf(value, "result"));
  const start = numberOf(value, "start");
  const spans = arrayOf(value, "spans", spanOf);
  if (number === undefined || title === undefined || url === undefined || result === undefined || start === undefined || spans === undefined || spans.length === 0) return undefined;
  return {
    traceId: textOf(value, "traceId") ?? "",
    number,
    title,
    url,
    author: textOf(value, "author") ?? "",
    bot: booleanOf(value, "bot") ?? false,
    targets: arrayOf(value, "targets", readText) ?? [],
    roadmap: arrayOf(value, "roadmap", readText) ?? [],
    result,
    start,
    end: numberOf(value, "end"),
    checksComplete: booleanOf(value, "checksComplete") ?? false,
    spans,
  };
}

/**
 * This function reads the file of the runs. It keeps each run that has the fields of the page, and drops the other runs.
 * A body that is not an object gives no runs and a note.
 */
export function pageRunsOf(body: unknown): PageRuns {
  const runs = arrayOf(body, "runs", runOf);
  if (runs === undefined) return { readAt: undefined, runs: [], complete: false, note: "The file of the runs has no list of runs." };
  return { readAt: numberOf(body, "readAt"), runs, complete: booleanOf(body, "complete") ?? false, note: textOf(body, "note") };
}

/** The ids that a run names: all runs, the runs that name a target, or the runs that name a roadmap item. */
export type RunIds = "all" | "targets" | "roadmap";

/** The filter of the list of runs. */
export interface RunFilter {
  readonly ids: RunIds;
  readonly result: RunResult | "all";
  /** Each word must be in the number, the title, the author or an id of the run. Case does not matter. */
  readonly words: string;
}

/** The filter of a page with no choice yet: all runs. */
export const ALL_RUNS: RunFilter = { ids: "all", result: "all", words: "" };

/** This function gives the runs that agree with the filter, in their order. */
export function filterRuns(runs: readonly PageRun[], filter: RunFilter): PageRun[] {
  const words = filter.words.toLowerCase().split(/\s+/).filter((word) => word !== "");
  return runs.filter((run) => {
    if (filter.ids === "targets" && run.targets.length === 0) return false;
    if (filter.ids === "roadmap" && run.roadmap.length === 0) return false;
    if (filter.result !== "all" && run.result !== filter.result) return false;
    const text = `#${String(run.number)} ${run.title} ${run.author} ${run.targets.join(" ")} ${run.roadmap.join(" ")}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** This function gives the end of a run for the page: its end, or `now` for an open run. */
export function endOf(run: PageRun, now: number): number {
  return Math.max(run.start, run.end ?? now);
}

/** The counts of a list of runs. */
export interface RunCounts {
  readonly merged: number;
  readonly closed: number;
  readonly open: number;
  /** This field is the median time from the start of a merged run to its end, or `undefined` with no merged run. */
  readonly medianMergeMs: number | undefined;
}

/** This function counts the runs by their result, and gives the median time to a merge. */
export function countRuns(runs: readonly PageRun[]): RunCounts {
  const merged = runs.filter((run) => run.result === "merged");
  const times = merged.flatMap((run) => (run.end === undefined ? [] : [run.end - run.start]));
  return {
    merged: merged.length,
    closed: runs.filter((run) => run.result === "closed").length,
    open: runs.filter((run) => run.result === "open").length,
    medianMergeMs: times.length === 0 ? undefined : median(times),
  };
}

/** This function gives the words of the counts, for example "47 merged, 1 closed and 2 open. A merge takes 9 min 24 s." */
export function countWords(counts: RunCounts, shown: number): string {
  if (shown === 0) return "No run agrees with the filter.";
  const parts = `${String(counts.merged)} merged, ${String(counts.closed)} closed and ${String(counts.open)} open.`;
  return counts.medianMergeMs === undefined ? parts : `${parts} The median time to a merge is ${durationOf(counts.medianMergeMs)}.`;
}

/** The words of a result, with a sign, so that the color is not the only mark of the result. */
export const RESULT_WORDS: Readonly<Record<RunResult, string>> = { merged: "✓ merged", closed: "✕ closed", open: "● open" };

/** The words of one row of the list. */
export interface RunRow {
  readonly number: string;
  readonly ids: readonly string[];
  readonly duration: string;
  readonly age: string;
  readonly checks: string;
}

/** This function gives the words of the row of a run. */
export function runRowOf(run: PageRun, now: number): RunRow {
  const checks = run.spans.filter((span) => span.kind === "check");
  const failed = checks.filter((span) => span.status === "error").length;
  const checkWords = checks.length === 0 ? "no checks" : failed === 0 ? `${String(checks.length)} checks` : `${String(failed)} of ${String(checks.length)} checks failed`;
  return {
    number: `#${String(run.number)}`,
    ids: [...run.targets, ...run.roadmap],
    duration: durationOf(endOf(run, now) - run.start),
    age: agoOf(run.start, now),
    checks: run.checksComplete ? checkWords : `${checkWords}, more not read`,
  };
}

/** One bar of a waterfall. The left edge and the width are parts of the whole run, from 0 to 1. */
export interface WaterfallBar {
  readonly name: string;
  readonly kind: string;
  readonly url: string | undefined;
  readonly status: SpanStatus;
  readonly left: number;
  readonly width: number;
  /** These words are the duration, and the conclusion of a check that is not a success. */
  readonly words: string;
  /** This text is the start of the span after the start of the run. */
  readonly after: string;
}

/** The waterfall of one run: the duration of the whole run and a bar for each span after the first. */
export interface Waterfall {
  readonly total: string;
  readonly bars: readonly WaterfallBar[];
}

function part(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * This function gives the waterfall of a run. A span that did not end goes to `now`. A run with a duration of 0 gives
 * each bar the left edge 0 and the width 0.
 */
export function waterfallOf(run: PageRun, now: number): Waterfall {
  const end = endOf(run, now);
  const total = end - run.start;
  const bars = run.spans.slice(1).map((span): WaterfallBar => {
    const spanEnd = Math.max(span.start, span.end ?? now);
    const left = total === 0 ? 0 : part((span.start - run.start) / total);
    const width = total === 0 ? 0 : Math.min(1 - left, part((spanEnd - span.start) / total));
    const duration = span.end === undefined ? `${durationOf(spanEnd - span.start)}, open` : durationOf(spanEnd - span.start);
    const conclusion = span.conclusion !== undefined && span.conclusion !== "success" ? `, ${span.conclusion}` : "";
    return { name: span.name, kind: span.kind, url: span.url, status: span.status, left, width, words: `${duration}${conclusion}`, after: durationOf(span.start - run.start) };
  });
  return { total: durationOf(total), bars };
}

/** One dot of the chart of the runs: the start of the run and its duration. */
export interface RunDot {
  readonly number: number;
  readonly result: RunResult;
  /** This field is the place along the time axis, from 0 (the oldest start) to 1 (the newest start). */
  readonly x: number;
  /** This field is the place along the duration axis, from 0 (the shortest) to 1 (the longest), on a log scale. */
  readonly y: number;
  readonly label: string;
}

/** One tick of the duration axis. */
export interface DurationTick {
  readonly y: number;
  readonly label: string;
}

/** The chart of the runs: a dot for each run, and the ticks of the duration axis. */
export interface RunChart {
  readonly dots: readonly RunDot[];
  readonly ticks: readonly DurationTick[];
}

/** The ticks of the duration axis, in milliseconds, with their words. */
const TICKS: readonly (readonly [number, string])[] = [
  [1_000, "1 s"],
  [10_000, "10 s"],
  [60_000, "1 min"],
  [600_000, "10 min"],
  [3_600_000, "1 h"],
  [36_000_000, "10 h"],
  [86_400_000, "1 day"],
  [864_000_000, "10 days"],
];

/** The shortest duration of the log scale, in milliseconds. A shorter run goes to the bottom of the chart. */
const SHORTEST_MS = 1_000;

/**
 * This function gives the chart of the runs. The time axis goes from the oldest start to the newest start. The duration
 * axis is a log scale from the tick under the shortest duration to the tick over the longest duration.
 */
export function chartOf(runs: readonly PageRun[], now: number): RunChart {
  if (runs.length === 0) return { dots: [], ticks: [] };
  const durations = runs.map((run) => Math.max(SHORTEST_MS, endOf(run, now) - run.start));
  const starts = runs.map((run) => run.start);
  const first = Math.min(...starts);
  const span = Math.max(...starts) - first;
  const low = [...TICKS].reverse().find(([ms]) => ms <= Math.min(...durations))?.[0] ?? SHORTEST_MS;
  const high = TICKS.find(([ms]) => ms >= Math.max(...durations))?.[0] ?? Math.max(...durations);
  const range = Math.log(high) - Math.log(low);
  const yOf = (ms: number): number => (range === 0 ? 0.5 : part((Math.log(ms) - Math.log(low)) / range));
  const dots = runs.map((run, index): RunDot => {
    const ms = durations[index] ?? SHORTEST_MS;
    const label = `#${String(run.number)}: ${RESULT_WORDS[run.result]}, ${durationOf(ms)}`;
    return { number: run.number, result: run.result, x: span === 0 ? 0.5 : (run.start - first) / span, y: yOf(ms), label };
  });
  const ticks = TICKS.filter(([ms]) => ms >= low && ms <= high).map(([ms, label]) => ({ y: yOf(ms), label }));
  return { dots, ticks };
}

/** This function gives the words of the age of the read of the runs, for example "GitHub gave these runs 2 h ago.". */
export function readWords(runs: PageRuns, now: number): string {
  if (runs.note !== undefined) return runs.note;
  if (runs.readAt === undefined) return "The file of the runs has no time of its read.";
  const age = `The build read these runs from GitHub ${agoOf(runs.readAt, now)}.`;
  return runs.complete ? age : `${age} It read only the newest pull requests.`;
}
