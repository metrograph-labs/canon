/**
 * The sky of the globe of the home page (roadmap C113): the cups of the closed targets and the comets of the runs. The
 * build reads them from GitHub with `GITHUB_TOKEN`, so the page reads nothing from GitHub. The module
 * `virtual:canon-sky` of `vite.config.ts` gives them to the page. This module uses the client of `@canon/gates`, which
 * uses Node.js. Thus it is in the folder `scripts/`, not in the source of the page.
 */
import { githubClient, type RunsRead } from "@canon/gates";
import { errorMessage } from "@mark1russell7/text";
import { cometTails, cupsOf, EMPTY_SKY, type Sky } from "../src/globe-data.ts";
import type { Canon } from "../src/model.ts";
import { closedOf, ownersOf, type PointKind, pointRulesOf, readPoints } from "../src/points.ts";
import type { Scene } from "../src/stack.ts";

/** The longest time of the search of the closed targets, in milliseconds. */
const SEARCH_MS = 60_000;

/**
 * This function gives a reader of the search of GitHub. The reader gives the parsed body of the answer to a URL of the
 * REST API. It throws when GitHub refuses the read.
 */
function searchReader(token: string, signal: AbortSignal): (url: string) => Promise<unknown> {
  const client = githubClient(token, "canon-site");
  return async (url) => {
    const { pathname, searchParams } = new URL(url);
    const answer = await client.request({ method: "GET", path: pathname, query: Object.fromEntries(searchParams) }, signal);
    if (answer.status !== 200) throw new Error(`GitHub gave the status ${String(answer.status)} to the search of the closed targets.`);
    return answer.body;
  };
}

/** The inputs of the sky: the model and the scene of the map, the target kinds and the read of the runs. */
export interface SkyInputs {
  readonly canon: Canon;
  readonly scene: Scene;
  readonly kinds: readonly PointKind[];
  readonly runs: RunsRead;
}

/**
 * This function reads the sky of the globe. With no token, or when GitHub refuses the search, the sky has no cups and a
 * note. The comets come from the read of the runs, which the build also writes into `runs.json`.
 */
export async function readSky(env: Readonly<Record<string, string | undefined>>, inputs: SkyInputs): Promise<Sky> {
  const tails = cometTails(inputs.runs.runs, inputs.runs.readAt);
  const token = env["GITHUB_TOKEN"] ?? "";
  if (token === "") return { ...EMPTY_SKY, tails, note: "The build had no token of GitHub, so it read no closed targets." };
  try {
    const rules = pointRulesOf(inputs.canon, inputs.kinds);
    const read = await readPoints(ownersOf(rules.repositories), searchReader(token, AbortSignal.timeout(SEARCH_MS)));
    const closed = closedOf(read, rules).targets.map((target) => target.target);
    return { cups: cupsOf(closed, inputs.scene), tails };
  } catch (error) {
    return { ...EMPTY_SKY, tails, note: `The read of the closed targets failed: ${errorMessage(error)}` };
  }
}
