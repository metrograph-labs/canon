/**
 * The data of the orrery of the home page (roadmap C123). The word canon on a tube is the center, and the homes move in
 * orbits around it. This module has the pure parts, so the tests read it with Node.js. The marks are in `orrery.ts`.
 * - Each home is a planet. A home with a large box on the flat map is a large planet.
 * - Each open target of a home is a moon. The home with the most open targets is the nearest to the tube.
 * - All planets of one orbit have one speed, and each orbit has its own band. Thus no planet and no moon touches a
 *   different planet, at each time.
 */
import { itemsUnder } from "@mark1russell7/visuals/slabs";
import type { MapPick } from "./live-map.ts";
import { labelOf, type Scene, type SceneNode } from "./stack.ts";

/** A point of the orrery. The y axis is up, and the tube is at the center. */
export interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** The tube at the center: the half of its length, and its radius. */
export const TUBE = { half: 0.62, radius: 0.2 } as const;

/** The radius of the smallest planet, and the radius that the size of the home adds. */
const PLANET = { least: 0.035, more: 0.075 } as const;

/** The edge of a moon. */
export const MOON_SIZE = 0.022;

/** The most moons on one ring around a planet. */
export const MOONS_PER_RING = 12;

/** The space between two bands of orbits, and between two planets of one orbit. */
const GAP = 0.05;

/** The speed of the nearest orbit, in radians per second: one turn in approximately 70 seconds. */
const ORBIT_SPEED = 0.09;

/** The speed of the first ring of moons, in radians per second. */
const MOON_SPEED = 0.5;

/** The tilt of the ring of moons of the first planet, and the change of the tilt from planet to planet, in radians. */
const MOON_TILT = { first: 0.35, step: 2.4 } as const;

/** The time between the starts of two rolls of the tube, and the time of one roll, in seconds. */
export const ROLL = { every: 6, time: 0.9 } as const;

/** One planet of the orrery: a home, its moons and its place in its orbit. */
export interface Planet {
  /** The box of the home on the flat map. */
  readonly box: SceneNode;
  readonly radius: number;
  /** The count of the moons: the open targets of the home. */
  readonly moons: number;
  /** The radius of the ball around the planet that holds each moon. */
  readonly reach: number;
  /** The number of the orbit. The orbit 0 is the nearest to the tube. */
  readonly orbit: number;
  /** The angle at the start, in radians. */
  readonly angle: number;
  /** The tilt of the rings of moons, in radians. */
  readonly tilt: number;
  readonly value: MapPick;
}

/** One orbit: its radius around the tube, and its speed in radians per second. */
export interface Orbit {
  readonly radius: number;
  readonly speed: number;
}

/** The orrery: its orbits, the planets in the order of their orbits, and the radius of the disk that holds each part. */
export interface Orrery {
  readonly orbits: readonly Orbit[];
  readonly planets: readonly Planet[];
  readonly reach: number;
}

/** This function gives the distance of a ring of moons from the center of its planet. */
function moonDistance(radius: number, ring: number): number {
  // The first ring has room for each of its moons, also around a small planet.
  const room = (MOONS_PER_RING * MOON_SIZE * 1.6) / (2 * Math.PI);
  return Math.max(radius + MOON_SIZE * 1.5, room) + ring * MOON_SIZE * 1.8;
}

/** This function gives the radius of the ball that holds a planet and its moons. */
export function planetReach(radius: number, moons: number): number {
  if (moons === 0) return radius;
  // The half of the diagonal of a cube is less than its edge.
  return moonDistance(radius, Math.ceil(moons / MOONS_PER_RING) - 1) + MOON_SIZE;
}

/**
 * This function gives the orrery of a scene. The homes go into the orbits from the center, first the home with the most
 * open targets. An orbit takes homes until it has no more room. The homes of one orbit divide its free space in equal parts.
 */
export function orreryOf(scene: Scene): Orrery {
  const homes = scene.boxes.filter((box) => box.kind === "repository");
  const largest = Math.max(1, ...homes.map((box) => box.w * box.h));
  const bodies = homes
    .map((box) => {
      const items = itemsUnder(scene, box, labelOf);
      const radius = PLANET.least + PLANET.more * Math.sqrt((box.w * box.h) / largest);
      return { box, radius, moons: items.length, reach: planetReach(radius, items.length), value: { box, items, stack: false } };
    })
    .sort((a, b) => b.moons - a.moons || (a.box.id < b.box.id ? -1 : 1));

  const orbits: Orbit[] = [];
  const planets: Planet[] = [];
  let edge = Math.hypot(TUBE.half, TUBE.radius) + GAP;
  let next = 0;
  while (next < bodies.length) {
    // The first body of an orbit can have less moons and a larger reach than a later body, so the band comes from its largest body.
    let count = 1;
    let band = bodies[next]?.reach ?? 0;
    for (; next + count < bodies.length; count += 1) {
      const wide = Math.max(band, bodies[next + count]?.reach ?? 0);
      const used = bodies.slice(next, next + count + 1).reduce((sum, body) => sum + arcOf(body.reach, edge + wide), 0);
      if (used > 2 * Math.PI) break;
      band = wide;
    }
    const radius = edge + band;
    const members = bodies.slice(next, next + count);
    const arcs = members.map((body) => arcOf(body.reach, radius));
    const free = (2 * Math.PI - arcs.reduce((sum, arc) => sum + arc, 0)) / members.length;
    // Each orbit starts at a different angle, so the first planets of the orbits do not make a line.
    let angle = orbits.length * 2.4;
    members.forEach((body, at) => {
      const arc = arcs[at] ?? 0;
      planets.push({ ...body, orbit: orbits.length, angle: angle + arc / 2, tilt: MOON_TILT.first * Math.cos(planets.length * MOON_TILT.step) });
      angle += arc + free;
    });
    const nearest = orbits[0]?.radius ?? radius;
    orbits.push({ radius, speed: ORBIT_SPEED * (nearest / radius) ** 1.5 });
    edge = radius + band + GAP;
    next += count;
  }
  return { orbits, planets, reach: Math.max(TUBE.half, edge - GAP) };
}

/** This function gives the angle that a ball of the radius `reach` and a gap use on an orbit, as seen from the center. */
function arcOf(reach: number, orbit: number): number {
  return 2 * Math.asin(Math.min(1, (reach + GAP / 2) / orbit));
}

/** This function gives the place of a planet at a time in seconds. Each planet is in the plane of the tube. */
export function planetAt(orrery: Orrery, planet: Planet, seconds: number): Point {
  const orbit = orrery.orbits[planet.orbit];
  if (orbit === undefined) return { x: 0, y: 0, z: 0 };
  const angle = planet.angle + orbit.speed * seconds;
  return { x: Math.cos(angle) * orbit.radius, y: 0, z: Math.sin(angle) * orbit.radius };
}

/** This function gives the place of a moon of a planet at a time in seconds, from the center of the planet. */
export function moonAt(planet: Planet, moon: number, seconds: number): Point {
  const ring = Math.floor(moon / MOONS_PER_RING);
  const share = Math.min(MOONS_PER_RING, planet.moons - ring * MOONS_PER_RING);
  const direction = ring % 2 === 0 ? 1 : -1;
  const angle = ((moon % MOONS_PER_RING) / share) * 2 * Math.PI + (direction * MOON_SPEED * seconds) / (1 + ring);
  const distance = moonDistance(planet.radius, ring);
  const flat = Math.sin(angle) * distance;
  return { x: Math.cos(angle) * distance, y: flat * Math.sin(planet.tilt), z: flat * Math.cos(planet.tilt) };
}

/** This function gives the count of half turns of the tube at a time in seconds. `ease` gives the part of a roll from its part of time. */
export function tubeTurns(seconds: number, ease: (part: number) => number): number {
  const rolls = Math.floor(seconds / ROLL.every);
  const since = seconds - rolls * ROLL.every;
  // The roll is at the end of each period, so the word stays still at the start.
  const part = (since - (ROLL.every - ROLL.time)) / ROLL.time;
  return rolls + (part > 0 ? ease(Math.min(part, 1)) : 0);
}

/** This function gives the box of the home of each box of the map: the home whose box contains it. The map of homes has no home. */
export function homeBoxes(scene: Scene): Map<string, string> {
  const homes = scene.boxes.filter((box) => box.kind === "repository");
  const found = new Map<string, string>();
  for (const box of scene.boxes) {
    const x = box.x + box.w / 2;
    const y = box.y + box.h / 2;
    const home = box.depth === 0 ? undefined : homes.find((one) => x >= one.x && x <= one.x + one.w && y >= one.y && y <= one.y + one.h);
    if (home !== undefined) found.set(box.id, home.id);
  }
  return found;
}
