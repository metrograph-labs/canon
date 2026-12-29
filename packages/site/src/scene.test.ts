import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { readOntology } from "@mark1russell7/canon-ontology";
import { drawnCorners, itemsUnder, stackBase, stackOrder, stackOverlaps } from "@mark1russell7/visuals/slabs";
import { describe, expect, it } from "vitest";
import { canonOf } from "./model.ts";
import { siteRecordsOf } from "../scripts/kind-data.ts";
import { buildScene } from "./scene.ts";
import { countWords, dataOfScene, labelOf, openTargets, packageBoxes, sceneOfData, waitWords, withPackages } from "./stack.ts";
import { globeAreas } from "./globe-data.ts";
import { SCENE_COLOR_NAMES, SCENE_COLORS, sceneColorsCss } from "./scene-colors.ts";
import { STILL_ASPECT, STILL_THEMES, stillCss, stillFile, stillOf } from "./still.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));
// The records of the build: each file of the ontology, and the targets of the target kinds (roadmap C110).
const records = siteRecordsOf(readOntology(root));
const scene = buildScene(canonOf(records));

describe("the scene of the 3D map", () => {
  it("puts each claimable target on one stack, or counts it off the map", () => {
    const claimable = canonOf(records).targets.filter((target) => target.attrs.claimable).length;
    const stacked = Object.values(scene.stacks).reduce((sum, stack) => sum + stack.length, 0);
    expect(claimable).toBeGreaterThan(0);
    expect(stacked + scene.loose.length).toBe(claimable);
    expect(stacked).toBeGreaterThan(0);
  });

  it("gives each open target one place in the rows, stack by stack, so a box reads only a few files of rows (roadmap C122)", () => {
    const claimable = canonOf(records).targets.filter((target) => target.attrs.claimable).map((target) => target.id);
    expect(openTargets(scene).map((target) => target.at)).toEqual(scene.rows.map((_, at) => at));
    expect(scene.rows.map((target) => target.id).sort()).toEqual([...claimable].sort());
    for (const stack of [...Object.values(scene.stacks), scene.loose]) {
      const ids = stack.map((target) => scene.rows[target.at]?.id);
      // In one stack, the targets keep the order of the ontology: the smaller targets come first.
      expect(ids).toEqual(claimable.filter((id) => ids.includes(id)));
    }
  });

  it("puts each target on its area, or else on its home (roadmap C104)", () => {
    for (const [spot, stack] of Object.entries(scene.stacks)) {
      for (const { at } of stack) {
        const attrs = scene.rows[at]?.attrs;
        expect([attrs?.area, `repository.${attrs?.home.replace("/", ".")}`], scene.rows[at]?.id).toContain(spot);
      }
    }
  });

  it("comes back from its data and the boxes of its packages, and the data has only the count of each stack", () => {
    const { rows, ...page } = scene;
    const data = dataOfScene(scene, "folder", "packages");
    const packages = packageBoxes(scene);
    const small = sceneOfData(JSON.parse(JSON.stringify(data)) as typeof data);
    expect(packages.length).toBeGreaterThan(0);
    expect(small.boxes).toEqual(scene.boxes.filter((box) => !packages.includes(box)));
    expect(withPackages(small, data, packages)).toEqual(page);
    expect(() => withPackages(small, data, packages.slice(1))).toThrow("boxes of packages");
    expect(Object.values(data.stacks).reduce((sum, count) => sum + count, data.loose)).toBe(rows.length);
  });

  it("gives the words of a count of open targets and of the targets that wait", () => {
    expect([countWords(0), countWords(1), countWords(7)]).toEqual(["no open target", "1 open target", "7 open targets"]);
    expect([waitWords(0), waitWords(1), waitWords(3)]).toEqual(["", "1 more target waits for the maintainer or for other targets.", "3 more targets wait for the maintainer or for other targets."]);
  });

  it("has no stack that cuts into a child box", () => {
    expect(stackOverlaps(scene)).toEqual([]);
  });

  it("puts each stack on a box of the scene, above the deepest box", () => {
    const ids = new Set(scene.boxes.map((n) => n.id));
    for (const spot of Object.keys(scene.stacks)) expect(ids.has(spot), spot).toBe(true);
    expect(stackBase(scene)).toBeGreaterThan(0);
    expect(drawnCorners(scene).length).toBeGreaterThan(0);
  });

  it("orders the stacks from the tallest, then by the name of the box", () => {
    const order = stackOrder(scene, labelOf);
    expect(new Set(order)).toEqual(new Set(Object.keys(scene.stacks)));
    const label = new Map(scene.boxes.map((n) => [n.id, n.label]));
    for (let i = 1; i < order.length; i += 1) {
      const a = scene.stacks[order[i - 1] ?? ""]?.length ?? 0;
      const b = scene.stacks[order[i] ?? ""]?.length ?? 0;
      expect(a).toBeGreaterThanOrEqual(b);
      if (a === b) expect((label.get(order[i - 1] ?? "") ?? "") <= (label.get(order[i] ?? "") ?? "")).toBe(true);
    }
  });

  it("is the same scene for the same records", () => {
    expect(JSON.stringify(buildScene(canonOf(records)))).toBe(JSON.stringify(scene));
  });

  it("gives the targets in a box: the root holds each target of the map, and a box holds the stacks of its boxes (roadmap C104)", () => {
    const rootNode = scene.boxes.find((n) => n.kind === "root");
    expect(rootNode).toBeDefined();
    if (rootNode === undefined) return;
    const all = itemsUnder(scene, rootNode, labelOf);
    const stacked = stackOrder(scene, labelOf).flatMap((spot) => scene.stacks[spot] ?? []);
    expect(all).toEqual(stacked);
    for (const node of scene.boxes) {
      const under = new Set(itemsUnder(scene, node, labelOf).map((t) => t.at));
      for (const target of scene.stacks[node.id] ?? []) expect(under.has(target.at), `${node.id} ${String(target.at)}`).toBe(true);
      for (const at of under) expect(all.some((t) => t.at === at), String(at)).toBe(true);
    }
  });
});

describe("the still of the 3D map", () => {
  it.each([
    ["wide", false],
    ["tall", true],
  ] as const)("draws the %s still of the globe as an SVG, with the areas of the map", (_, tall) => {
    const still = stillOf(scene, tall, "light");
    expect(still.svg.startsWith("<svg")).toBe(true);
    expect(still.svg).toContain(`viewBox="${still.viewBox.join(" ")}"`);
    expect(still.viewBox).toHaveLength(4);
    // The grid, the surfaces of the areas in sight and their edges.
    expect(still.paths).toBeGreaterThan(3);
    expect(globeAreas(scene).length).toBeGreaterThan(0);
  });

  it("gives each still the shape of the box of the map, so the live globe fills the same box", () => {
    const [, , wideW = 0, wideH = 0] = stillOf(scene, false, "light").viewBox;
    const [, , tallW = 0, tallH = 0] = stillOf(scene, true, "light").viewBox;
    expect(wideW / wideH).toBeCloseTo(STILL_ASPECT.wide, 2);
    expect(tallW / tallH).toBeCloseTo(STILL_ASPECT.tall, 2);
    expect(wideW).toBeGreaterThan(wideH);
    expect(tallH).toBeGreaterThan(tallW);
  });

  it("draws the same shapes in each theme, with the colors of that theme only", () => {
    const light = stillOf(scene, false, "light");
    const dark = stillOf(scene, false, "dark");
    const shapes = (svg: string): string => svg.replace(/<style>[\s\S]*?<\/style>/u, "");
    expect(shapes(dark.svg)).toBe(shapes(light.svg));
    expect(dark.viewBox).toEqual(light.viewBox);
    // A picture of a page cannot see the theme of the page, so a still with a rule of the system theme can show the wrong colors.
    for (const still of [light, dark]) expect(still.svg).not.toContain("prefers-color-scheme");
    // The ball has the color of the live ball, from the same source.
    expect(light.svg).toContain(`.b{fill:${SCENE_COLORS.light.l0}}`);
    expect(dark.svg).toContain(`.b{fill:${SCENE_COLORS.dark.l0}}`);
  });

  it("keeps each still under 20 kB with gzip, so the first screen stays light", () => {
    // The flat still had 15 kB with gzip (roadmap C69). A still of the globe with a step of 1 degree had 59 kB (roadmap C124).
    for (const tall of [false, true]) expect(gzipSync(stillOf(scene, tall, "light").svg).length).toBeLessThan(20_000);
  });
});

describe("the colors of the scene", () => {
  it("writes scene-colors.css from scene-colors.ts, so the live globe and its still have one source of colors", async () => {
    await expect(sceneColorsCss()).toMatchFileSnapshot("./scene-colors.css");
  });

  it("gives each theme a hex color for each name", () => {
    for (const theme of STILL_THEMES) for (const name of SCENE_COLOR_NAMES) expect(SCENE_COLORS[theme][name]).toMatch(/^#[\da-f]{6}$/u);
  });
});

describe("the CSS of the still on the kernel page", () => {
  const wide = stillOf(scene, false, "light").viewBox;
  const tall = stillOf(scene, true, "light").viewBox;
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
