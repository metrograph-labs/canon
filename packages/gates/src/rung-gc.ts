// The `git gc` of a rung (roadmap C115). It ran one time at each rung, so its law had no interval and one slow computer
// looked like growth. The driver now measures it in rounds, and git itself tells the time of each part of its work.
import { type CpuInfo, cpus } from "node:os";
import { isMeasure } from "./rung-limits.ts";
import type { RungLine } from "./rungs.ts";

/** The least count of rounds of `git gc` at each rung. Four rungs then have enough points for an interval, and one slow round does not decide. */
export const LEAST_GC_ROUNDS = 3;

/** This function gives the count of rounds of `git gc` for a run with `rounds` rounds of the reads. */
export function gcRounds(rounds: number): number {
  return Math.max(LEAST_GC_ROUNDS, rounds);
}

/** The steps of one round of git. Each `git gc` packs the objects that the `git add` of its own round wrote. */
const ROUND_STEPS = ["git add", "git gc"] as const;

/**
 * This function gives a problem for each rung with a measure of `git gc` and fewer measured rounds than `LEAST_GC_ROUNDS`.
 * Each round also needs its own `git add`. In one run of CI, git removed the objects of two new copies up to six times
 * faster than the older objects of the repository. A round that did not start and a round with a fault are no measure. A rung with no measure gives the
 * law no point, so it has no problem here. Its lines have the reason.
 */
export function gcProblems(lines: readonly RungLine[]): readonly string[] {
  const rungs = Map.groupBy(lines.filter(isMeasure), (line) => line.rung);
  return [...rungs].filter(([, ofRung]) => ofRung.some((line) => line.step === "git gc")).flatMap(([rung, ofRung]) =>
    ROUND_STEPS.flatMap((step) => {
      const rounds = ofRung.filter((line) => line.step === step).length;
      return rounds < LEAST_GC_ROUNDS ? [`The rung ${rung.toLocaleString("en-US")} has too few measured rounds of \`${step}\`: ${String(rounds)} of ${String(LEAST_GC_ROUNDS)}.`] : [];
    }),
  );
}

/** The variable that makes git write its events to a file, one JSON object for each line. The value is an absolute path. */
export const GC_TRACE = "GIT_TRACE2_EVENT";

/** The parts of one `git gc`, in milliseconds. A part that the trace does not have is not in the object. */
export interface GcParts {
  /** The read of each object and the search for deltas. */
  readonly prepareMs?: number;
  /** The write of the pack. */
  readonly writeMs?: number;
  /** The time of `git repack` outside its child processes. That is the removal of the loose objects that are in the pack. */
  readonly removeMs?: number;
}

/** The fields of an event of git that the parts read. */
interface GitEvent {
  readonly event?: unknown;
  readonly sid?: unknown;
  readonly name?: unknown;
  readonly category?: unknown;
  readonly label?: unknown;
  readonly t_rel?: unknown;
  readonly t_abs?: unknown;
}

/** This function reads one line of a trace. A line that is no JSON object gives an event with no field. */
function eventOf(row: string): GitEvent {
  try {
    const value: unknown = JSON.parse(row);
    return typeof value === "object" && value !== null ? value : {};
  } catch {
    return {};
  }
}

/** The regions of `git pack-objects` that are a part of `git gc`. */
const REGIONS: Readonly<Record<string, "prepareMs" | "writeMs">> = { "prepare-pack": "prepareMs", "write-pack-file": "writeMs" };

/**
 * This function gives the parts of a `git gc` from the text of its trace. Git can write more than one pack, so the parts
 * add up over the packs. The format of the trace is `trace2` of git, and its times are in seconds.
 */
export function gcParts(trace: string): GcParts {
  const parts: { prepareMs?: number; writeMs?: number; removeMs?: number } = {};
  const add = (part: keyof GcParts, seconds: number): void => {
    parts[part] = (parts[part] ?? 0) + seconds * 1000;
  };
  const events = trace.split("\n").map(eventOf);
  const repacks = new Set(events.flatMap((event) => (event.event === "cmd_name" && event.name === "repack" ? [event.sid] : [])));
  for (const event of events) {
    if (event.event === "region_leave" && event.category === "pack-objects" && typeof event.label === "string" && typeof event.t_rel === "number") {
      const part = REGIONS[event.label];
      if (part !== undefined) add(part, event.t_rel);
    }
    if (!repacks.has(event.sid)) continue;
    if (event.event === "exit" && typeof event.t_abs === "number") add("removeMs", event.t_abs);
    if (event.event === "child_exit" && typeof event.t_rel === "number") add("removeMs", -event.t_rel);
  }
  return parts;
}

/**
 * This function gives the time that all processors of the computer worked, in milliseconds, from the start of the
 * computer. A step whose difference is much less than its time waits for the disk.
 */
export function busyMs(processors: readonly CpuInfo[] = cpus()): number {
  return processors.reduce((sum, { times }) => sum + times.user + times.nice + times.sys + times.irq, 0);
}
