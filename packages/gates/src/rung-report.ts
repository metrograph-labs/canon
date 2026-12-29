// The report of one step of a rung (roadmap C115). A step starts with `node --import` of this file. At its exit, the
// file that RUNG_REPORT names gets one JSON line: the time and the memory peak of the process, and the facts of the step.
// A step that prints much keeps its output apart from this line.
//
// The memory peak is much more than the need of a step, because V8 frees its memory late while the heap has room. A step that
// starts with `HEAP_FLAG` does a full collection each time its heap grows by 10%. Its report has the live heap: the most
// memory that was in use directly after such a collection.
import { writeFileSync } from "node:fs";
import { GCProfiler } from "node:v8";
import { peakRss, processMemory } from "@mark1russell7/rigor-bench/fresh";

/** The flag of V8 for a step that measures its live heap. The step is slower with it, so its time is no measure. */
export const HEAP_FLAG = "--heap-growing-percent=10";

const facts: Record<string, number> = {};

/** This function adds facts to the report of the step: counts, sizes in bytes and times of its parts. */
export function rungFacts(more: Readonly<Record<string, number>>): void {
  Object.assign(facts, more);
}

const file = process.env["RUNG_REPORT"];
if (file !== undefined && file !== "") {
  const profiler = process.execArgv.includes(HEAP_FLAG) ? new GCProfiler() : undefined;
  profiler?.start();
  process.on("exit", (code) => {
    const live = (profiler?.stop().statistics ?? []).filter(({ gcType }) => gcType === "MarkSweepCompact").map(({ afterGC }) => afterGC.heapStatistics.usedHeapSize);
    if (live.length > 0) rungFacts({ liveHeapBytes: Math.max(...live) });
    writeFileSync(file, `${JSON.stringify({ ms: performance.now(), peakRss: peakRss(), memory: processMemory(), exit: code, facts })}\n`);
  });
}
