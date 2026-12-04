/**
 * This module gives the content of the stage of the 3D map (roadmap C69). It has two instanced meshes of three.js: the
 * slabs of the boxes and the stacks of open targets. It is a sketch of two marks of `@mark1russell7/visuals`: a slab (a box of a layout, one
 * level above its parent) and a stack (one cube for each open target on a spot). The marks move to visuals in C77.
 */
import type { StageTheme } from "@mark1russell7/visuals";
import { FIELD_OF_VIEW, type StageContent, type StagePick } from "@mark1russell7/visuals/three";
import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3 } from "three";
import { drawnCorners, footprint, LEVEL, STACK, STEP, stackBase, type Scene, type SceneNode, type SceneTarget } from "./stack.ts";

/** The colors of the map: the four levels of slabs, the stacks, the record under the pointer and the selected record. */
export interface MapTheme extends StageTheme {
  readonly levels: readonly [string, string, string, string];
  readonly stack: string;
  readonly hover: string;
  readonly pick: string;
}

/** The value of a pick: the box and the open targets of its stack. The field `stack` is true for a pick on the stack, not on the slab. */
export interface MapPick {
  readonly node: SceneNode;
  readonly targets: readonly SceneTarget[];
  readonly stack: boolean;
}

/** The pick radius of a stack on the screen, in pixels: half of a 44 px touch target. A stack at 390 px is approximately 6 px wide. */
const PICK_RADIUS = 22;

const DEG = Math.PI / 180;

/** A cube of a stack: its spot and its center. */
interface Cube {
  readonly spot: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** The axis of a stack, for the pick radius. */
interface Column {
  readonly pick: MapPick;
  readonly bottom: Vector3;
  readonly top: Vector3;
}

/**
 * This function makes the content of the stage for a scene. For the pick radius of a thin stack, `height` gives the
 * height of the picture in CSS pixels. `fieldOfView` gives the vertical angle of the picture in degrees.
 */
export function mapContent(scene: Scene, height: () => number, fieldOfView: number = FIELD_OF_VIEW): StageContent<MapPick, MapTheme> {
  const byId = new Map(scene.nodes.map((n) => [n.id, n]));
  const spots = Object.entries(scene.stacks).flatMap(([spot, targets]) => {
    const node = byId.get(spot);
    return node === undefined ? [] : [{ node, targets }];
  });
  const geometry = new BoxGeometry(1, 1, 1);
  const matrix = new Matrix4();
  // Each stack starts at one height. A plinth in the color of its box lifts it from the top of its box.
  const base = stackBase(scene);
  const plinths = spots.map((s) => s.node).filter((n) => (n.depth + 1) * LEVEL < base);
  const slabMaterial = new MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  const slabs = new InstancedMesh(geometry, slabMaterial, scene.nodes.length + plinths.length);
  scene.nodes.forEach((n, i) => {
    matrix.makeScale(n.w, LEVEL, n.h).setPosition(n.x + n.w / 2, n.depth * LEVEL + LEVEL / 2, n.y + n.h / 2);
    slabs.setMatrixAt(i, matrix);
  });
  plinths.forEach((n, j) => {
    const f = footprint(n);
    const from = (n.depth + 1) * LEVEL;
    matrix.makeScale(f.w, base - from, f.d).setPosition(f.x + f.w / 2, from + (base - from) / 2, f.z + f.d / 2);
    slabs.setMatrixAt(scene.nodes.length + j, matrix);
  });

  const cubes: Cube[] = [];
  const columns: Column[] = [];
  for (const { node, targets } of spots) {
    const f = footprint(node);
    const x = f.x + f.w / 2;
    const z = f.z + f.d / 2;
    targets.forEach((_, k) => cubes.push({ spot: node.id, x, y: base + k * STEP + STEP / 2, z }));
    columns.push({ pick: { node, targets, stack: true }, bottom: new Vector3(x, base, z), top: new Vector3(x, base + targets.length * STEP, z) });
  }
  const stackMaterial = new MeshStandardMaterial({ roughness: 0.55, metalness: 0 });
  const stacks = new InstancedMesh(geometry, stackMaterial, cubes.length);
  cubes.forEach((c, i) => {
    matrix.makeScale(STACK.w, STEP - 3, STACK.d).setPosition(c.x, c.y, c.z);
    stacks.setMatrixAt(i, matrix);
  });

  const pickOf = (node: SceneNode, stack: boolean): MapPick => ({ node, targets: scene.stacks[node.id] ?? [], stack });
  const near = new Vector3();
  const color = new Color();
  return {
    objects: [slabs, stacks],
    // The corners of each drawn box. A fit to them leaves no empty room above the board.
    extent: { corners: drawnCorners(scene), center: { x: scene.bounds.width / 2, y: 0, z: scene.bounds.height / 2 } },
    has: (record) => byId.has(record),
    pick(ray): StagePick<MapPick> | undefined {
      const cube = ray.intersectObject(stacks)[0];
      const hit = cube?.instanceId === undefined ? undefined : cubes[cube.instanceId];
      const hitNode = hit === undefined ? undefined : byId.get(hit.spot);
      if (cube !== undefined && hitNode !== undefined) return { record: hitNode.id, value: pickOf(hitNode, true), distance: cube.distance };
      // A thin stack is hard to hit. Each stack whose axis passes within the pick radius of the ray wins over a slab.
      const perPixel = (fieldOfView * DEG) / Math.max(1, height());
      let best: { column: Column; angle: number; along: number } | undefined;
      for (const column of columns) {
        const squared = ray.ray.distanceSqToSegment(column.bottom, column.top, undefined, near);
        const along = near.distanceTo(ray.ray.origin);
        const angle = Math.sqrt(squared) / along;
        if (angle <= PICK_RADIUS * perPixel && (best === undefined || angle < best.angle)) best = { column, angle, along };
      }
      if (best !== undefined) return { record: best.column.pick.node.id, value: best.column.pick, distance: best.along };
      const slab = ray.intersectObject(slabs)[0];
      if (slab?.instanceId === undefined) return undefined;
      const node = slab.instanceId < scene.nodes.length ? scene.nodes[slab.instanceId] : plinths[slab.instanceId - scene.nodes.length];
      return node === undefined ? undefined : { record: node.id, value: pickOf(node, false), distance: slab.distance };
    },
    paint(theme, highlight) {
      const tone = (record: string, rest: string): Color => {
        const level = highlight(record);
        return color.set(level === 2 ? theme.pick : level === 1 ? theme.hover : rest);
      };
      scene.nodes.forEach((n, i) => slabs.setColorAt(i, tone(n.id, theme.levels[Math.min(n.depth, 3)] ?? theme.levels[3])));
      plinths.forEach((n, j) => slabs.setColorAt(scene.nodes.length + j, tone(n.id, theme.levels[Math.min(n.depth, 3)] ?? theme.levels[3])));
      cubes.forEach((c, i) => stacks.setColorAt(i, tone(c.spot, theme.stack)));
      if (slabs.instanceColor !== null) slabs.instanceColor.needsUpdate = true;
      if (stacks.instanceColor !== null) stacks.instanceColor.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      slabMaterial.dispose();
      stackMaterial.dispose();
    },
  };
}
