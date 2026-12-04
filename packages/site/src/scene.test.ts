import { fileURLToPath } from "node:url";
import { readOntology } from "@mark1russell7/canon-ontology";
import { describe, expect, it } from "vitest";
import { canonOf } from "./model.ts";
import { buildScene } from "./scene.ts";
import { drawnCorners, spotOrder, stackBase, stackOverlaps } from "./stack.ts";
import { drawStill, STILL_TALL, STILL_WIDE } from "./still.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const records = readOntology(root).records.map((loaded) => loaded.record);
const scene = buildScene(records);

describe("the scene of the 3D map", () => {
  it("puts each claimable target on one stack, or counts it off the map", () => {
    const claimable = canonOf(records).targets.filter((target) => target.attrs.claimable).length;
    const stacked = Object.values(scene.stacks).reduce((sum, stack) => sum + stack.length, 0);
    expect(claimable).toBeGreaterThan(0);
    expect(stacked + scene.off).toBe(claimable);
    expect(stacked).toBeGreaterThan(0);
  });

  it("has no stack that cuts into a child box", () => {
    expect(stackOverlaps(scene)).toEqual([]);
  });

  it("puts each stack on a box of the scene, above the deepest box", () => {
    const ids = new Set(scene.nodes.map((n) => n.id));
    for (const spot of Object.keys(scene.stacks)) expect(ids.has(spot), spot).toBe(true);
    expect(stackBase(scene)).toBeGreaterThan(0);
    expect(drawnCorners(scene).length).toBeGreaterThan(0);
  });

  it("orders the stacks from the tallest, then by the name of the box", () => {
    const order = spotOrder(scene);
    expect(new Set(order)).toEqual(new Set(Object.keys(scene.stacks)));
    const label = new Map(scene.nodes.map((n) => [n.id, n.label]));
    for (let i = 1; i < order.length; i += 1) {
      const a = scene.stacks[order[i - 1] ?? ""]?.length ?? 0;
      const b = scene.stacks[order[i] ?? ""]?.length ?? 0;
      expect(a).toBeGreaterThanOrEqual(b);
      if (a === b) expect((label.get(order[i - 1] ?? "") ?? "") <= (label.get(order[i] ?? "") ?? "")).toBe(true);
    }
  });

  it("is the same scene for the same records", () => {
    expect(JSON.stringify(buildScene(records))).toBe(JSON.stringify(scene));
  });
});

describe("the still of the 3D map", () => {
  it.each([
    ["wide", STILL_WIDE],
    ["tall", STILL_TALL],
  ] as const)("draws the %s still as an SVG with each stack", (_, camera) => {
    const still = drawStill(scene, camera.yaw, camera.pitch);
    expect(still.svg.startsWith("<svg")).toBe(true);
    expect(still.svg).toContain(`viewBox="${still.viewBox.join(" ")}"`);
    expect(still.viewBox).toHaveLength(4);
    expect(still.stacks).toBe(Object.keys(scene.stacks).length);
    expect(still.paths).toBeGreaterThan(0);
  });

  it("makes the tall still taller than it is wide, and the wide still wider than it is tall", () => {
    const [, , wideW = 0, wideH = 0] = drawStill(scene, STILL_WIDE.yaw, STILL_WIDE.pitch).viewBox;
    const [, , tallW = 0, tallH = 0] = drawStill(scene, STILL_TALL.yaw, STILL_TALL.pitch).viewBox;
    expect(wideW).toBeGreaterThan(wideH);
    expect(tallH).toBeGreaterThan(tallW);
  });
});
