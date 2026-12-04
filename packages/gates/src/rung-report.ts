// The report of one step of a rung (roadmap C115). A step starts with `node --import` of this file. At its exit, the
// file that RUNG_REPORT names gets one JSON line: the time and the memory peak of the process, and the facts of the step.
// A step that prints much keeps its output apart from this line.
import { writeFileSync } from "node:fs";
import { peakRss, processMemory } from "@mark1russell7/rigor-bench/fresh";

const facts: Record<string, number> = {};

/** This function adds facts to the report of the step: counts, sizes in bytes and times of its parts. */
export function rungFacts(more: Readonly<Record<string, number>>): void {
  Object.assign(facts, more);
}

const file = process.env["RUNG_REPORT"];
if (file !== undefined && file !== "") {
  process.on("exit", (code) => {
    writeFileSync(file, `${JSON.stringify({ ms: performance.now(), peakRss: peakRss(), memory: processMemory(), exit: code, facts })}\n`);
  });
}
