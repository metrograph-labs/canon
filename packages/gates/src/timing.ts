// The gate of the bytes and the times of the home page (roadmap C80, C123). A run of the timing job gives one line of JSON for
// each round. The gate keeps the medians of older runs of one stable page as data, and it takes each limit from them.
// The page sends the same bytes in each round, so a byte limit is a plain comparison. A time has noise, so its verdict
// comes from the two arms of the run: the odd rounds and the even rounds measure the same build.
import { isRecord, numberOf, textOf } from "@mark1russell7/optional/read";
import { budgetVerdict, runLimit, type BudgetOutcome } from "@mark1russell7/rigor-bench";
import { median } from "@mark1russell7/rigor-statistics";
import { escapeMarkdown } from "@mark1russell7/text";

/** The format of the file with the runs that give the limits. A change of the fields changes this text. */
export const TIMING_FORMAT = "canon-home-timing/1";

/** The fewest runs that give a limit, as in the rule of the gate limits. */
export const TIMING_RUNS = 5;

/** The count of rounds of one run. Each arm then has 6 rounds, the fewest that decide at the level 0.95. */
export const TIMING_ROUNDS = 12;

/** The names of the measures of a round. */
export const TIMING_KEYS = ["firstPaintMs", "openToSceneMs", "kernelBytes", "sceneBytes", "orreryFrameMs"] as const;

/** The name of one measure of a round. */
export type TimingKey = (typeof TIMING_KEYS)[number];

/** The time between two pictures of a screen with 60 pictures in each second, in ms. */
export const FRAME_BUDGET_MS = 16.7;

/** One measure of the page, with its budget from the design study. */
export interface TimingMeasure {
  readonly title: string;
  readonly unit: "ms" | "bytes";
  /** The count of the digits after the point in a limit and in the report. Without it, the numbers are whole. */
  readonly digits?: number;
  /** The fixed limit of the design study. It holds when each run of the data is within it. The first screen has no byte budget. */
  readonly budget?: number;
  /**
   * True for a measure that is newer than the oldest runs of the limits, so a run can have no value of it. Its budget is
   * its limit until `TIMING_RUNS` runs have a value.
   */
  readonly young?: boolean;
}

/**
 * The measures of the page. The budgets are 1.0 s for the first paint, 2.5 s for the 3D view and 160 kB for the 3D code.
 * The main thread has 16.7 ms for each frame of the orrery (roadmap C123): with more work, the picture cannot be smooth.
 */
export const TIMING_MEASURES: Readonly<Record<TimingKey, TimingMeasure>> = {
  firstPaintMs: { title: "First paint", unit: "ms", budget: 1_000 },
  openToSceneMs: { title: "Live scene", unit: "ms", budget: 2_500 },
  kernelBytes: { title: "Bytes of the first screen", unit: "bytes" },
  sceneBytes: { title: "Bytes of the idle import", unit: "bytes", budget: 160_000 },
  orreryFrameMs: { title: "Main thread for one frame of the orrery", unit: "ms", digits: 1, budget: FRAME_BUDGET_MS, young: true },
};

/**
 * The room of a byte limit, as a part of the worst run. The same page always sends the same bytes, so the spread of the
 * runs is almost 0. Without this room, each new line of the site fails the gate.
 */
export const BYTE_ROOM = 0.05;

/**
 * The largest difference between the two arms of a young measure with too few runs, as a part of its budget. A run with
 * more noise cannot decide.
 */
export const YOUNG_NOISE = 0.25;

/** One round of a run: one load of the page in a new browser context. */
export interface TimingRound extends Readonly<Record<TimingKey, number>> {
  readonly round: number;
  /** The mode of the scene: `live` for the 3D map, `still` when the browser has no WebGL 2. */
  readonly mode: string;
}

/** The numbers of one measure in one run. */
export interface TimingValue {
  readonly median: number;
  /** The size of the difference between the medians of the odd rounds and the even rounds. It is the noise of the run. */
  readonly difference: number;
}

/** One run of the timing job that gives a part of the limits. An old run has no value of the young measure. */
export interface TimingRun extends Readonly<Record<Exclude<TimingKey, "orreryFrameMs">, TimingValue>> {
  readonly orreryFrameMs?: TimingValue;
  /** The id of the run in GitHub Actions. */
  readonly run: string;
}

/** The limit of one measure, with its derivation. */
export interface TimingLimit {
  readonly key: TimingKey;
  /** The limit of the gate. */
  readonly limit: number;
  /** The worst median of the runs, or 0 when no run has the measure. */
  readonly worst: number;
  /** The largest difference between the two arms that lets a time have a verdict. */
  readonly maxDifference: number;
  /** True when each run is within the budget of the study, so the budget is a limit too. */
  readonly budgetHeld: boolean;
  /** The count of the runs with a value of the measure. */
  readonly runs: number;
}

/** The verdict of one measure. */
export interface TimingVerdict extends TimingLimit {
  readonly median: number;
  readonly outcome: BudgetOutcome;
  readonly reason: string;
}

/** This function reads the rounds of a run from its lines of JSON. The source `name` goes into each error. */
export function parseRounds(lines: string, name: string): TimingRound[] {
  const rounds = lines
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line, index): TimingRound => {
      const at = `${name}:${index + 1}`;
      const raw: unknown = JSON.parse(line);
      if (!isRecord(raw)) throw new Error(`${at}: the line is not a JSON object.`);
      return { round: finite(raw, "round", at), mode: textOf(raw, "mode") ?? "none", ...eachKey((key) => finite(raw, key, at)) };
    });
  if (rounds.length === 0) throw new Error(`${name}: the file has no round.`);
  return rounds;
}

/** This function reads the runs of the limits from the text of their file. */
export function parseRuns(text: string, name: string): TimingRun[] {
  const raw: unknown = JSON.parse(text);
  if (!isRecord(raw) || raw["format"] !== TIMING_FORMAT || !Array.isArray(raw["runs"])) throw new Error(`${name}: the file does not have the format ${TIMING_FORMAT}.`);
  return raw["runs"].map((entry: unknown, index): TimingRun => {
    const at = `${name}: run ${index + 1}`;
    const run = isRecord(entry) ? textOf(entry, "run") : undefined;
    if (!isRecord(entry) || run === undefined) throw new Error(`${at} has no id.`);
    const { orreryFrameMs, ...values } = eachKey((key): TimingValue | undefined => {
      const value = entry[key];
      if (value === undefined && TIMING_MEASURES[key].young === true) return undefined;
      if (!isRecord(value)) throw new Error(`${at} has no ${key}.`);
      return { median: finite(value, "median", `${at}, ${key}`), difference: finite(value, "difference", `${at}, ${key}`) };
    });
    return { run, ...(values as Record<Exclude<TimingKey, "orreryFrameMs">, TimingValue>), ...(orreryFrameMs === undefined ? {} : { orreryFrameMs }) };
  });
}

/** This function gives the text of the file with the runs of the limits. */
export function runsText(runs: readonly TimingRun[]): string {
  return `${JSON.stringify({ format: TIMING_FORMAT, runs }, null, 2)}\n`;
}

/** This function gives the numbers of a run from its rounds. A run with a still has no time of a live scene, so it gives an error. */
export function timingRunOf(run: string, rounds: readonly TimingRound[]): TimingRun {
  const still = rounds.filter(({ mode }) => mode !== "live");
  if (still.length > 0) throw new Error(`The run ${run} has ${still.length} rounds with no live scene, so it gives no limit.`);
  const [odd, even] = armsOf(rounds);
  if (odd.length === 0 || even.length === 0) throw new Error(`The run ${run} has one arm only, so it gives no limit.`);
  return {
    run,
    ...eachKey((key) => ({
      median: median(rounds.map((round) => round[key])),
      difference: Math.abs(median(odd.map((round) => round[key])) - median(even.map((round) => round[key]))),
    })),
  };
}

/**
 * This function gives the limit of each measure from the runs. The limit is the worst median plus the spread of the
 * medians. A byte limit has room of at least `BYTE_ROOM`. A budget that each run holds is an upper bound of the limit.
 * A young measure with fewer than `TIMING_RUNS` values has its budget as its limit.
 */
export function timingLimits(runs: readonly TimingRun[]): TimingLimit[] {
  return TIMING_KEYS.map((key): TimingLimit => {
    const { unit, digits = 0, budget, young } = TIMING_MEASURES[key];
    const found = runs.flatMap((run) => run[key] ?? []);
    const values = found.map((value) => value.median);
    if (young === true && budget !== undefined && values.length < TIMING_RUNS) {
      return { key, limit: budget, worst: Math.max(0, ...values), maxDifference: budget * YOUNG_NOISE, budgetHeld: true, runs: values.length };
    }
    const { limit, worst } = runLimit(values, {
      minimum: TIMING_RUNS,
      digits,
      ...(unit === "bytes" ? { bound: Math.max(...values) * (1 + BYTE_ROOM) } : {}),
    });
    const budgetHeld = budget !== undefined && worst <= budget;
    const noise = runLimit(found.map((value) => value.difference), { minimum: TIMING_RUNS, digits, spread: "worse-half" });
    return { key, limit: budgetHeld ? Math.min(limit, budget) : limit, worst, maxDifference: noise.limit, budgetHeld, runs: values.length };
  });
}

/** This function gives the verdict of each measure of a run against the limits. */
export function timingVerdicts(rounds: readonly TimingRound[], limits: readonly TimingLimit[]): TimingVerdict[] {
  const [odd, even] = armsOf(rounds);
  const still = rounds.filter(({ mode }) => mode !== "live").length;
  return limits.map((limit): TimingVerdict => {
    const { key } = limit;
    const middle = median(rounds.map((round) => round[key]));
    if (key === "openToSceneMs" && still > 0) {
      return { ...limit, median: middle, outcome: "beyond", reason: `The live scene did not start in ${still} of ${rounds.length} rounds.` };
    }
    if (TIMING_MEASURES[key].unit === "bytes") {
      const worst = Math.max(...rounds.map((round) => round[key]));
      const within = worst <= limit.limit;
      return {
        ...limit,
        median: middle,
        outcome: within ? "within" : "beyond",
        reason: `The largest round has ${worst} bytes, ${within ? "within" : "above"} the limit of ${limit.limit}.`,
      };
    }
    const arm = (list: readonly TimingRound[]): { case: string; round: number; value: number }[] => list.map((round) => ({ case: key, round: round.round, value: round[key] }));
    const { outcome, cases, reason } = budgetVerdict(arm(odd), arm(even), { limit: limit.limit, maxDifference: limit.maxDifference });
    return { ...limit, median: middle, outcome, reason: cases[0]?.reason ?? reason };
  });
}

/** This function tells if the gate fails. A run that cannot decide does not fail, and its report tells the reason. */
export function timingFails(verdicts: readonly TimingVerdict[]): boolean {
  return verdicts.some(({ outcome }) => outcome === "beyond");
}

/** This function gives the report of the gate as Markdown. */
export function timingReport(verdicts: readonly TimingVerdict[], runs: number): string {
  const amount = (value: number, key: TimingKey): string => `${value.toFixed(TIMING_MEASURES[key].digits ?? 0)} ${TIMING_MEASURES[key].unit}`;
  const few = verdicts.filter((verdict) => verdict.runs < TIMING_RUNS);
  return [
    `The limits come from ${runs} runs of the timing job: the worst median plus the spread.`,
    ...few.map((verdict) => `\n${TIMING_MEASURES[verdict.key].title}: ${verdict.runs} of the ${TIMING_RUNS} necessary runs have a value, so the budget is the limit.`),
    "",
    "| Measure | Median | Limit | Budget of the study | Verdict | Reason |",
    "| --- | --- | --- | --- | --- | --- |",
    ...verdicts.map(({ key, median: middle, limit, budgetHeld, outcome, reason }) => {
      const { title, budget } = TIMING_MEASURES[key];
      const goal = budget === undefined ? "none" : `${amount(budget, key)}${budgetHeld ? "" : " (a goal: the runs are above it)"}`;
      return `| ${title} | ${amount(middle, key)} | ${amount(limit, key)} | ${goal} | ${outcome} | ${escapeMarkdown(reason)} |`;
    }),
  ].join("\n");
}

/** This function divides the rounds of a run into its two arms: the odd rounds and the even rounds. */
function armsOf(rounds: readonly TimingRound[]): readonly [readonly TimingRound[], readonly TimingRound[]] {
  return [rounds.filter(({ round }) => round % 2 === 1), rounds.filter(({ round }) => round % 2 === 0)];
}

/** This function makes a record with one value for each measure. */
function eachKey<T>(valueOf: (key: TimingKey) => T): Record<TimingKey, T> {
  return {
    firstPaintMs: valueOf("firstPaintMs"),
    openToSceneMs: valueOf("openToSceneMs"),
    kernelBytes: valueOf("kernelBytes"),
    sceneBytes: valueOf("sceneBytes"),
    orreryFrameMs: valueOf("orreryFrameMs"),
  };
}

/** This function reads a field with a value of 0 or more. The first paint of a page with no paint is -1, so it gives an error. */
function finite(raw: Record<string, unknown>, field: string, at: string): number {
  const value = numberOf(raw, field);
  if (value === undefined || !Number.isFinite(value) || value < 0) throw new Error(`${at}: the field ${field} is not a number of 0 or more.`);
  return value;
}
