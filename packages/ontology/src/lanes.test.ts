import { rmSync } from "node:fs";
import { createPrinter } from "@mark1russell7/text/print";
import { afterAll, describe, expect, it } from "vitest";
import { findRoot, runCli } from "./cli.ts";
import { smallOntology } from "./fixtures/small-ontology.ts";
import { pathOfId } from "./ids.ts";
import { CHECK_GUARDS, guardsOfChange, type LaneChange, laneVerdict, laneVerdicts } from "./lanes.ts";
import { CORE_SPACE_ID, type Guard, GUARDS, isAtLeastAsStrict, type MergeRule, spaceOf } from "./spaces.ts";
import type { EntityRecord } from "./types.ts";

const small = smallOntology(findRoot(import.meta.dirname) ?? ".", "canon-lanes");
afterAll(() => rmSync(small, { recursive: true, force: true }));

function space(name: string, merge: MergeRule, guards: readonly Guard[]): EntityRecord {
  return { id: `space.${name}`, kind: "space", attrs: { title: name, summary: `The space ${name}.`, merge, guards } };
}

/** Each set of the first three guards of a check. The tests read each case, so they need no random input. */
const SETS: readonly (readonly Guard[])[] = Array.from({ length: 8 }, (_, bits) => CHECK_GUARDS.slice(0, 3).filter((_guard, at) => ((bits >> at) & 1) === 1));
const RULES: readonly MergeRule[] = ["open", "checks", "review"];
const CHANGES: readonly LaneChange[] = SETS.flatMap((passed) => [false, true].flatMap((pullRequest) => [0, 1].map((approvals) => ({ passed, pullRequest, approvals }))));

describe("laneVerdict", () => {
  it("merges a change that has each guard of the space, and names each guard that it does not have", () => {
    const strict = { id: "space.strict", merge: "review", guards: ["ci", "speed", "pull-request", "review"] } as const;
    expect(laneVerdict(strict, { passed: ["ci", "speed"], pullRequest: true, approvals: 1 })).toEqual({ space: "space.strict", merge: "review", merges: true, missing: [] });
    expect(laneVerdict(strict, { passed: ["ci"], pullRequest: true, approvals: 0 })).toMatchObject({ merges: false, missing: ["speed", "review"] });
  });

  it("counts an approval only on a pull request, and takes no merge guard from the list of the checks", () => {
    expect(guardsOfChange({ passed: [], pullRequest: false, approvals: 3 })).toEqual([]);
    expect(guardsOfChange({ passed: ["review", "pull-request", "ci"], pullRequest: false, approvals: 0 })).toEqual(["ci"]);
    expect([...CHECK_GUARDS, ...guardsOfChange({ passed: [], pullRequest: true, approvals: 1 })]).toEqual([...GUARDS]);
  });

  it("merges a change in each space that is less strict than a space where it merges", () => {
    const spaces = RULES.flatMap((merge) => SETS.map((guards, at) => spaceOf(space(`${merge}-${String(at)}`, merge, guards)))).filter((one) => one !== undefined);
    expect(spaces).toHaveLength(24);
    let compared = 0;
    const wrong: string[] = [];
    for (const change of CHANGES) {
      for (const strict of spaces.filter((one) => laneVerdict(one, change).merges)) {
        for (const loose of spaces.filter((one) => isAtLeastAsStrict(strict, one))) {
          compared++;
          if (!laneVerdict(loose, change).merges) wrong.push(`${strict.id} ${loose.id}`);
        }
      }
    }
    expect(compared).toBeGreaterThan(500);
    expect(wrong).toEqual([]);
  });
});

describe("laneVerdicts", () => {
  it("gives each lane, a stricter lane before each less strict lane", () => {
    const records = [space("open", "open", []), space("strict", "review", ["ci"]), space("mid", "checks", ["ci"])].map((record) => ({ path: pathOfId(record.id), record }));
    const verdicts = laneVerdicts({ records }, { passed: ["ci"], pullRequest: true, approvals: 0 });
    expect(verdicts.map((lane) => [lane.space, lane.merges])).toEqual([["space.strict", false], ["space.mid", true], ["space.open", true]]);
  });

  it("shows the lanes in the command line", async () => {
    let out = "";
    const sink = { write: (text: string) => (out += text) };
    const run = async (...args: readonly string[]): Promise<number> => {
      out = "";
      return runCli(["spaces", "--lanes", ...args], createPrinter({ out: sink, err: sink }), small);
    };
    expect(await run("--json", "--pull-request", "--passed", CHECK_GUARDS.join(","))).toBe(0);
    expect(JSON.parse(out)).toContainEqual({ space: CORE_SPACE_ID, merge: "checks", merges: true, missing: [] });
    expect(await run("--passed", "ci")).toBe(0);
    expect(out).toMatch(/no\s.*space\.core.*pull-request/);
    expect(await run("--passed", "ci,review")).toBe(2);
    expect(await run("--passed")).toBe(2);
    expect(await run("--approvals", "many")).toBe(2);
  });
});
