import { fileURLToPath } from "node:url";
import { readOntology } from "@mark1russell7/canon-ontology";
import { itemsUnder } from "@mark1russell7/visuals/slabs";
import { describe, expect, it } from "vitest";
import { siteRecordsOf } from "../scripts/kind-data.ts";
import { homeBoxes, MOON_SIZE, MOONS_PER_RING, moonAt, orreryOf, planetAt, planetReach, type Planet, type Point, ROLL, TUBE, tubeTurns } from "./orrery-data.ts";
import { buildScene } from "./scene.ts";
import { labelOf } from "./stack.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const scene = buildScene(siteRecordsOf(readOntology(root)));
const orrery = orreryOf(scene);
const homes = scene.boxes.filter((box) => box.kind === "repository");

/** The times of the checks, in seconds: the start, and times up to one hour. */
const TIMES = [0, 0.5, 7, 33.3, 71, 250, 997, 3600];

/** This function gives the distance between two points. */
function apart(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

describe("the orrery", () => {
  it("has one planet for each home, with one moon for each open target of the home", () => {
    expect(homes.length).toBeGreaterThan(20);
    expect(orrery.planets.map((planet) => planet.box.id).sort()).toEqual(homes.map((box) => box.id).sort());
    for (const planet of orrery.planets) expect(planet.moons).toBe(itemsUnder(scene, planet.box, labelOf).length);
    // The other open targets have no home on the map. The list of the tube has them.
    expect(orrery.planets.reduce((sum, planet) => sum + planet.moons, 0)).toBe(scene.open.length - scene.loose.length);
  });

  it("puts the homes with the most open targets nearest to the tube", () => {
    const moons = orrery.planets.map((planet) => planet.moons);
    expect(moons).toEqual([...moons].sort((a, b) => b - a));
    const orbits = orrery.planets.map((planet) => planet.orbit);
    expect(orbits).toEqual([...orbits].sort((a, b) => a - b));
  });

  it("keeps each planet with its moons apart from each other planet and from the tube, at each time", () => {
    for (const seconds of TIMES) {
      const at = orrery.planets.map((planet) => planetAt(orrery, planet, seconds));
      orrery.planets.forEach((planet, index) => {
        const place = at[index]!;
        expect(Math.hypot(place.x, place.z) - planet.reach).toBeGreaterThan(Math.hypot(TUBE.half, TUBE.radius));
        expect(Math.hypot(place.x, place.z) + planet.reach).toBeLessThanOrEqual(orrery.reach + 1e-9);
        for (let other = index + 1; other < at.length; other += 1) {
          expect(apart(place, at[other]!), `${planet.box.id} and ${orrery.planets[other]!.box.id} at ${seconds} s`).toBeGreaterThan(planet.reach + orrery.planets[other]!.reach);
        }
      });
    }
  });

  it("turns a near orbit faster than a far orbit", () => {
    const speeds = orrery.orbits.map((orbit) => orbit.speed);
    expect(speeds.length).toBeGreaterThan(1);
    expect(speeds.every((speed, at) => at === 0 || speed < speeds[at - 1]!)).toBe(true);
  });

  it("gives an empty orrery for a map with no home", () => {
    const empty = orreryOf({ ...scene, boxes: scene.boxes.filter((box) => box.depth === 0), stacks: {} });
    expect(empty).toEqual({ orbits: [], planets: [], reach: expect.closeTo(Math.hypot(TUBE.half, TUBE.radius)) as number });
  });
});

describe("the moons of a planet", () => {
  const planet = (moons: number): Planet => ({ ...orrery.planets[0]!, moons, radius: 0.05, reach: planetReach(0.05, moons) });

  it("stay outside the planet, inside its reach and apart from each other, at each time", () => {
    for (const count of [1, 2, MOONS_PER_RING, MOONS_PER_RING + 1, 40]) {
      const home = planet(count);
      for (const seconds of TIMES) {
        const places = Array.from({ length: count }, (_, moon) => moonAt(home, moon, seconds));
        for (const [index, place] of places.entries()) {
          const far = Math.hypot(place.x, place.y, place.z);
          expect(far).toBeGreaterThan(home.radius + MOON_SIZE / 2);
          expect(far + (MOON_SIZE * Math.sqrt(3)) / 2).toBeLessThanOrEqual(home.reach + 1e-9);
          for (const other of places.slice(index + 1)) expect(apart(place, other)).toBeGreaterThan(MOON_SIZE);
        }
      }
    }
  });

  it("need no room for a home with no open target", () => {
    expect(planetReach(0.05, 0)).toBe(0.05);
  });
});

describe("the tube", () => {
  it("stays still, and then rolls by one half turn at the end of each period", () => {
    const linear = (part: number): number => part;
    expect(tubeTurns(0, linear)).toBe(0);
    expect(tubeTurns(ROLL.every - ROLL.time, linear)).toBe(0);
    expect(tubeTurns(ROLL.every - ROLL.time / 2, linear)).toBeCloseTo(0.5);
    expect(tubeTurns(ROLL.every, linear)).toBe(1);
    expect(tubeTurns(ROLL.every * 3 + 1, linear)).toBe(3);
  });
});

describe("homeBoxes", () => {
  it("gives the home of each area and package, so a selected package lights its home", () => {
    const found = homeBoxes(scene);
    expect(found.size).toBe(scene.boxes.length - 1);
    for (const home of homes) expect(found.get(home.id)).toBe(home.id);
    for (const [id] of Object.entries(scene.stacks)) expect(homes.some((home) => home.id === found.get(id))).toBe(true);
  });
});
