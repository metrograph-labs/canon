import { describe, expect, it } from "vitest";
import { ALL_RUNS, chartOf, countRuns, countWords, filterRuns, type PageRun, pageRunsOf, readWords, runRowOf, waterfallOf } from "./runs.ts";

const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 1, 12, 0, 0);

/** This function gives a run in the form of `runs.json`, with a claim, the pull request and two checks. */
function runJson(number: number, result: "merged" | "closed" | "open", minutes: number, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const start = T0 + number * 60 * MIN;
  const end = result === "open" ? undefined : start + minutes * MIN;
  const status = result === "merged" ? "ok" : result === "closed" ? "error" : "unset";
  return {
    traceId: `${String(number).padStart(32, "0")}`,
    number,
    title: `The change ${String(number)}`,
    url: `https://github.com/metrograph-labs/canon/pull/${String(number)}`,
    author: "someone",
    bot: false,
    headRef: "work",
    baseRef: "main",
    targets: [],
    roadmap: [],
    result,
    start,
    end,
    checksComplete: true,
    spans: [
      { id: "a", kind: "run", name: "contribution run", start, end, status },
      { id: "b", parent: "a", kind: "claim", name: "claim", start, end: start + MIN, status: "ok" },
      { id: "c", parent: "a", kind: "pull", name: "pull request", start: start + MIN, end, status },
      { id: "d", parent: "a", kind: "check", name: "ci / checks", start: start + 2 * MIN, end: start + 4 * MIN, status: "ok", conclusion: "success" },
      { id: "e", parent: "a", kind: "check", name: "ci / coverage", start: start + 2 * MIN, end: start + 2 * MIN, status: "ok", conclusion: "skipped" },
    ],
    ...extra,
  };
}

function runsOf(...runs: Record<string, unknown>[]): PageRun[] {
  return [...pageRunsOf({ readAt: T0, complete: true, runs }).runs];
}

describe("pageRunsOf", () => {
  it("reads the runs of the file and keeps their fields", () => {
    const read = pageRunsOf({ repository: "metrograph-labs/canon", readAt: T0, complete: true, runs: [runJson(7, "merged", 30, { targets: ["T1"] })] });
    expect(read.readAt).toBe(T0);
    expect(read.complete).toBe(true);
    expect(read.note).toBeUndefined();
    const [run] = read.runs;
    expect(run?.number).toBe(7);
    expect(run?.targets).toEqual(["T1"]);
    expect(run?.spans).toHaveLength(5);
    expect(run?.spans[3]).toMatchObject({ kind: "check", name: "ci / checks", status: "ok", conclusion: "success" });
  });

  it("drops a run with no spans or with a result that it does not know", () => {
    const runs = [runJson(1, "merged", 5), { ...runJson(2, "merged", 5), spans: [] }, { ...runJson(3, "merged", 5), result: "lost" }, "a text"];
    expect(pageRunsOf({ runs }).runs.map((run) => run.number)).toEqual([1]);
  });

  it("gives no runs and a note for a body with no list of runs", () => {
    for (const body of [null, "runs", 3, {}, { runs: "none" }]) {
      const read = pageRunsOf(body);
      expect(read.runs).toEqual([]);
      expect(read.note).toBe("The file of the runs has no list of runs.");
    }
  });

  it("keeps the note of a build that read no runs", () => {
    const read = pageRunsOf({ readAt: T0, complete: false, runs: [], note: "The build had no token of GitHub, so it read no runs." });
    expect(readWords(read, T0)).toBe("The build had no token of GitHub, so it read no runs.");
  });
});

describe("filterRuns", () => {
  const runs = runsOf(runJson(1, "merged", 5, { targets: ["T9"] }), runJson(2, "closed", 5, { roadmap: ["C19"] }), runJson(3, "open", 0, { title: "Add the waterfall" }));

  it("gives all runs, in their order, with no choice", () => {
    expect(filterRuns(runs, ALL_RUNS).map((run) => run.number)).toEqual([1, 2, 3]);
  });

  it("filters by the ids, the result and the words", () => {
    expect(filterRuns(runs, { ...ALL_RUNS, ids: "targets" }).map((run) => run.number)).toEqual([1]);
    expect(filterRuns(runs, { ...ALL_RUNS, ids: "roadmap" }).map((run) => run.number)).toEqual([2]);
    expect(filterRuns(runs, { ...ALL_RUNS, result: "open" }).map((run) => run.number)).toEqual([3]);
    expect(filterRuns(runs, { ...ALL_RUNS, words: "WATERFALL add" }).map((run) => run.number)).toEqual([3]);
    expect(filterRuns(runs, { ...ALL_RUNS, words: "#2" }).map((run) => run.number)).toEqual([2]);
    expect(filterRuns(runs, { ...ALL_RUNS, words: "c19" }).map((run) => run.number)).toEqual([2]);
    expect(filterRuns(runs, { ids: "targets", result: "closed", words: "" })).toEqual([]);
  });
});

describe("the counts and the rows", () => {
  it("counts the results and gives the median time to a merge", () => {
    const runs = runsOf(runJson(1, "merged", 10), runJson(2, "merged", 30), runJson(3, "merged", 20), runJson(4, "closed", 500), runJson(5, "open", 0));
    const counts = countRuns(runs);
    expect(counts).toEqual({ merged: 3, closed: 1, open: 1, medianMergeMs: 20 * MIN });
    expect(countWords(counts, runs.length)).toBe("3 merged, 1 closed and 1 open. The median time to a merge is 20 min.");
    expect(countWords(countRuns([]), 0)).toBe("No run agrees with the filter.");
    expect(countRuns(runsOf(runJson(5, "open", 0))).medianMergeMs).toBeUndefined();
  });

  it("gives the words of a row, with the time of an open run to now", () => {
    const [merged, open] = runsOf(runJson(1, "merged", 125, { targets: ["T1"], roadmap: ["C2"] }), runJson(2, "open", 0));
    const now = T0 + 5 * 60 * MIN;
    expect(runRowOf(merged!, now)).toEqual({ number: "#1", ids: ["T1", "C2"], duration: "2 h 5 min", age: "4 h ago", checks: "2 checks" });
    expect(runRowOf(open!, now).duration).toBe("3 h");
  });

  it("tells the failed checks and a list of checks that the read cut", () => {
    const [run] = runsOf({ ...runJson(1, "merged", 10), checksComplete: false });
    const failed = { ...run!, spans: run!.spans.map((span) => (span.name === "ci / checks" ? { ...span, status: "error" as const, conclusion: "failure" } : span)) };
    expect(runRowOf(failed, T0).checks).toBe("1 of 2 checks failed, more not read");
  });
});

describe("waterfallOf", () => {
  it("gives a bar for each span after the first, as parts of the whole run", () => {
    const [run] = runsOf(runJson(1, "merged", 10));
    const waterfall = waterfallOf(run!, T0);
    expect(waterfall.total).toBe("10 min");
    expect(waterfall.bars.map((bar) => [bar.name, bar.left, bar.width, bar.words, bar.after])).toEqual([
      ["claim", 0, 0.1, "1 min", "0 s"],
      ["pull request", 0.1, 0.9, "9 min", "1 min"],
      ["ci / checks", 0.2, 0.2, "2 min", "2 min"],
      ["ci / coverage", 0.2, 0, "0 s, skipped", "2 min"],
    ]);
  });

  it("takes a span that did not end to now", () => {
    const [run] = runsOf(runJson(1, "open", 0));
    const now = run!.start + 20 * MIN;
    const pull = waterfallOf(run!, now).bars.find((bar) => bar.kind === "pull");
    expect(pull).toMatchObject({ left: 0.05, width: 0.95, words: "19 min, open", status: "unset" });
  });

  it("keeps each bar inside the run, also for a span outside of it", () => {
    const [run] = runsOf(runJson(1, "merged", 10));
    const odd = { ...run!, spans: [...run!.spans, { kind: "check", name: "late", start: run!.start + 8 * MIN, end: run!.start + 40 * MIN, status: "ok" as const }] };
    for (const bar of waterfallOf(odd, T0).bars) {
      expect(bar.left).toBeGreaterThanOrEqual(0);
      expect(bar.width).toBeGreaterThanOrEqual(0);
      expect(bar.left + bar.width).toBeLessThanOrEqual(1 + 1e-12);
    }
    const flat = { ...run!, end: run!.start, spans: run!.spans.map((span) => ({ ...span, start: run!.start, end: run!.start })) };
    expect(waterfallOf(flat, T0).bars.every((bar) => bar.left === 0 && bar.width === 0)).toBe(true);
  });
});

describe("chartOf", () => {
  it("puts the oldest start at the left and a longer run higher, on a log scale with ticks", () => {
    const runs = runsOf(runJson(3, "merged", 2), runJson(1, "merged", 600), runJson(2, "closed", 20));
    const chart = chartOf(runs, T0);
    const byNumber = new Map(chart.dots.map((dot) => [dot.number, dot]));
    expect(byNumber.get(1)?.x).toBe(0);
    expect(byNumber.get(3)?.x).toBe(1);
    expect(byNumber.get(2)?.x).toBe(0.5);
    expect(byNumber.get(3)!.y).toBeLessThan(byNumber.get(2)!.y);
    expect(byNumber.get(2)!.y).toBeLessThan(byNumber.get(1)!.y);
    expect(chart.ticks.map((tick) => tick.label)).toEqual(["1 min", "10 min", "1 h", "10 h"]);
    expect(chart.ticks[0]?.y).toBe(0);
    expect(chart.ticks.at(-1)?.y).toBe(1);
    expect(byNumber.get(2)?.label).toBe("#2: ✕ closed, 20 min");
  });

  it("never puts a longer run under a shorter run", () => {
    const runs = runsOf(...Array.from({ length: 40 }, (_, index) => runJson(index + 1, "merged", ((index * 37) % 97) * 7 + 1)));
    const dots = chartOf(runs, T0).dots;
    const durations = new Map(runs.map((run) => [run.number, (run.end ?? 0) - run.start]));
    for (const a of dots) for (const b of dots) if ((durations.get(a.number) ?? 0) < (durations.get(b.number) ?? 0)) expect(a.y).toBeLessThanOrEqual(b.y);
    for (const dot of dots) {
      expect(dot.y).toBeGreaterThanOrEqual(0);
      expect(dot.y).toBeLessThanOrEqual(1);
    }
  });

  it("gives no dots for no runs, and the middle for one run", () => {
    expect(chartOf([], T0)).toEqual({ dots: [], ticks: [] });
    const one = chartOf(runsOf(runJson(1, "merged", 10)), T0);
    expect(one.dots[0]?.x).toBe(0.5);
  });
});

describe("readWords", () => {
  it("gives the age of the read, and tells a read that did not get to the oldest run", () => {
    expect(readWords({ readAt: T0, runs: [], complete: true, note: undefined }, T0 + 2 * 60 * MIN)).toBe("The build read these runs from GitHub 2 h ago.");
    expect(readWords({ readAt: T0, runs: [], complete: false, note: undefined }, T0)).toBe("The build read these runs from GitHub just now. It read only the newest pull requests.");
    expect(readWords({ readAt: undefined, runs: [], complete: false, note: undefined }, T0)).toBe("The file of the runs has no time of its read.");
  });
});
