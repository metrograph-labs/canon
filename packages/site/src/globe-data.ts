/**
 * The data of the globe of the home page (roadmap C113): the flat map of homes wraps around a ball. This module has the
 * pure parts, so the tests read it with Node.js. The live scene is in `live-globe.ts`.
 * - Each box of the flat map is an area of the globe. The x of the map is the longitude, and the y of the map is the latitude.
 * - Each stack of open targets is an anchor. Its open targets circle above it as satellites.
 * - Each closed target is a cup on its home. Each contribution run is a comet, and a long run has a long tail.
 */
import { globePoint, type GlobeArea, type GlobePoint } from "@mark1russell7/visuals/globe";
import type { OrbitAnchor } from "@mark1russell7/visuals/orbits";
import { placedStacks } from "@mark1russell7/visuals/slabs";
import type { MapPick } from "./live-map.ts";
import type { Scene, SceneNode } from "./stack.ts";

/** A region of the globe, in the GeoJSON form of `@mark1russell7/geo`. */
export type Region = GlobeArea<MapPick>["region"];

/** A place on the globe: its latitude and its longitude, in degrees. */
export type LatLon = GlobePoint<MapPick>["place"];

/**
 * The longitudes that the map covers, in degrees. The map does not go all the way around, so its east and west edges
 * do not touch.
 */
export const LON_SPAN = 0.94 * 360;

/** The latitudes that the map covers, in degrees. The poles stay clear, where an area becomes narrow. */
export const LAT_SPAN = 0.62 * 180;

/** The kind of the area of a box: its level in the map. The theme of the globe has a style for each level. */
export function levelKind(depth: number): string {
  return `level-${String(Math.min(Math.max(depth, 1), 3))}`;
}

/** This function gives the place on the globe of a point of the flat map. The middle of the map is at latitude 0 and longitude 0. */
export function placeOf(bounds: Scene["bounds"], x: number, y: number): LatLon {
  const u = bounds.width > 0 ? x / bounds.width : 0.5;
  const v = bounds.height > 0 ? y / bounds.height : 0.5;
  return { lat: (0.5 - v) * LAT_SPAN, lon: (u - 0.5) * LON_SPAN };
}

/** This function gives the region of a box of the flat map: a band of longitude and latitude. Its corners go counterclockwise, as GeoJSON tells. */
export function regionOf(bounds: Scene["bounds"], box: SceneNode): Region {
  const north = placeOf(bounds, box.x, box.y);
  const south = placeOf(bounds, box.x + box.w, box.y + box.h);
  const ring: [number, number][] = [
    [north.lon, south.lat],
    [south.lon, south.lat],
    [south.lon, north.lat],
    [north.lon, north.lat],
    [north.lon, south.lat],
  ];
  return { type: "Polygon", coordinates: [ring] };
}

/** This function gives the areas of the globe: each box of the map other than the root, the outer boxes first. */
export function globeAreas(scene: Scene): GlobeArea<MapPick>[] {
  return scene.boxes
    .filter((box) => box.depth > 0 && box.w > 0 && box.h > 0)
    .sort((a, b) => a.depth - b.depth)
    .map((box) => ({ record: box.id, region: regionOf(scene.bounds, box), kind: levelKind(box.depth), value: { box, items: [], stack: false } }));
}

/** This function gives the place of the stack of each box, at the middle of the footprint of the stack on the flat map. */
export function stackPlaces(scene: Scene): Map<string, LatLon> {
  const places = new Map<string, LatLon>();
  for (const stack of placedStacks(scene)) {
    const { x, z, w, d } = stack.footprint;
    places.set(stack.box.id, placeOf(scene.bounds, x + w / 2, z + d / 2));
  }
  return places;
}

/** This function gives the anchors of the satellites: one for each stack, with a satellite for each open target. */
export function satelliteAnchors(scene: Scene): OrbitAnchor<MapPick>[] {
  const places = stackPlaces(scene);
  return placedStacks(scene)
    .filter((stack) => stack.items.length > 0)
    .map((stack) => ({
      record: stack.box.id,
      at: globePoint(places.get(stack.box.id) ?? { lat: 0, lon: 0 }),
      count: stack.items.length,
      value: { box: stack.box, items: stack.items, stack: true },
    }));
}

/** The start of the id of a box of a home repository. */
const HOME_BOX = "repository.";

/**
 * This function gives the box of the home of a target from its id, or undefined. The map no longer has a closed target,
 * so its id is the only fact of its home.
 * - A target of a gap names its home after the gap: `target.<gap>.<owner>.<name>.<rest>` has the home `owner/name`.
 * - A target of a kind names its home after the kind: `target.kind.<proposer>.<kind>.<owner>.<name>.<rest>`.
 *
 * Thus the home is the first run of parts after the gap that is the name of a home. At the same place, the longest name wins.
 */
export function homeOfTarget(target: string, homes: readonly string[]): string | undefined {
  const parts = target.split(".");
  if (parts[0] !== "target" || parts.length < 4) return undefined;
  const rest = `.${parts.slice(2).join(".")}.`;
  let best: { readonly home: string; readonly at: number } | undefined;
  for (const home of homes) {
    if (!home.startsWith(HOME_BOX)) continue;
    const at = rest.indexOf(`.${home.slice(HOME_BOX.length)}.`);
    if (at < 0) continue;
    if (best === undefined || at < best.at || (at === best.at && home.length > best.home.length)) best = { home, at };
  }
  return best?.home;
}

/** The cups of the globe: the closed targets of each home box, and the count of closed targets with no home on the map. */
export interface Cups {
  readonly homes: Readonly<Record<string, number>>;
  readonly loose: number;
}

/** This function counts the cups of each home box from the ids of the closed targets. */
export function cupsOf(closed: readonly string[], scene: Scene): Cups {
  const homes = scene.boxes.filter((box) => box.kind === "repository").map((box) => box.id);
  const counts: Record<string, number> = {};
  let loose = 0;
  for (const target of closed) {
    const home = homeOfTarget(target, homes);
    if (home === undefined) loose += 1;
    else counts[home] = (counts[home] ?? 0) + 1;
  }
  return { homes: counts, loose };
}

/** This function gives the anchors of the cups: one for each home box with a closed target, at the place of its stack. */
export function cupAnchors(scene: Scene, cups: Cups): OrbitAnchor<MapPick>[] {
  const places = stackPlaces(scene);
  return scene.boxes.flatMap((box) => {
    const count = cups.homes[box.id] ?? 0;
    if (count === 0) return [];
    const place = places.get(box.id) ?? placeOf(scene.bounds, box.x + box.w / 2, box.y + box.h / 2);
    return [{ record: box.id, at: globePoint(place), count, value: { box, items: scene.stacks[box.id] ?? [], stack: false } }];
  });
}

/** The most comets of the globe: the newest runs. */
export const COMETS = 9;

/** The length of a run that gives the longest tail: one week, in milliseconds. */
export const LONGEST_TAIL_MS = 7 * 24 * 60 * 60 * 1000;

/** The length of a run that gives the shortest tail: one minute, in milliseconds. */
const SHORTEST_TAIL_MS = 60 * 1000;

/** This function gives the tail of a comet from the length of its run, on a log scale. A minute or less gives 0, and a week or more gives 1. */
export function tailOf(ms: number): number {
  if (!Number.isFinite(ms) || ms <= SHORTEST_TAIL_MS) return 0;
  return Math.min(1, Math.log(ms / SHORTEST_TAIL_MS) / Math.log(LONGEST_TAIL_MS / SHORTEST_TAIL_MS));
}

/** The facts of a run that a comet uses: its start, and its end or no end for an open run. Each time is in milliseconds since 1970. */
export interface CometRun {
  readonly start: number;
  readonly end?: number | undefined;
}

/** This function gives the tails of the comets: one for each of the newest runs, the newest first. An open run lasts until `now`. */
export function cometTails(runs: readonly CometRun[], now: number): number[] {
  return runs
    .filter((run) => Number.isFinite(run.start))
    .sort((a, b) => b.start - a.start)
    .slice(0, COMETS)
    .map((run) => tailOf((run.end ?? now) - run.start));
}

/** The sky of the globe from the build: the cups of each home and the tails of the comets. */
export interface Sky {
  readonly cups: Cups;
  readonly tails: readonly number[];
  /** This text tells why the sky has no cups or no comets, for example a build with no token of GitHub. */
  readonly note?: string | undefined;
}

/** The sky of a build that read nothing. */
export const EMPTY_SKY: Sky = { cups: { homes: {}, loose: 0 }, tails: [] };

