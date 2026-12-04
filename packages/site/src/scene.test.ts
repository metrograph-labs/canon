import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readOntology } from "@mark1russell7/canon-ontology";
import { describe, expect, it } from "vitest";
import { canonOf, factsOf } from "./model.ts";
import { buildScene } from "./scene.ts";
import { countWords, drawnCorners, holds, openTargets, spotOrder, stackBase, stackOverlaps, targetsUnder, waitWords } from "./stack.ts";
import { drawStill, STILL_TALL, STILL_THEMES, STILL_WIDE, stillCss, stillFile } from "./still.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const records = readOntology(root).records.map((loaded) => loaded.record);
const scene = buildScene(records);

describe("the scene of the 3D map", () => {
  it("puts each claimable target on one stack, or counts it off the map", () => {
    const claimable = canonOf(records).targets.filter((target) => target.attrs.claimable).length;
    const stacked = Object.values(scene.stacks).reduce((sum, stack) => sum + stack.length, 0);
    expect(claimable).toBeGreaterThan(0);
    expect(stacked + scene.loose.length).toBe(claimable);
    expect(stacked).toBeGreaterThan(0);
  });

  it("gives each target of a stack and each loose target the facts of its row, so the home page needs no ontology", () => {
    const model = canonOf(records);
    const byId = new Map(model.targets.map((target) => [target.id, target]));
    const all = [...Object.values(scene.stacks).flat(), ...scene.loose];
    expect(new Set(all.map((target) => target.id)).size).toBe(all.length);
    for (const shown of all) {
      const target = byId.get(shown.id);
      expect(target, shown.id).toBeDefined();
      if (target) expect(shown).toEqual({ ...factsOf(model, target), gap: target.attrs.gap });
    }
  });

  it("gives each open target once, in the order of the ontology, so the list of all open targets has the smaller targets first", () => {
    const model = canonOf(records);
    expect(openTargets(scene).map((target) => target.id)).toEqual(model.targets.filter((target) => target.attrs.claimable).map((target) => target.id));
  });

  it("gives the words of a count of open targets and of the targets that wait", () => {
    expect([countWords(0), countWords(1), countWords(7)]).toEqual(["no open target", "1 open target", "7 open targets"]);
    expect([waitWords(0), waitWords(1), waitWords(3)]).toEqual(["", "1 more target waits for the maintainer or for other targets.", "3 more targets wait for the maintainer or for other targets."]);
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

  it("gives the targets in a box: the root holds each target of the map, and a box holds the stacks of its boxes (roadmap C104)", () => {
    const rootNode = scene.nodes.find((n) => n.kind === "root");
    expect(rootNode).toBeDefined();
    if (rootNode === undefined) return;
    const all = targetsUnder(scene, rootNode);
    const stacked = spotOrder(scene).flatMap((spot) => scene.stacks[spot] ?? []);
    expect(all.map((t) => t.id)).toEqual(stacked.map((t) => t.id));
    for (const node of scene.nodes) {
      expect(holds(node, node), node.id).toBe(true);
      const under = new Set(targetsUnder(scene, node).map((t) => t.id));
      for (const target of scene.stacks[node.id] ?? []) expect(under.has(target.id), `${node.id} ${target.id}`).toBe(true);
      for (const id of under) expect(all.some((t) => t.id === id), id).toBe(true);
    }
  });
});

describe("the still of the 3D map", () => {
  it.each([
    ["wide", STILL_WIDE],
    ["tall", STILL_TALL],
  ] as const)("draws the %s still as an SVG with each stack", (_, camera) => {
    const still = drawStill(scene, camera.yaw, camera.pitch, "light");
    expect(still.svg.startsWith("<svg")).toBe(true);
    expect(still.svg).toContain(`viewBox="${still.viewBox.join(" ")}"`);
    expect(still.viewBox).toHaveLength(4);
    expect(still.stacks).toBe(Object.keys(scene.stacks).length);
    expect(still.paths).toBeGreaterThan(0);
  });

  it("makes the tall still taller than it is wide, and the wide still wider than it is tall", () => {
    const [, , wideW = 0, wideH = 0] = drawStill(scene, STILL_WIDE.yaw, STILL_WIDE.pitch, "light").viewBox;
    const [, , tallW = 0, tallH = 0] = drawStill(scene, STILL_TALL.yaw, STILL_TALL.pitch, "light").viewBox;
    expect(wideW).toBeGreaterThan(wideH);
    expect(tallH).toBeGreaterThan(tallW);
  });

  it("draws the same shapes in each theme, with the colors of that theme only", () => {
    const light = drawStill(scene, STILL_WIDE.yaw, STILL_WIDE.pitch, "light");
    const dark = drawStill(scene, STILL_WIDE.yaw, STILL_WIDE.pitch, "dark");
    const shapes = (svg: string): string => svg.replace(/<style>[\s\S]*?<\/style>/, "");
    expect(shapes(dark.svg)).toBe(shapes(light.svg));
    expect(dark.viewBox).toEqual(light.viewBox);
    // A picture of a page cannot see the theme of the page, so a still with a rule of the system theme can show the wrong colors.
    for (const still of [light, dark]) expect(still.svg).not.toContain("prefers-color-scheme");
    expect(light.svg).toContain("#2346c4");
    expect(dark.svg).toContain("#8ab8ff");
  });
});

describe("the CSS of the still on the kernel page", () => {
  const wide = drawStill(scene, STILL_WIDE.yaw, STILL_WIDE.pitch, "light").viewBox;
  const tall = drawStill(scene, STILL_TALL.yaw, STILL_TALL.pitch, "light").viewBox;
  const css = stillCss("/canon/", wide, tall);

  it("gives the picture of each width and each theme, under the base of the site", () => {
    for (const isTall of [false, true]) for (const theme of STILL_THEMES) expect(css).toContain(`url("/canon/map/${stillFile(isTall, theme)}")`);
    expect(stillFile(true, "dark")).toBe("still-tall-dark.svg");
  });

  it("follows the theme that the visitor chose first, and else the theme of the system, as kernel.css does", () => {
    const kernel = readFileSync(new URL("./kernel.css", import.meta.url), "utf8");
    expect(kernel).toContain(':root[data-theme="dark"]');
    expect(kernel).toContain(':root:not([data-theme="light"])');
    expect(css).toContain(':root[data-theme="dark"] .kernel .still');
    expect(css).toContain('@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .kernel .still');
  });

  it("gives the aspect ratio of each still, so the box has its size before the picture loads", () => {
    expect(css).toContain(`aspect-ratio:${wide[2]} / ${wide[3]}`);
    expect(css).toContain(`aspect-ratio:${tall[2]} / ${tall[3]}`);
    expect(css).toContain("@media (max-width:40rem)");
  });

  it("has balanced braces", () => {
    expect(css.split("{").length).toBe(css.split("}").length);
  });
});
