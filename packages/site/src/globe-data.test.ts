import { fileURLToPath } from "node:url";
import { readOntology } from "@mark1russell7/canon-ontology";
import { placedStacks } from "@mark1russell7/visuals/slabs";
import { describe, expect, it } from "vitest";
import { siteRecordsOf } from "../scripts/kind-data.ts";
import {
  COMETS,
  cometTails,
  cupAnchors,
  cupsOf,
  globeAreas,
  homeOfTarget,
  LAT_SPAN,
  levelKind,
  LON_SPAN,
  LONGEST_TAIL_MS,
  placeOf,
  regionOf,
  satelliteAnchors,
  stackPlaces,
  tailOf,
} from "./globe-data.ts";
import { canonOf } from "./model.ts";
import { buildScene } from "./scene.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));
// The scene of the build: each record of the ontology, and the targets of the target kinds.
const scene = buildScene(canonOf(siteRecordsOf(readOntology(root))));

describe("the places of the flat map on the globe", () => {
  it("puts the middle of the map at latitude 0 and longitude 0, and the corners at the ends of the spans", () => {
    const bounds = { width: 200, height: 100 };
    expect(placeOf(bounds, 100, 50)).toEqual({ lat: 0, lon: 0 });
    expect(placeOf(bounds, 0, 0)).toEqual({ lat: LAT_SPAN / 2, lon: -LON_SPAN / 2 });
    expect(placeOf(bounds, 200, 100)).toEqual({ lat: -LAT_SPAN / 2, lon: LON_SPAN / 2 });
  });

  it("keeps a gap between the east and the west edges, and keeps the poles clear", () => {
    expect(LON_SPAN).toBeLessThan(360);
    expect(LAT_SPAN / 2).toBeLessThan(90);
  });

  it("gives a closed ring for each box, counterclockwise, as the GeoJSON rule says", () => {
    const box = scene.boxes.find((node) => node.depth === 1);
    expect(box).toBeDefined();
    if (!box) return;
    const region = regionOf(scene.bounds, box);
    expect(region.type).toBe("Polygon");
    const ring = region.type === "Polygon" ? (region.coordinates[0] ?? []) : [];
    // Counterclockwise on a map with the north up: the south-west corner, then south-east, north-east and north-west.
    const north = placeOf(scene.bounds, box.x, box.y);
    const south = placeOf(scene.bounds, box.x + box.w, box.y + box.h);
    expect(north.lat).toBeGreaterThan(south.lat);
    expect(south.lon).toBeGreaterThan(north.lon);
    expect(ring).toEqual([
      [north.lon, south.lat],
      [south.lon, south.lat],
      [south.lon, north.lat],
      [north.lon, north.lat],
      [north.lon, south.lat],
    ]);
  });
});

describe("the areas of the globe", () => {
  const areas = globeAreas(scene);

  it("gives one area for each box other than the root, the outer boxes first", () => {
    const boxes = scene.boxes.filter((box) => box.depth > 0 && box.w > 0 && box.h > 0);
    expect(areas.map((area) => area.record).sort()).toEqual(boxes.map((box) => box.id).sort());
    const depths = areas.map((area) => area.value.box.depth);
    expect(depths).toEqual([...depths].sort((a, b) => a - b));
  });

  it("gives each area the kind of its level, from 1 to 3", () => {
    expect(new Set(areas.map((area) => area.kind))).toEqual(new Set(["level-1", "level-2", "level-3"].filter((kind) => areas.some((area) => area.kind === kind))));
    expect(levelKind(0)).toBe("level-1");
    expect(levelKind(7)).toBe("level-3");
  });

  it("gives an area the pick of a box, with no targets, so a press lists the targets in the box", () => {
    for (const area of areas) expect(area.value).toEqual({ box: area.value.box, items: [], stack: false });
  });
});

describe("the satellites", () => {
  const anchors = satelliteAnchors(scene);

  it("gives one anchor for each stack with targets, with a satellite for each open target", () => {
    const stacks = placedStacks(scene).filter((stack) => stack.items.length > 0);
    expect(anchors.map((anchor) => anchor.record)).toEqual(stacks.map((stack) => stack.box.id));
    expect(anchors.reduce((sum, anchor) => sum + anchor.count, 0)).toBe(stacks.reduce((sum, stack) => sum + stack.items.length, 0));
    expect(anchors.length).toBeGreaterThan(0);
  });

  it("puts each anchor on the surface of the ball, at the place of its stack", () => {
    const places = stackPlaces(scene);
    for (const anchor of anchors) {
      expect(Math.hypot(anchor.at.x, anchor.at.y, anchor.at.z)).toBeCloseTo(1, 9);
      expect(places.has(anchor.record)).toBe(true);
      expect(anchor.value).toMatchObject({ stack: true });
    }
  });
});

describe("the cups", () => {
  const homes = ["repository.acme.rigor", "repository.acme.rigor-extra", "repository.acme.rig"];

  it("finds the home of a target of a gap after its gap", () => {
    expect(homeOfTarget("target.build-function.acme.rigor.median", homes)).toBe("repository.acme.rigor");
    expect(homeOfTarget("target.build-function.acme.rigor-extra.median", homes)).toBe("repository.acme.rigor-extra");
  });

  it("finds the home of a target of a kind after its kind", () => {
    expect(homeOfTarget("target.kind.octocat.function-entry.acme.rigor.median", homes)).toBe("repository.acme.rigor");
  });

  it("gives no home to a target of an unknown home, or to an id that is not a target", () => {
    expect(homeOfTarget("target.build-function.other.rigor.median", homes)).toBeUndefined();
    expect(homeOfTarget("repository.acme.rigor", homes)).toBeUndefined();
    expect(homeOfTarget("target.build-function", homes)).toBeUndefined();
  });

  it("counts the cups of each home of the map, and the closed targets with no home on the map", () => {
    const home = scene.boxes.find((box) => box.kind === "repository");
    expect(home).toBeDefined();
    if (!home) return;
    const name = home.id.slice("repository.".length);
    const cups = cupsOf([`target.build-function.${name}.one`, `target.find-copy.${name}.two`, "target.build-function.nobody.nothing.three"], scene);
    expect(cups).toEqual({ homes: { [home.id]: 2 }, loose: 1 });
    const anchors = cupAnchors(scene, cups);
    expect(anchors).toHaveLength(1);
    expect(anchors[0]).toMatchObject({ record: home.id, count: 2 });
    expect(Math.hypot(anchors[0]?.at.x ?? 0, anchors[0]?.at.y ?? 0, anchors[0]?.at.z ?? 0)).toBeCloseTo(1, 9);
  });
});

describe("the comets", () => {
  it("gives a short run a short tail and a long run a long tail, on a log scale from 0 to 1", () => {
    expect(tailOf(30_000)).toBe(0);
    expect(tailOf(LONGEST_TAIL_MS)).toBe(1);
    expect(tailOf(10 * LONGEST_TAIL_MS)).toBe(1);
    expect(tailOf(60 * 60 * 1000)).toBeGreaterThan(0);
    expect(tailOf(60 * 60 * 1000)).toBeLessThan(tailOf(24 * 60 * 60 * 1000));
    expect(tailOf(Number.NaN)).toBe(0);
  });

  it("gives a comet to each of the newest runs, the newest first, and an open run lasts until now", () => {
    const hour = 60 * 60 * 1000;
    const runs = Array.from({ length: COMETS + 3 }, (_, i) => ({ start: i * hour, end: i * hour + hour }));
    const tails = cometTails([...runs, { start: 100 * hour }], 101 * hour);
    expect(tails).toHaveLength(COMETS);
    expect(tails[0]).toBeCloseTo(tailOf(hour), 9);
    expect(cometTails([], 0)).toEqual([]);
  });
});
