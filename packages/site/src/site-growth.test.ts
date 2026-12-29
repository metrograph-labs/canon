/**
 * The growth of the build of the site and of its files (roadmap C115), on the synthetic ontology of the rungs. The tests
 * count steps and characters, and not a time, so each computer gives the same numbers.
 */
import { describe, expect, it } from "vitest";
import { canonOf, type Detail, detailOf, graphInput, rowOf } from "./model.ts";
import { BOXES_PER_FILE, type RecordFile, RELATIONS_SHOWN, type RowFile, rowPath, ROWS_PER_FILE, SPACES_FILE } from "./site-files.ts";
import { packageBoxes } from "./stack.ts";
import { STILL_PACKAGES, STILL_THEMES, stillOf, stillScene } from "./still.ts";
import { groupsOf, rungSite, sceneOfSite, type TestSite, wholeDetail } from "../scripts/test-site.ts";

/** The two rungs of the tests. The second one has ten times the targets, which is a step of the workflow. */
const small = rungSite(1_000);
const large = rungSite(10_000);

/** This function counts the values that `work` takes from the iterators of arrays. A spread, a `for` loop and `new Map` use them. */
function valuesRead(work: () => unknown): number {
  const iterate = Array.prototype[Symbol.iterator];
  let count = 0;
  Array.prototype[Symbol.iterator] = function* counted(this: unknown[]) {
    for (let at = 0; at < this.length; at += 1) {
      count += 1;
      yield this[at];
    }
  } as typeof iterate;
  try {
    work();
  } finally {
    Array.prototype[Symbol.iterator] = iterate;
  }
  return count;
}

/** This function gives the characters of each file that grows with the site: the data files, the scene in the scripts and the stills. */
function sizesOf({ data, built }: TestSite): Map<string, number> {
  const sizes = new Map([...data.files].map(([path, text]) => [path, text.length]));
  sizes.set("scripts", JSON.stringify(data.scene).length + JSON.stringify(data.summary).length);
  for (const theme of STILL_THEMES) for (const tall of [false, true]) sizes.set(`still ${theme} ${String(tall)}`, stillOf(built, tall, theme).svg.length);
  return sizes;
}

/** The most characters of one file that the page reads: approximately the size of the 2,000 boxes of one file. */
const LARGEST_FILE = 350_000;

describe("the build of the site", () => {
  it("reads each record and each relation a fixed count of times, so its indexes grow in step with the records", () => {
    const costOf = ({ records }: TestSite): number => valuesRead(() => graphInput(canonOf(records)));
    const sizeOf = ({ records }: TestSite): number => records.reduce((sum, record) => sum + 1 + (record.edges ?? []).length, 0);
    const [before, after] = [costOf(small) / sizeOf(small), costOf(large) / sizeOf(large)];
    // A copy of the list at each value makes the values for one record grow with the records
    expect(after, `${after.toFixed(2)} values for one record or relation, against ${before.toFixed(2)} at the small rung`).toBeLessThan(before * 1.3);
  });

  it("keeps each file that a page reads under one size at each rung", () => {
    for (const site of [small, large]) {
      const sizes = sizesOf(site);
      // No page reads the file of the spaces. Its format belongs to the template sync of the homes.
      sizes.delete(SPACES_FILE);
      const [path, size] = [...sizes].reduce((most, next) => (next[1] > most[1] ? next : most));
      expect(size, `${path} at ${String(site.data.summary.targets.total)} targets`).toBeLessThan(LARGEST_FILE);
    }
  });
});

describe("the split files of a large site", () => {
  it("are really split: the large rung has more than one file of boxes and a long group of relations", () => {
    expect(packageBoxes(large.built).length).toBeGreaterThan(BOXES_PER_FILE);
    expect([...large.canon.byId.keys()].some((id) => groupsOf(detailOf(large.canon, id)?.relations ?? []).some(([, list]) => list.length > RELATIONS_SHOWN))).toBe(true);
  });

  it("give the scene of the build, each box at its place", () => {
    for (const { data, built } of [small, large]) {
      const { rows: _, ...scene } = built;
      expect(sceneOfSite(data)).toEqual(scene);
    }
  });

  // The test reads each split record, and the other records of the large rung in even steps: they have one form
  it.each([["small", 1], ["large", 20]] as const)("give each relation of each record of the %s rung, in the groups and the order of the view", (rung, step) => {
    const { data, canon } = rung === "small" ? small : large;
    const seen = new Set<string>();
    let split = 0;
    for (const [path, text] of data.files) {
      if (!path.startsWith("data/records/")) continue;
      for (const [id, entry] of Object.entries((JSON.parse(text) as RecordFile).records)) {
        seen.add(id);
        if (entry.more !== undefined) split += 1;
        else if (seen.size % step !== 0) continue;
        const { relations, ...facts } = JSON.parse(JSON.stringify(detailOf(canon, id))) as Detail;
        const { relations: read, ...rest } = wholeDetail(data.files, entry);
        expect(rest, id).toEqual(facts);
        expect(JSON.stringify(groupsOf(read)), id).toBe(JSON.stringify(groupsOf(relations)));
      }
    }
    expect(seen.size).toBe(canon.byId.size);
    expect(split).toBeGreaterThan(0);
  });

  it("mark each record that is a box of the map", () => {
    const marked = [...large.data.files].filter(([path]) => path.startsWith("data/records/")).flatMap(([, text]) => Object.entries((JSON.parse(text) as RecordFile).records).filter(([, entry]) => entry.box).map(([id]) => id));
    expect(marked.sort()).toEqual(large.built.boxes.map((box) => box.id).filter((id) => large.canon.byId.has(id)).sort());
  });

  it("give the row of each open target at its place", () => {
    const { data, built } = large;
    const rows = Array.from({ length: Math.ceil(built.rows.length / ROWS_PER_FILE) }, (_, part) => JSON.parse(data.files.get(rowPath(data.scene.rows, part * ROWS_PER_FILE)) ?? "[]") as RowFile).flat();
    expect(rows).toEqual(built.rows.map(rowOf));
  });
});

describe("the still of a large site", () => {
  it("has the homes and the areas only, and a small map keeps each package", () => {
    expect(packageBoxes(large.built).length).toBeGreaterThan(STILL_PACKAGES);
    expect(stillScene(large.built).boxes).toEqual(large.built.boxes.filter((box) => box.kind !== "package"));
    expect(stillScene(small.built)).toBe(small.built);
  });
});
