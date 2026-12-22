/**
 * The marks of the orrery of the home page (roadmap C123). The tube has the word canon, a ball is a home, and a cube is
 * an open target. The places come from `orrery-data.ts`. The stage of `live-globe.ts` shows them.
 * - A press on a planet or on its moons opens the open targets of the home. A press on the tube opens the list of all.
 * - The tube turns to the camera, so its word is readable from each side.
 * - With reduced motion, each part stays at its first place.
 */
import { easeInOut, type StageTheme } from "@mark1russell7/visuals";
import type { StageContent } from "@mark1russell7/visuals/three";
import { BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Float32BufferAttribute, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshStandardMaterial, SphereGeometry, SRGBColorSpace, Vector3 } from "three";
import type { MapPick } from "./live-map.ts";
import { MOON_SIZE, moonAt, orreryOf, planetAt, TUBE, tubeTurns } from "./orrery-data.ts";
import type { Scene } from "./stack.ts";

/** The colors of the orrery. Each color is a CSS hex color. */
export interface OrreryTheme extends StageTheme {
  /** The color of a home. */
  readonly planet: string;
  /** The color of an open target. */
  readonly satellite: string;
  /** The color of the lines of the orbits. */
  readonly orbit: string;
  readonly hovered: string;
  readonly selected: string;
  /** The color of the side of the tube, of its word and of its two ends. */
  readonly tube: { readonly face: string; readonly ink: string; readonly cap: string };
}

/** The options of `createOrrery`. */
export interface OrreryOptions {
  /** The word on the tube. */
  readonly word: string;
  /** The CSS font family of the word. */
  readonly font: string;
}

/** The count of the straight parts of the line of one orbit. */
const ORBIT_PARTS = 128;

/** The count of the points of the outer circle that the camera keeps in the picture. */
const EXTENT_PARTS = 24;

/** The size of the picture of the side of the tube, in pixels: around the tube, and along the tube. */
const LABEL = { around: 1024, along: 1024 } as const;

/** The least size of a planet for a pointer, in CSS pixels from its center. */
const PICK_PIXELS = 12;

/** This function gives the lines of the orbits as pairs of points. */
function orbitLines(radii: readonly number[]): Float32BufferAttribute {
  const points = radii.flatMap((radius) =>
    Array.from({ length: ORBIT_PARTS }, (_, part) => [part, part + 1].flatMap((at) => [Math.cos((at / ORBIT_PARTS) * 2 * Math.PI) * radius, 0, Math.sin((at / ORBIT_PARTS) * 2 * Math.PI) * radius])).flat(),
  );
  return new Float32BufferAttribute(points, 3);
}

/**
 * This function draws the side of the tube: the word two times, one half turn apart. The x of the picture goes around
 * the tube, and the y goes along it, so the words go down the picture.
 */
function drawSide(canvas: HTMLCanvasElement, options: OrreryOptions, colors: OrreryTheme["tube"]): void {
  const pen = canvas.getContext("2d");
  if (pen === null) return;
  pen.fillStyle = colors.face;
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.fillStyle = colors.ink;
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  // The pixels around the tube and along the tube have different lengths in the scene. The scale makes the letters right.
  const stretch = LABEL.around / (2 * Math.PI * TUBE.radius) / (LABEL.along / (2 * TUBE.half));
  pen.font = `700 ${String(Math.round(LABEL.along * 0.27))}px ${options.font}`;
  for (const at of [0.25, 0.75]) {
    pen.save();
    pen.translate(at * canvas.width, canvas.height / 2);
    pen.scale(stretch, 1);
    pen.rotate(Math.PI / 2);
    pen.fillText(options.word, 0, 0, canvas.height * 0.9);
    pen.restore();
  }
}

/** This function makes the orrery of a scene as the content of a stage. */
export function createOrrery(scene: Scene, options: OrreryOptions): StageContent<MapPick, OrreryTheme> {
  const orrery = orreryOf(scene);
  const { planets } = orrery;
  const root = scene.boxes.find((box) => box.depth === 0);
  const lessMotion = matchMedia("(prefers-reduced-motion: reduce)");

  const canvas = document.createElement("canvas");
  canvas.width = LABEL.around;
  canvas.height = LABEL.along;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const side = new MeshStandardMaterial({ map: texture, roughness: 0.5, metalness: 0 });
  const cap = new MeshStandardMaterial({ roughness: 0.5, metalness: 0 });
  // The axis of the cylinder goes from left to right, so the word reads from left to right.
  const tubeShape = new CylinderGeometry(TUBE.radius, TUBE.radius, 2 * TUBE.half, 64).rotateZ(Math.PI / 2);
  const tube = new Mesh(tubeShape, [side, cap, cap]);
  tube.rotation.order = "YXZ";

  const lineShape = new BufferGeometry();
  lineShape.setAttribute("position", orbitLines(orrery.orbits.map((orbit) => orbit.radius)));
  const lineColor = new LineBasicMaterial({ transparent: true, opacity: 0.7 });
  const lines = new LineSegments(lineShape, lineColor);

  const ball = new SphereGeometry(1, 24, 16);
  const cube = new BoxGeometry(MOON_SIZE, MOON_SIZE, MOON_SIZE);
  const solid = new MeshStandardMaterial({ roughness: 0.6, metalness: 0 });
  const moonCount = planets.reduce((sum, planet) => sum + planet.moons, 0);
  const planetMesh = new InstancedMesh(ball, solid, Math.max(planets.length, 1));
  const moonMesh = new InstancedMesh(cube, solid, Math.max(moonCount, 1));
  planetMesh.count = planets.length;
  moonMesh.count = moonCount;
  planetMesh.frustumCulled = false;
  moonMesh.frustumCulled = false;

  const centers = planets.map(() => new Vector3());
  const matrix = new Matrix4();
  const color = new Color();
  let clock = 0;
  let pixelAngle = 0;

  const place = (): void => {
    let moon = 0;
    planets.forEach((planet, index) => {
      const at = planetAt(orrery, planet, clock);
      centers[index]?.set(at.x, at.y, at.z);
      planetMesh.setMatrixAt(index, matrix.makeScale(planet.radius, planet.radius, planet.radius).setPosition(at.x, at.y, at.z));
      for (let one = 0; one < planet.moons; one += 1) {
        const off = moonAt(planet, one, clock);
        moonMesh.setMatrixAt(moon, matrix.makeTranslation(at.x + off.x, at.y + off.y, at.z + off.z));
        moon += 1;
      }
    });
    planetMesh.instanceMatrix.needsUpdate = true;
    moonMesh.instanceMatrix.needsUpdate = true;
  };
  place();

  const half = orrery.reach;
  return {
    objects: [tube, lines, planetMesh, moonMesh],
    extent: {
      center: { x: 0, y: 0, z: 0 },
      // The points lie on the outer circle, so the whole orbit fits in the picture.
      corners: Array.from({ length: EXTENT_PARTS }, (_, part) => (part / EXTENT_PARTS) * 2 * Math.PI).flatMap((angle) => [-1, 1].map((y) => ({ x: Math.cos(angle) * half, y: y * TUBE.radius, z: Math.sin(angle) * half }))),
      minDistance: 2 * TUBE.half,
    },
    has: (record) => record === root?.id || planets.some((planet) => planet.box.id === record),
    pick(ray) {
      let found: { readonly record: string; readonly value: MapPick; readonly distance: number } | undefined;
      const hit = root === undefined ? undefined : ray.intersectObject(tube, false)[0];
      if (hit !== undefined && root !== undefined) found = { record: root.id, value: { box: root, items: [], stack: false }, distance: hit.distance };
      planets.forEach((planet, index) => {
        const center = centers[index];
        if (center === undefined) return;
        const distance = ray.ray.origin.distanceTo(center);
        const reach = Math.max(planet.reach, PICK_PIXELS * pixelAngle * distance);
        if (ray.ray.distanceSqToPoint(center) > reach * reach || (found !== undefined && found.distance <= distance)) return;
        found = { record: planet.box.id, value: planet.value, distance };
      });
      return found;
    },
    paint(theme, highlight) {
      let moon = 0;
      planets.forEach((planet, index) => {
        const level = highlight(planet.box.id);
        const lit = level === 2 ? theme.selected : level === 1 ? theme.hovered : undefined;
        planetMesh.setColorAt(index, color.set(lit ?? theme.planet));
        for (let one = 0; one < planet.moons; one += 1) {
          moonMesh.setColorAt(moon, color.set(lit ?? theme.satellite));
          moon += 1;
        }
      });
      if (planetMesh.instanceColor !== null) planetMesh.instanceColor.needsUpdate = true;
      if (moonMesh.instanceColor !== null) moonMesh.instanceColor.needsUpdate = true;
      lineColor.color.set(theme.orbit);
      cap.color.set(theme.tube.cap);
      drawSide(canvas, options, theme.tube);
      texture.needsUpdate = true;
    },
    step(frame) {
      pixelAngle = (2 * Math.tan((frame.fieldOfView * Math.PI) / 360)) / Math.max(frame.height, 1);
      // The first picture has no time, and a person who asks for less motion gets no motion.
      if (!frame.settle && !lessMotion.matches) clock += frame.seconds;
      place();
      // The word points at the camera: the turn around the vertical axis, and the slope of the camera above the orbits.
      const eye = frame.camera.position;
      const slope = Math.atan2(eye.y, Math.hypot(eye.x, eye.z));
      tube.rotation.set(Math.PI / 2 - slope - Math.PI * tubeTurns(clock, easeInOut), Math.atan2(eye.x, eye.z), 0);
      return !lessMotion.matches;
    },
    dispose() {
      for (const one of [tubeShape, lineShape, ball, cube, side, cap, lineColor, solid, texture, planetMesh, moonMesh]) one.dispose();
    },
  };
}
