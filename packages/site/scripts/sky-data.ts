/**
 * The sky of the globe of the home page (roadmap C113): the cups of the closed targets and the comets of the runs. The
 * cups come from the ledger of the closed targets (roadmap C75), and the comets from the read of the runs of the build.
 * The module `virtual:canon-sky` of `vite.config.ts` gives them to the page. The runs come from `@canon/gates`, which uses
 * Node.js. Thus this module is in the folder `scripts/`, not in the source of the page.
 */
import type { RunsRead } from "@canon/gates";
import type { ClosedTarget } from "@mark1russell7/canon-ontology";
import { cometTails, cupsOf, type Sky } from "../src/globe-data.ts";
import type { Scene } from "../src/stack.ts";

/** The inputs of the sky: the closed targets that count, the scene of the map and the read of the runs. */
export interface SkyInputs {
  readonly closed: readonly ClosedTarget[];
  readonly scene: Scene;
  readonly runs: RunsRead;
}

/** This function gives the sky of the globe: one cup for each closed target, and one comet for each of the newest runs. */
export function skyOf(inputs: SkyInputs): Sky {
  return { cups: cupsOf(inputs.closed.map((one) => one.target), inputs.scene), tails: cometTails(inputs.runs.runs, inputs.runs.readAt) };
}
