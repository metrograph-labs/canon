// The answer of the rungs to one question (roadmap C115): how many targets can the live kinds give? `LIVE_COUNT_LIMIT`
// goes up only to a count at which each reader of the ontology holds. A law is not enough here: this answer uses the
// measures of a rung only. A person changes the limit, and the text of this module tells the count and the reason.
import { median } from "@mark1russell7/rigor-statistics";
import { costText } from "./rung-laws.ts";
import { STANDARD_RUNNER } from "./rung-limits.ts";
import { type RungLine, targetsOfRung } from "./rungs.ts";

const MINUTE = 60_000;

/** The limits of a reader of the ontology. They are smaller than the limits of a run of the rungs. */
export interface LiveLimits {
  /** The longest time of one read, in milliseconds. */
  readonly readMs: number;
  /** The longest time of the build of the site, in milliseconds. */
  readonly buildMs: number;
  /** The largest memory peak of a step, in MiB. */
  readonly peakMiB: number;
  /** The largest site, in bytes. */
  readonly siteBytes: number;
}

/**
 * The limits of a reader with the default settings. An MCP client stops a call after 60 seconds by default. GitHub Pages
 * stops a deployment after 10 minutes, so the build has the same time. V8 gives a heap of approximately 4 GiB with no flag.
 */
export const LIVE_LIMITS: LiveLimits = { readMs: MINUTE, buildMs: 10 * MINUTE, peakMiB: 4096, siteBytes: STANDARD_RUNNER.siteBytes };

/** The step of the build of the site. */
const BUILD = "site build";

/** The steps that a reader of the ontology waits for. A rung with no measure of one of them gives no answer for it. */
export const LIVE_STEPS: readonly string[] = ["check", "targets --check", "targets --json", "count --json", "results --json", "index", "engine", "board", "mcp", "git status", "git clone --depth 1", BUILD, "index --check"];

/** The answer of one rung. */
export interface LiveRung {
  /** The goal count of targets of the rung. */
  readonly rung: number;
  /** The measured count of targets. */
  readonly targets: number;
  /** The reasons that a reader does not hold at this rung. An empty list tells that each reader holds. */
  readonly stops: readonly string[];
  /** The measures that the rung does not have. A rung with a missing measure does not hold. */
  readonly missing: readonly string[];
}

/** This function gives the answer of one rung from its lines. */
export function liveRung(lines: readonly RungLine[], rung: number, limits: LiveLimits = LIVE_LIMITS): LiveRung {
  const own = lines.filter((line) => line.rung === rung);
  const stops: string[] = [];
  const missing: string[] = [];
  for (const step of LIVE_STEPS) {
    const rounds = own.filter((line) => line.step === step && line.round > 0);
    const fault = rounds.find((line) => line.fault !== undefined || (line.exit !== undefined && line.exit !== 0));
    if (fault !== undefined) {
      stops.push(`\`${step}\` has a fault: ${fault.fault ?? `exit ${String(fault.exit)}`}`);
      continue;
    }
    const walls = rounds.flatMap((line) => (line.wallMs === undefined ? [] : [line.wallMs]));
    if (walls.length === 0) {
      missing.push(step);
      continue;
    }
    const wall = median(walls);
    const most = step === BUILD ? limits.buildMs : limits.readMs;
    if (wall > most) stops.push(`\`${step}\` takes ${costText("ms", wall)}, and the limit is ${costText("ms", most)}`);
    const peak = Math.max(0, ...rounds.map((line) => line.peakMiB ?? 0));
    if (peak > limits.peakMiB) stops.push(`\`${step}\` uses ${costText("MiB", peak)}, and the limit is ${costText("MiB", limits.peakMiB)}`);
  }
  const site = own.find((line) => line.step === "payload")?.facts?.["distBytes"];
  if (site === undefined) missing.push("the size of the site");
  else if (site > limits.siteBytes) stops.push(`the site has ${costText("bytes", site)}, and GitHub Pages accepts ${costText("bytes", limits.siteBytes)}`);
  const pages = own.filter((line) => line.step === "page");
  const pageFault = pages.find((line) => line.fault !== undefined)?.fault;
  const errors = pages.reduce((sum, line) => sum + (line.facts?.["errorRounds"] ?? 0), 0);
  if (pageFault !== undefined) stops.push(`the page has a fault: ${pageFault}`);
  else if (pages.length === 0) missing.push("the page");
  else if (errors > 0) stops.push(`the page has an error in ${String(errors)} rounds`);
  return { rung, targets: targetsOfRung(lines, rung), stops, missing };
}

/** The answer of a run of the rungs. */
export interface LiveAnswer {
  /** The rungs, from the smallest to the largest. */
  readonly rungs: readonly LiveRung[];
  /** The largest count that holds, or undefined when the smallest rung does not hold. */
  readonly holds: number | undefined;
}

/**
 * This function gives the largest count of targets that the rungs hold. Each smaller rung must also hold. The count is
 * not more than the goal of the rung and not more than its measured count, so no answer goes past a measure.
 */
export function liveAnswer(lines: readonly RungLine[], limits: LiveLimits = LIVE_LIMITS): LiveAnswer {
  const goals = [...new Set(lines.map((line) => line.rung))].sort((a, b) => a - b);
  const rungs = goals.map((goal) => liveRung(lines, goal, limits));
  let holds: number | undefined;
  for (const rung of rungs) {
    if (rung.stops.length > 0 || rung.missing.length > 0) break;
    holds = Math.min(rung.rung, rung.targets);
  }
  return { rungs, holds };
}

/** This function gives the answer in Markdown, against the limit `current` of the live targets at this time. */
export function liveText(answer: LiveAnswer, current: number): string {
  const count = (value: number): string => value.toLocaleString("en-US");
  const { holds, rungs } = answer;
  const largest = rungs[rungs.length - 1];
  if (largest === undefined) return "No rung has a line.";
  const now = `\`LIVE_COUNT_LIMIT\` is ${count(current)}`;
  const first =
    holds !== undefined && holds > current
      ? `${now}, and it can go up to ${count(holds)}: each reader holds at that rung.`
      : holds === undefined || (holds < current && rungs.some((rung) => rung.targets <= current && rung.stops.length > 0))
        ? `${now}, and the rungs do not hold it.`
        : `${now}, and no measure of this run lets it go up.`;
  const rows = rungs.map((rung) => {
    const reasons = [...rung.stops, ...(rung.missing.length === 0 ? [] : [`no measure of ${rung.missing.join(", ")}`])];
    const read = rung.stops.length > 0 ? "stops" : rung.missing.length > 0 ? "no answer" : "holds";
    return `| ${count(rung.targets)} | ${read} | ${reasons.join("; ").replaceAll("|", "\\|").replaceAll("\n", " ")} |`;
  });
  return [first, "", "| Targets | Read | Reason |", "| --- | --- | --- |", ...rows].join("\n");
}
