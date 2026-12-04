import { createPrinter } from "@mark1russell7/text/print";
import { describe, expect, it } from "vitest";
import { findRoot, runCli } from "./cli.ts";
import { countTargets, nextGoal, SUPPLY_GOALS } from "./count.ts";
import { readOntology } from "./load.ts";
import { type Gap, type Size, type TargetRecord, targetsOf } from "./targets.ts";

function target(name: string, gap: Gap, size: Size, claimable: boolean): TargetRecord {
  return {
    id: `target.${gap}.acme.${name}`,
    kind: "target",
    attrs: { title: name, gap, home: "metrograph-labs/canon", size, claimable, acceptance: { text: "It is done.", checks: ["The check passes."] }, why: "The map tells it." },
  };
}

describe("countTargets", () => {
  const list = [
    target("a", "test-gate", "S", true),
    target("b", "find-copy", "XS", true),
    target("c", "test-gate", "M", false),
    target("d", "find-copy", "S", true),
    target("e", "build-function", "S", false),
  ];

  it("counts all targets and the claimable targets, in total, by gap and by size", () => {
    expect(countTargets(list)).toEqual({
      total: 5,
      claimable: 3,
      byGap: { "build-function": { total: 1, claimable: 0 }, "find-copy": { total: 2, claimable: 2 }, "test-gate": { total: 2, claimable: 1 } },
      bySize: { XS: { total: 1, claimable: 1 }, S: { total: 3, claimable: 2 }, M: { total: 1, claimable: 0 } },
    });
  });

  it("gives the same JSON for the same targets in another order", () => {
    expect(JSON.stringify(countTargets([...list].reverse()))).toBe(JSON.stringify(countTargets(list)));
  });

  it("gives zero counts and no groups for no targets", () => {
    expect(countTargets([])).toEqual({ total: 0, claimable: 0, byGap: {}, bySize: {} });
  });

  it("agrees with the targets of the repository: the groups add up to the totals", () => {
    const targets = targetsOf(readOntology(findRoot(import.meta.dirname) ?? "."));
    const counts = countTargets(targets);
    const groups = Object.values(counts.byGap);
    expect(counts.total).toBe(targets.length);
    expect(counts.claimable).toBe(targets.filter((one) => one.attrs.claimable).length);
    expect(groups.reduce((sum, group) => sum + (group?.total ?? 0), 0)).toBe(counts.total);
    expect(groups.reduce((sum, group) => sum + (group?.claimable ?? 0), 0)).toBe(counts.claimable);
  });
});

describe("nextGoal", () => {
  it("gives the first goal that the count has not reached", () => {
    expect(SUPPLY_GOALS).toEqual([100_000, 1_000_000]);
    expect(nextGoal(0)).toBe(100_000);
    expect(nextGoal(99_999)).toBe(100_000);
    expect(nextGoal(100_000)).toBe(1_000_000);
    expect(nextGoal(1_000_000)).toBeUndefined();
  });
});

describe("runCli count", () => {
  const root = findRoot(import.meta.dirname) ?? ".";

  async function run(args: readonly string[]): Promise<{ code: number; out: string }> {
    let out = "";
    const sink = { write: (text: string) => (out += text) };
    const code = await runCli(args, createPrinter({ out: sink, err: sink }), root);
    return { code, out };
  }

  it("gives the count as JSON, equal to countTargets of the target query", async () => {
    const { code, out } = await run(["count", "--json"]);
    expect(code).toBe(0);
    expect(JSON.parse(out)).toEqual(countTargets(targetsOf(readOntology(root))));
  });

  it("shows a table by gap and the next goal", async () => {
    const { code, out } = await run(["count"]);
    const { claimable, total } = countTargets(targetsOf(readOntology(root)));
    const number = (value: number): string => value.toLocaleString("en-US");
    const goal = nextGoal(claimable);
    expect(code).toBe(0);
    expect(out).toMatch(/gap\s+claimable\s+targets/);
    expect(out).toContain(`${number(claimable)} of ${number(total)} targets are claimable.`);
    expect(out).toContain(goal === undefined ? "Each goal is reached." : `The next goal is ${number(goal)} claimable targets: ${number(goal - claimable)} more.`);
  });
});
