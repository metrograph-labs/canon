import type { RunsRead } from "@canon/gates";
import type { ClosedTarget } from "@mark1russell7/canon-ontology";
import { describe, expect, it } from "vitest";
import { skyOf } from "../scripts/sky-data.ts";
import { cometTails } from "./globe-data.ts";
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

describe("skyOf", () => {
  it("gives a cup for each closed target of the ledger and the comets of the runs, with no read of GitHub", () => {
    const runs = runsRead();
    const scene = { boxes: [{ id: "repository.acme.rigor", kind: "repository" }], stacks: {}, loose: [], bounds: { width: 1, height: 1 } } as unknown as Scene;
    const closed = ["target.find-copy.acme.rigor.one", "target.build-function.acme.rigor.two", "target.find-copy.nobody.x"].map((target) => ({ target }) as ClosedTarget);
    const sky = skyOf({ closed, scene, runs });
    expect(sky.tails).toEqual(cometTails(runs.runs, runs.readAt));
    expect(sky.tails).toHaveLength(2);
    expect(sky.cups).toEqual({ homes: { "repository.acme.rigor": 2 }, loose: 1 });
  });
});
