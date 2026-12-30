// The law of each cost of the read path over the count of targets (roadmap C120), from the lines of three rungs or
// more. The forms and the fit come from the home of capacity models. A gate then holds the growth of each law.
import { type CatalogForm, catalogForm, fitLaw, formSlopes, formValues, leastGroups, separableOf, type Term } from "@mark1russell7/capacity";
import { err, ok, type Result } from "@mark1russell7/optional";
import { quantile, rankSeparable } from "@mark1russell7/rigor-statistics";
import { factText, type RungLine, targetsOfRung } from "./rungs.ts";

/** The least count of rungs of a law. Two rungs give each form of two constants with no error, so no form can lose. */
export const LEAST_RUNGS = 3;

/** The level of each interval of a law. */
export const LAW_LEVEL = 0.95;

/**
 * The highest growth that the gate accepts, at the largest rung. The growth is the change of the cost in percent for
 * one percent more targets: 1 is linear, and 2 is quadratic. A sort of the targets has a growth of approximately 1.1.
 */
export const MOST_GROWTH = 1.3;

/**
 * The factor between the times of one step on two computers of CI. Each rung has its own computer, so a slow computer
 * at the last rung looks like growth. Two runs of the same `git add` took 1.1 s and 2.3 s at 10,000 targets.
 */
export const COMPUTER_FACTOR = 2;

/**
 * The largest count of targets at which a fault is a problem of the gate. A larger rung finds the step that stops
 * first, so its fault is a measure and not a problem. A rung can have some more targets than its goal, so the gate
 * reads up to 10% more.
 */
export const MOST_GATED = 100_000;

/** The most difference between the count of targets of a rung and its goal, as a part of the goal. One copy is less than 10% of the smallest rung. */
export const MOST_OFF_GOAL = 0.25;

/**
 * This function gives the highest growth that the gate accepts for a measure from `from` to `to` targets. A time gets
 * more: the growth that `COMPUTER_FACTOR` alone makes over the rungs. A memory peak and a size do not change with the
 * speed of a computer.
 */
export function mostGrowth(unit: CostUnit, from: number, to: number): number {
  return unit === "ms" ? MOST_GROWTH + Math.log(COMPUTER_FACTOR) / Math.log(to / from) : MOST_GROWTH;
}

/** The unit of a measure: a time, a memory peak, a size or a count. */
export type CostUnit = "ms" | "MiB" | "bytes" | "count";

/** One point of a measure: the measured count of targets of its rung, and the value of one round. */
export interface CostPoint {
  readonly targets: number;
  readonly value: number;
}

/** One measure of the read path, with its points and with the rungs that gave no value. */
export interface CostMeasure {
  readonly id: string;
  readonly unit: CostUnit;
  readonly points: readonly CostPoint[];
  readonly faults: readonly { readonly targets: number; readonly reason: string }[];
}

/** An amount with the two ends of its interval. A measure with too few rounds has no interval. */
export interface CostRange {
  readonly value: number;
  readonly low?: number;
  readonly high?: number;
}

/** The law of one measure: its form, its constants, and the constants of each run of the bootstrap. */
export interface CostLaw {
  readonly measure: string;
  readonly unit: CostUnit;
  readonly form: string;
  readonly constants: Readonly<Record<string, number>>;
  readonly replicates: readonly Readonly<Record<string, number>>[];
  /** The smallest and the largest count of targets of the points. A value outside them is an extrapolation. */
  readonly from: number;
  readonly to: number;
  /** The root mean square of the relative error at the rungs that the fit did not see. */
  readonly heldOut: number;
  /** The growth of the cost at the largest rung. */
  readonly growth: CostRange;
}

const powerForm = catalogForm("power");
const scaleTerm = powerForm?.terms.find((term) => term.constant === "scale");

/**
 * The power with no base: `scale * x^exponent`. The catalog has only the power with a base. That form has three
 * constants, so three rungs give no rung for its error.
 */
const PURE_POWER: CatalogForm = {
  id: "pure-power",
  title: "A power of the variable with no base",
  terms: [scaleTerm as Term],
  shapes: powerForm?.shapes ?? [],
};

/** The count of runs of the bootstrap of a law. An interval of 95% needs 40 values, and more runs give steadier ends. */
export const LAW_RUNS = 200;

/** The answer of a gate that compares a cost with a limit. A cost whose interval holds the limit gives no answer. */
export type Verdict = "within" | "above" | "cannot decide";

/** This function compares a cost with its limit. A cost with no interval has only its value. An end that is no number gives no answer. */
export function verdictOf(cost: CostRange, limit: number): Verdict {
  const low = cost.low ?? cost.value;
  const high = cost.high ?? cost.value;
  if (low > limit) return "above";
  return low <= limit && high <= limit ? "within" : "cannot decide";
}

/** The forms that compete for a law. Each cost of a read can stay constant, or it can grow with the count of targets. */
export const COST_FORMS: readonly CatalogForm[] = [...["constant", "logarithm", "linear"].flatMap((id) => catalogForm(id) ?? []), PURE_POWER, ...(powerForm === undefined ? [] : [powerForm])];

/** This function gives the unit of a fact from the end of its name. */
function unitOf(name: string): CostUnit {
  if (name.endsWith("Bytes")) return "bytes";
  return name.endsWith("Ms") ? "ms" : "count";
}

/** The steps whose facts tell the plan of a rung, and not a cost. */
const PLAN_STEPS: readonly string[] = ["grow"];

/**
 * The facts that are no cost: the time inside the time of a step, and the disk that is left. The largest file of the
 * full site also has no law. It is of one part of the site at a small rung, and of another part at a large rung.
 * That bend looks like growth. The largest file of each part has its own law (`largestByPart`).
 * The file of the runs changes with the day and not with the targets. The parts of `git gc` are inside its time too.
 */
const NO_COST_FACTS: readonly string[] = ["workMs", "freeDiskBytes", "largestFileBytes", "runsBytes", "prepareMs", "writeMs", "removeMs", "cpuMs"];

/**
 * The facts of the step `reads` that have a law: the three reads of the records. The reads of the index have fixed limits
 * in `factProblems`. The last page has the rest of a division, so its cost has no law.
 */
const RECORD_READ_FACTS: readonly string[] = ["firstMs", "againMs", "claimMs"];

/**
 * The steps that measure, and that no reader starts. The step `reads` holds two ontologies and builds the index two times,
 * and the step `calls` runs with a profiler. So their full time and their memory peak are no cost of the read path.
 */
const INSTRUMENT_STEPS: readonly string[] = ["reads", "calls"];

/** The start of the name of a step that measures the live heap of a read step. The rest is the name of the read step. */
export const HEAP_STEP = "heap: ";

/** The start of the name of a step that starts with the profiler of V8. The rest is the name of the step that it measures again. */
export const PROFILE_STEP = "profile: ";

/** This function tells if a step only measures. The steps of `HEAP_STEP` and `PROFILE_STEP` start with a flag of V8 that makes them slower. */
function isInstrument(step: string): boolean {
  return INSTRUMENT_STEPS.includes(step) || step.startsWith(HEAP_STEP) || step.startsWith(PROFILE_STEP);
}

/** This function tells if a fact is a cost: a size, a time, or the count of records, files, rows or calls. */
function isCostFact(line: RungLine, name: string): boolean {
  if (PLAN_STEPS.includes(line.step) || NO_COST_FACTS.includes(name)) return false;
  if (line.step === "reads") return RECORD_READ_FACTS.includes(name);
  if (line.step.startsWith(HEAP_STEP)) return name === "liveHeapBytes";
  return ["Bytes", "Ms", "Rows", "Files", "Calls"].some((end) => name.endsWith(end)) || name === "records" || name === "files";
}

/**
 * This function gives each measure of the lines: the time and the memory peak of each step, and each fact that is a
 * cost. A step that only measures has only its facts. A round with a fault gives no point. It gives the reason in
 * `faults`.
 */
export function costMeasures(lines: readonly RungLine[]): readonly CostMeasure[] {
  const measures = new Map<string, { unit: CostUnit; points: CostPoint[]; faults: { targets: number; reason: string }[] }>();
  const at = (id: string, unit: CostUnit): { points: CostPoint[]; faults: { targets: number; reason: string }[] } => {
    const found = measures.get(id) ?? { unit, points: [], faults: [] };
    measures.set(id, found);
    return found;
  };
  for (const line of lines) {
    const targets = targetsOfRung(lines, line.rung);
    const fault = line.fault ?? (line.exit === undefined || line.exit === 0 ? undefined : `exit ${String(line.exit)}`);
    if (fault !== undefined) {
      at(line.step, "ms").faults.push({ targets, reason: fault });
      continue;
    }
    const timed = line.round > 0 && !isInstrument(line.step);
    if (timed && line.wallMs !== undefined) at(line.step, "ms").points.push({ targets, value: line.wallMs });
    if (timed && line.peakMiB !== undefined) at(`${line.step}: peak`, "MiB").points.push({ targets, value: line.peakMiB });
    for (const [name, value] of Object.entries(line.facts ?? {})) {
      if (isCostFact(line, name) && Number.isFinite(value)) at(`${line.step}: ${name}`, unitOf(name)).points.push({ targets, value });
    }
  }
  return [...measures].map(([id, measure]) => ({ id, ...measure }));
}

/** This function gives the growth of a form at `x`: its slope times `x`, divided by its value. */
function growthOf(form: CatalogForm, x: number, constants: Readonly<Record<string, number>>): number | undefined {
  const value = formValues(form, [x], constants);
  const slope = formSlopes(form, [x], constants);
  if (value.tag === "err" || slope.tag === "err") return undefined;
  const growth = ((slope.value[0] ?? Number.NaN) * x) / (value.value[0] ?? Number.NaN);
  return Number.isFinite(growth) ? growth : undefined;
}

/** This function puts the interval of some values around a value. With no values, the range has no interval. */
function rangeOf(value: number, spread: readonly number[]): CostRange {
  if (spread.length === 0) return { value };
  return { value, low: Math.min(value, quantile(spread, (1 - LAW_LEVEL) / 2)), high: Math.max(value, quantile(spread, (1 + LAW_LEVEL) / 2)) };
}

/**
 * This function fits the law of a measure. The forms compete by their relative error at the rungs that a fit did not
 * see. A form competes only with fewer constants than rungs. With five rounds or more, a bootstrap of the rounds gives
 * the intervals. A size has one value at each rung, so its law has no interval. The result is an error for fewer rungs
 * than `LEAST_RUNGS`, and for a value of 0.
 */
export function costLaw(measure: CostMeasure, runs: number = LAW_RUNS): Result<CostLaw, string> {
  const x = measure.points.map((point) => point.targets);
  const y = measure.points.map((point) => point.value);
  const rungs = new Set(x);
  if (rungs.size < LEAST_RUNGS) return err(`${String(rungs.size)} rungs have a value, and a law needs ${String(LEAST_RUNGS)}`);
  if (y.some((value) => !(value > 0))) return err("a value is not more than 0");
  const forms = COST_FORMS.filter((form) => form.terms.length + form.shapes.length < rungs.size);
  const from = Math.min(...x);
  const to = Math.max(...x);
  let id: string;
  let heldOut: number;
  let rows: readonly (readonly number[])[];
  if (x.length >= leastGroups(LAW_LEVEL)) {
    const fitted = fitLaw({ x, y }, { forms, residual: "relative", bootstrapGroups: x.map((_, index) => index), runs });
    if (fitted.tag === "err") return fitted;
    id = fitted.value.form.id;
    heldOut = fitted.value.ranks[0]?.error.rmse ?? Number.NaN;
    rows = [fitted.value.constants.map((constant) => constant.value), ...fitted.value.replicates];
  } else {
    // The home of the fits refuses as many points as terms. Each value counts two times, which does not change its fit.
    const twice = [...x, ...x];
    const values = [...y, ...y];
    const models = Object.fromEntries(forms.map((form) => [form.id, separableOf(form, twice)]));
    const best = rankSeparable(models, twice, values, { groups: twice, residual: "relative", weights: values.map((value) => 1 / (value * value)) })[0];
    if (best === undefined || best.fit === null || best.error.missing > 0) return err("no form has a value at each rung that its fit did not see");
    id = best.id;
    heldOut = best.error.rmse;
    rows = [[...best.fit.coefficients, ...best.fit.shapes]];
  }
  const form = COST_FORMS.find((other) => other.id === id);
  if (form === undefined) return err(`the form ${id} is not in the list of forms`);
  const names = [...form.terms.map((term) => term.constant), ...form.shapes.map((shape) => shape.id)];
  const [constants = {}, ...replicates] = rows.map((row: readonly number[]) => Object.fromEntries(names.map((name, index) => [name, row[index] ?? Number.NaN])));
  const growth = growthOf(form, to, constants);
  if (growth === undefined) return err(`the form ${id} has no growth at the largest rung`);
  const spread = replicates.flatMap((row) => growthOf(form, to, row) ?? []);
  return ok({ measure: measure.id, unit: measure.unit, form: id, constants, replicates, from, to, heldOut, growth: rangeOf(growth, spread) });
}

/** This function gives the cost of a law at a count of targets, with its interval, or undefined for no finite value. */
export function costAt(law: CostLaw, targets: number): CostRange | undefined {
  const form = COST_FORMS.find((other) => other.id === law.form);
  if (form === undefined) return undefined;
  const valueOf = (constants: Readonly<Record<string, number>>): number | undefined => {
    const found = formValues(form, [targets], constants);
    const value = found.tag === "err" ? undefined : found.value[0];
    return value === undefined || !Number.isFinite(value) ? undefined : value;
  };
  const value = valueOf(law.constants);
  return value === undefined ? undefined : rangeOf(value, law.replicates.flatMap((row) => valueOf(row) ?? []));
}

/**
 * This function gives the cost of a law at a count of targets, with an interval that also has the error of the law. The
 * interval of `costAt` comes from the rounds only. A count over the largest rung is an extrapolation, and a law has an error at
 * a rung that it did not see. So that error widens the interval there. A law with no interval gets one from its error. A
 * law with no known error gives two ends that are no number, and `verdictOf` gives no pass for them.
 */
export function costBeyond(law: CostLaw, targets: number): CostRange | undefined {
  const cost = costAt(law, targets);
  if (cost === undefined || (targets <= law.to && targets >= law.from)) return cost;
  return { value: cost.value, low: (cost.low ?? cost.value) * Math.max(0, 1 - law.heldOut), high: (cost.high ?? cost.value) * (1 + law.heldOut) };
}

/**
 * The error of one live heap. The flag of `HEAP_STEP` lets the heap grow by 10% between two collections. Thus the
 * largest live heap that a collection sees can be too small by that part.
 */
const HEAP_ERROR = 0.1;

/**
 * This function compares the growth of a law with the limit of `mostGrowth`. A size and a count have no noise, so their value
 * is an answer. A time or a memory peak with no interval can only be above the limit, or it gives no answer. The growth
 * of a live heap has the interval that `HEAP_ERROR` at one end of the rungs makes.
 */
export function growthVerdict(law: CostLaw): Verdict {
  const limit = mostGrowth(law.unit, law.from, law.to);
  if (law.measure.startsWith(HEAP_STEP)) {
    const error = Math.log(1 + HEAP_ERROR) / Math.log(law.to / law.from);
    const { value, low = value, high = value } = law.growth;
    return verdictOf({ value, low: low - error, high: high + error }, limit);
  }
  const verdict = verdictOf(law.growth, limit);
  const noisy = law.unit === "ms" || law.unit === "MiB";
  return verdict === "within" && noisy && law.growth.high === undefined ? "cannot decide" : verdict;
}

/** The laws of the lines of some rungs, and each problem that the gate gives. */
export interface CostLaws {
  readonly laws: readonly CostLaw[];
  /** The measures with no law, each with its reason. */
  readonly without: readonly { readonly measure: string; readonly reason: string }[];
  readonly problems: readonly string[];
}

/**
 * This function fits the law of each measure and starts the gate. The gate has five problems:
 *
 * - a rung of `goals` has no line, so a run that stopped does not pass,
 * - the count of targets of a rung is not near its goal, because two rungs of one size give no law,
 * - no measure has a law with `LEAST_RUNGS` goals or more, so a gate that compares nothing does not pass,
 * - a step has a fault at `MOST_GATED` targets or fewer,
 * - the growth of a law is above the limit of `mostGrowth`. With an interval, its low end is more than the limit. A growth
 *   whose interval holds the limit is no problem, and `lawTable` shows that the gate cannot decide it.
 *
 * `runs` is the count of runs of each bootstrap.
 */
export function costLaws(lines: readonly RungLine[], goals: readonly number[] = [], runs: number = LAW_RUNS): CostLaws {
  const laws: CostLaw[] = [];
  const without: { measure: string; reason: string }[] = [];
  const problems = goals.filter((goal) => !lines.some((line) => line.rung === goal)).map((goal) => `The rung ${goal.toLocaleString("en-US")} has no line.`);
  for (const goal of goals) {
    const targets = lines.find((line) => line.rung === goal && line.facts?.["targets"] !== undefined)?.facts?.["targets"];
    if (targets === undefined || Math.abs(targets / goal - 1) <= MOST_OFF_GOAL) continue;
    problems.push(`The rung ${goal.toLocaleString("en-US")} has ${targets.toLocaleString("en-US")} targets. The most difference is ${String(MOST_OFF_GOAL * 100)}%.`);
  }
  for (const measure of costMeasures(lines)) {
    for (const fault of measure.faults.filter(({ targets }) => targets < MOST_GATED * 1.1)) problems.push(`${measure.id}: a fault at ${fault.targets.toLocaleString("en-US")} targets: ${fault.reason}.`);
    const law = costLaw(measure, runs);
    if (law.tag === "err") {
      without.push({ measure: measure.id, reason: law.error });
      continue;
    }
    laws.push(law.value);
    const least = law.value.growth.low ?? law.value.growth.value;
    const limit = mostGrowth(measure.unit, law.value.from, law.value.to);
    if (growthVerdict(law.value) === "above") problems.push(`${measure.id}: the cost grows with the power ${least.toFixed(2)} of the targets or more. The limit is ${limit.toFixed(2)}.`);
  }
  if (laws.length === 0 && goals.length >= LEAST_RUNGS) problems.push(`No measure has a law, so the gate compared nothing. ${without[0]?.reason ?? "No rung has a line"}.`);
  return { laws, without, problems };
}

/** This function gives an amount of a measure in its unit. */
export function costText(unit: CostUnit, value: number): string {
  if (unit === "MiB") return `${Math.round(value).toLocaleString("en-US")} MiB`;
  return factText(unit === "ms" ? "Ms" : unit === "bytes" ? "Bytes" : "", value);
}

/** This function gives a range as text: the value, and the interval in brackets when the range has one. */
function rangeText(range: CostRange | undefined, text: (value: number) => string): string {
  if (range === undefined) return "";
  return range.low === undefined || range.high === undefined ? text(range.value) : `${text(range.value)} (${text(range.low)} to ${text(range.high)})`;
}

/**
 * This function gives the table of the laws in Markdown. A row has the form, the growth at the largest rung and the answer
 * of the gate. It also has the error at the unseen rungs and the cost at each count of `at`. A count outside the rungs of a law has the mark `*`.
 */
export function lawTable(result: CostLaws, at: readonly number[]): string {
  if (result.laws.length === 0) return `No measure has a law. ${result.without[0]?.reason ?? "No rung has a line"}.`;
  const head = `| Measure | Form | Growth | Gate | Error at an unseen rung | ${at.map((count) => `At ${count.toLocaleString("en-US")} targets`).join(" | ")} |`;
  const rule = `| --- | --- | --- | --- | --- | ${at.map(() => "---").join(" | ")} |`;
  const rows = result.laws.map((law) => {
    const costs = at.map((count) => `${rangeText(costBeyond(law, count), (value) => costText(law.unit, value))}${count < law.from || count > law.to ? " *" : ""}`);
    return `| ${law.measure} | ${law.form} | ${rangeText(law.growth, (value) => value.toFixed(2))} | ${growthVerdict(law)} | ${(law.heldOut * 100).toFixed(0)}% | ${costs.join(" | ")} |`;
  });
  const count = (verdict: Verdict): string => `${String(result.laws.filter((law) => growthVerdict(law) === verdict).length)} ${verdict}`;
  const others = result.without.map(({ measure, reason }) => `- ${measure}: ${reason}.`);
  return [
    head,
    rule,
    ...rows,
    "",
    `The gate of the growth: ${count("within")}, ${count("above")}, ${count("cannot decide")}.`,
    `The growth is at the largest rung: 1 is linear, and 2 is quadratic. The mark \`*\` shows a count outside the rungs of the law. Each interval has the level ${String(LAW_LEVEL)}. Outside the rungs, it also has the error of the law.`,
    ...(others.length === 0 ? [] : ["", "These measures have no law:", "", ...others]),
  ].join("\n");
}
