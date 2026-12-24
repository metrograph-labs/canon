import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createPrinter } from "@mark1russell7/text/print";
import { afterAll, describe, expect, it } from "vitest";
import { checkOntology } from "./check.ts";
import { type CliOptions, findRoot, runCli } from "./cli.ts";
import { countRecord, countTargets, latestCount, nextGoal, sameCounts, SUPPLY_GOALS } from "./count.ts";
import { GRAMMAR_FILE, ONTOLOGY_FOLDER, pathOfId, RECORD_SCHEMA_FILE } from "./ids.ts";
import { readOntology } from "./load.ts";
import { type Gap, type Size, type TargetRecord, targetsOf } from "./targets.ts";
import { kindStatesOf, type TrialState } from "./trials.ts";
import type { EntityRecord, Ontology } from "./types.ts";
import { recordText } from "./write.ts";

function target(name: string, gap: Gap, size: Size, claimable: boolean): TargetRecord {
  return {
    id: `target.${gap}.acme.${name}`,
    kind: "target",
    attrs: { title: name, gap, home: "metrograph-labs/canon", size, claimable, acceptance: { text: "It is done.", checks: ["The check passes."] }, why: "The map tells it." },
  };
}

/** This function gives the state of each target kind of the map, as the command does. */
function statesOf(ontology: Ontology): ReadonlyMap<string, TrialState> {
  return kindStatesOf(ontology.records.map(({ record }) => record));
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
      byKind: [],
    });
  });

  it("counts the targets of each target kind with its state, also a kind with no target", () => {
    const ofKind = (name: string, kind: string, claimable: boolean): TargetRecord => {
      const one = target(name, "kind", "S", claimable);
      return { ...one, attrs: { ...one.attrs, target_kind: kind } };
    };
    const kinds = new Map([
      ["target-kind.b.sizes", "trial"],
      ["target-kind.a.entries", "live"],
      ["target-kind.c.none", "refused"],
    ] as const);
    const counts = countTargets([...list, ofKind("x", "target-kind.a.entries", true), ofKind("y", "target-kind.b.sizes", false), ofKind("z", "target-kind.b.sizes", true)], kinds);
    expect(counts.byKind).toEqual([
      { kind: "target-kind.a.entries", state: "live", total: 1, claimable: 1 },
      { kind: "target-kind.b.sizes", state: "trial", total: 2, claimable: 1 },
      { kind: "target-kind.c.none", state: "refused", total: 0, claimable: 0 },
    ]);
    const record = countRecord(counts, { date: "2026-12-04" });
    expect(record.attrs["by_kind"]).toHaveLength(3);
    expect(sameCounts(JSON.parse(recordText(record)) as EntityRecord, counts)).toBe(true);
    expect(countRecord(countTargets(list), { date: "2026-12-04" }).attrs).not.toHaveProperty("by_kind");
  });

  it("gives the same JSON for the same targets in another order", () => {
    expect(JSON.stringify(countTargets([...list].reverse()))).toBe(JSON.stringify(countTargets(list)));
  });

  it("gives zero counts and no groups for no targets", () => {
    expect(countTargets([])).toEqual({ total: 0, claimable: 0, byGap: {}, bySize: {}, byKind: [] });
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

describe("the count record", () => {
  const counts = countTargets([target("a", "test-gate", "S", true), target("b", "find-copy", "XS", false)]);
  const record = countRecord(counts, { date: "2026-12-04", baseCommit: "a".repeat(40) });

  it("has the id of its date, and the counts as attributes", () => {
    expect(record).toEqual({
      id: "count.2026-12-04",
      kind: "count",
      attrs: {
        date: "2026-12-04",
        base_commit: "a".repeat(40),
        total: 2,
        claimable: 1,
        by_gap: [
          { gap: "find-copy", total: 1, claimable: 0 },
          { gap: "test-gate", total: 1, claimable: 1 },
        ],
        by_size: [
          { size: "XS", total: 1, claimable: 0 },
          { size: "S", total: 1, claimable: 1 },
        ],
      },
    });
    expect(countRecord(counts, { date: "2026-12-04" }).attrs).not.toHaveProperty("base_commit");
  });

  it("has the same counts after a read of its file, also with other keys in another order", () => {
    const read = JSON.parse(recordText(record)) as EntityRecord;
    const reordered: EntityRecord = { ...read, attrs: { ...read.attrs, by_gap: [{ claimable: 1, total: 1, gap: "test-gate" }, { gap: "find-copy", claimable: 0, total: 1 }] } };
    const twice: EntityRecord = { ...read, attrs: { ...read.attrs, by_gap: [{ gap: "find-copy", total: 1, claimable: 0 }, { gap: "find-copy", total: 1, claimable: 1 }] } };
    expect(sameCounts(read, counts)).toBe(true);
    expect(sameCounts(reordered, counts)).toBe(true);
    expect(sameCounts(countRecord(counts, { date: "2026-12-09" }), counts)).toBe(true);
    expect(sameCounts(record, countTargets([target("a", "test-gate", "S", true)]))).toBe(false);
    expect(sameCounts({ ...record, attrs: { date: "2026-12-04" } }, counts)).toBe(false);
    expect(sameCounts(twice, counts)).toBe(false);
  });

  it("gives the count record with the latest date", () => {
    const at = (date: string): EntityRecord => countRecord(counts, { date });
    expect(latestCount([at("2026-12-02"), at("2026-12-10"), target("a", "test-gate", "S", true), at("2026-12-09")])?.id).toBe("count.2026-12-10");
    expect(latestCount([target("a", "test-gate", "S", true)])).toBeUndefined();
  });
});

describe("runCli count", () => {
  const root = findRoot(import.meta.dirname) ?? ".";

  async function run(args: readonly string[], options: CliOptions = {}, cwd = root): Promise<{ code: number; out: string }> {
    let out = "";
    const sink = { write: (text: string) => (out += text) };
    const code = await runCli(args, createPrinter({ out: sink, err: sink }), cwd, options);
    return { code, out };
  }

  it("gives the count as JSON, equal to countTargets of the target query", async () => {
    const { code, out } = await run(["count", "--json"]);
    expect(code).toBe(0);
    const ontology = readOntology(root);
    expect(JSON.parse(out)).toEqual(countTargets(targetsOf(ontology), statesOf(ontology)));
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

  describe("--write", () => {
    const copy = mkdtempSync(join(tmpdir(), "canon-count-"));
    for (const file of [GRAMMAR_FILE, RECORD_SCHEMA_FILE]) {
      mkdirSync(dirname(join(copy, file)), { recursive: true });
      cpSync(join(root, file), join(copy, file));
    }
    cpSync(join(root, ONTOLOGY_FOLDER), join(copy, ONTOLOGY_FOLDER), { recursive: true });
    // The daily import adds a count record each day. The tests write their own counts, so the copy keeps no real count.
    rmSync(join(copy, ONTOLOGY_FOLDER, "count"), { recursive: true, force: true });
    afterAll(() => rmSync(copy, { recursive: true, force: true }));
    const day = (date: string): CliOptions => ({ now: () => Date.parse(`${date}T07:40:00Z`) });
    const commit = "b".repeat(40);
    const file = (date: string): string => join(copy, pathOfId(`count.${date}`));

    it("writes the count of the day when the latest count differs, and then no file while the counts stay the same", async () => {
      const old = countRecord({ total: 0, claimable: 0, byGap: {}, bySize: {}, byKind: [] }, { date: "2026-12-01" });
      mkdirSync(dirname(file("2026-12-01")), { recursive: true });
      writeFileSync(file("2026-12-01"), recordText(old));

      const first = await run(["count", "--write", "--commit", commit, "--root", copy], day("2026-12-04"));
      const ontology = readOntology(copy);
      const counts = countTargets(targetsOf(ontology), statesOf(ontology));
      expect(first.code).toBe(0);
      expect(first.out).toContain(`write ${pathOfId("count.2026-12-04")}`);
      expect(readFileSync(file("2026-12-04"), "utf8")).toBe(recordText(countRecord(counts, { date: "2026-12-04", baseCommit: commit })));
      expect(checkOntology(readOntology(copy))).toEqual([]);

      const next = await run(["count", "--write", "--root", copy], day("2026-12-05"));
      expect(next.code).toBe(0);
      expect(next.out).toContain("The counts agree with count.2026-12-04, so the command writes no file.");
      expect(existsSync(file("2026-12-05"))).toBe(false);
    });

    it("refuses a date before the latest count, and a commit that is not a SHA", async () => {
      expect((await run(["count", "--write", "--root", copy], day("2026-12-03"))).code).toBe(1);
      expect((await run(["count", "--write", "--commit", "main", "--root", copy], day("2026-12-06"))).code).toBe(2);
      expect(existsSync(file("2026-12-06"))).toBe(false);
    });
  });
});
