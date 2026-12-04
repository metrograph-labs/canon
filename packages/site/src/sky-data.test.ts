import type { RunsRead } from "@canon/gates";
import { describe, expect, it } from "vitest";
import { readSky } from "../scripts/sky-data.ts";
import { cometTails } from "./globe-data.ts";
import { canonOf } from "./model.ts";
import type { Scene } from "./stack.ts";

const HOUR = 60 * 60 * 1000;

/** This function gives a read of the runs with one closed run and one open run. Each other field of a run is empty. */
function runsRead(): RunsRead {
  const run = { traceId: "0".repeat(32), number: 1, title: "", url: "", author: "a", bot: false, headRef: "", baseRef: "", targets: [], roadmap: [], checksComplete: true, spans: [] };
  return {
    repository: "example-org/home",
    readAt: 10 * HOUR,
    complete: true,
    runs: [
      { ...run, result: "merged", start: HOUR, end: 3 * HOUR },
      { ...run, number: 2, result: "open", start: 8 * HOUR },
    ] as unknown as RunsRead["runs"],
  };
}

describe("readSky", () => {
  it("gives the comets of the runs and no cups, with a note, when the build has no token of GitHub", async () => {
    const runs = runsRead();
    const scene = { boxes: [], stacks: {}, loose: [], bounds: { width: 1, height: 1 } } as unknown as Scene;
    const sky = await readSky({}, { canon: canonOf([]), scene, kinds: [], runs });
    expect(sky.tails).toEqual(cometTails(runs.runs, runs.readAt));
    expect(sky.tails).toHaveLength(2);
    expect(sky.cups).toEqual({ homes: {}, loose: 0 });
    expect(sky.note).toMatch(/no token/);
  });
});
