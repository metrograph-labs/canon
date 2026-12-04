import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readOntology } from "@mark1russell7/canon-ontology";
import { layout } from "ireko";
import { describe, expect, it } from "vitest";
import { canonOf, graphInput, largestHome, NO_HOME } from "./model.ts";
import { MIN_LABEL_PX, readableView } from "./view.ts";

const FONT = 13;
const zoomOf = (view: { width: number }, screen: { width: number }): number => screen.width / view.width;

describe("the view of the map", () => {
  it("centers a small box at the largest zoom", () => {
    const screen = { width: 1000, height: 500 };
    const view = readableView({ focus: { x: 0, y: 0, width: 100, height: 50 }, fontSize: FONT, maxZoom: 1.5 }, screen);
    expect(zoomOf(view, screen)).toBeCloseTo(1.5);
    expect(view.x + view.width / 2).toBeCloseTo(50);
    expect(view.y + view.height / 2).toBeCloseTo(25);
  });

  it("fits a box that fits at a readable zoom, and centers it", () => {
    const screen = { width: 1280, height: 600 };
    const view = readableView({ focus: { x: 24, y: 24, width: 734, height: 428 }, fontSize: FONT, maxZoom: 1.5 }, screen);
    expect(zoomOf(view, screen)).toBeCloseTo(568 / 428);
    expect(view.x + view.width / 2).toBeCloseTo(24 + 734 / 2);
  });

  it("does not go below a readable label on a phone, and shows the top-left part of a large box", () => {
    const screen = { width: 360, height: 420 };
    const focus = { x: 24, y: 24, width: 3321, height: 1624 };
    const view = readableView({ focus, fontSize: FONT, maxZoom: 1.5, padding: 16 }, screen);
    const zoom = zoomOf(view, screen);
    expect(FONT * zoom).toBeCloseTo(MIN_LABEL_PX);
    expect(view.x).toBeCloseTo(focus.x - 16 / zoom);
    expect(view.y).toBeCloseTo(focus.y - 16 / zoom);
  });

  it("shows the context when it fits, and else the focus", () => {
    const focus = { x: 500, y: 500, width: 100, height: 28 };
    const context = { x: 200, y: 400, width: 700, height: 228 };
    const wide = { width: 1280, height: 600 };
    const both = readableView({ focus, context, fontSize: FONT, maxZoom: 1.5 }, wide);
    expect(both.x + both.width / 2).toBeCloseTo(550);
    expect(both.x).toBeLessThanOrEqual(context.x);
    const phone = { width: 360, height: 420 };
    const one = readableView({ focus, context, fontSize: FONT, maxZoom: 1.5 }, phone);
    expect(FONT * zoomOf(one, phone)).toBeGreaterThanOrEqual(MIN_LABEL_PX - 1e-9);
    expect(one.x + one.width / 2).toBeCloseTo(550);
    expect(one.x).toBeGreaterThan(context.x);
  });

  it("gives the aspect of the screen and a readable label for each size of box and screen", () => {
    for (const width of [320, 360, 400, 768, 1280, 1920]) {
      for (const height of [240, 420, 600, 900]) {
        for (const size of [20, 100, 734, 3321]) {
          const screen = { width, height };
          const view = readableView({ focus: { x: 10, y: 20, width: size, height: size / 2 }, fontSize: FONT, maxZoom: 1.5 }, screen);
          const zoom = zoomOf(view, screen);
          expect(view.height * zoom).toBeCloseTo(height);
          expect(FONT * zoom).toBeGreaterThanOrEqual(MIN_LABEL_PX - 1e-9);
          expect(zoom).toBeLessThanOrEqual(1.5 + 1e-9);
        }
      }
    }
  });
});

describe("the probe of the site check", () => {
  it("holds the same smallest label size as the view", () => {
    const probe = readFileSync(new URL("./check-probe.ts", import.meta.url), "utf8");
    expect(probe).toContain(`const MIN_LABEL_PX = ${String(MIN_LABEL_PX)};`);
  });

  it("is the probe of the page About, which has the map of homes, and the other pages have their own probes (roadmap C103)", () => {
    const config = JSON.parse(readFileSync(new URL("../../../.github/site.json", import.meta.url), "utf8")) as Record<string, string>;
    const probes = (config["site-check-probe"] ?? "").split(",").map((item) => item.trim());
    expect(probes).toEqual([
      "packages/site/src/targets-probe.ts",
      "/=packages/site/src/kernel-probe.ts",
      "/about/=packages/site/src/check-probe.ts",
      "/map/=packages/site/src/map-probe.ts",
    ]);
    expect(config["site-check-pages"]?.split(",")[0]).toBe("/?targets");
  });
});

describe("the largest home", () => {
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const canon = canonOf(readOntology(root).records.map((loaded) => loaded.record));

  it("is the repository with the most areas, and is a box of the layout", () => {
    const input = graphInput(canon);
    const home = largestHome(input);
    expect(home).toMatch(/^repository\./);
    const counts = (input.root.children ?? []).filter((child) => child.id !== NO_HOME).map((child) => child.children?.length ?? 0);
    const mine = input.root.children?.find((child) => child.id === home)?.children?.length;
    expect(mine).toBe(Math.max(...counts));
    expect(layout(input).nodes.some((node) => node.id === home)).toBe(true);
  });

  it("skips the group with no home, and is undefined with no repository", () => {
    const group = { id: NO_HOME, label: "No home yet", children: [{ id: "a" }, { id: "b" }, { id: "c" }], data: { kind: "group" } };
    const repository = { id: "repository.x", label: "x", children: [{ id: "d" }], data: { kind: "repository" } };
    expect(largestHome({ root: { id: "canon", children: [group, repository] } })).toBe("repository.x");
    expect(largestHome({ root: { id: "canon", children: [group] } })).toBeUndefined();
  });
});
