/**
 * The scene of the 3D map (roadmap C69). Each box of the flat map is a slab, and a stack of cubes shows its open
 * targets. The build, the still and the live view use this one module. It imports only types, so it adds no other code
 * to a page.
 * - A box holds its children 24 units in from its top-left corner. The header band above the children stays free.
 * - So the stack stands at the east end of that band, and its cubes do not cut into a child box.
 * - The home of these marks is `@mark1russell7/visuals` (roadmap C77). This copy ends when canon imports them from there.
 */
import type { TargetFacts } from "./model.ts";

/** The height of one slab. */
export const LEVEL = 10;

/** The height of one target in a stack. */
export const STEP = 20;

/** The offset from the east edge and the north edge, and the size of the footprint of a stack. */
export const STACK = { dx: 8, dz: 3, w: 36, d: 18 } as const;

/** A box of the layout of the flat map: its id, label, kind, depth, corner and size. The y of the map is z in the scene. */
export interface SceneNode {
  readonly id: string;
  readonly label: string;
  readonly kind: string;
  readonly depth: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** An open target of the scene: the facts of its row, and its gap. */
export interface SceneTarget extends TargetFacts {
  readonly gap: string;
}

/**
 * The scene: the bounds of the layout, its boxes, the stack of each spot and the count of all targets. The open targets
 * with no spot are `loose`. A loose target has no box on the map, but the list of all open targets shows it.
 */
export interface Scene {
  readonly bounds: { readonly width: number; readonly height: number };
  readonly nodes: readonly SceneNode[];
  readonly stacks: Readonly<Record<string, readonly SceneTarget[]>>;
  readonly loose: readonly SceneTarget[];
  /** The ids of the open targets in the order of the ontology. The smaller targets come first. */
  readonly open: readonly string[];
  readonly targets: number;
}

/** The word for each kind of box. */
export const KIND_WORDS: Readonly<Record<string, string>> = { repository: "home", group: "group", area: "area", package: "package", root: "map" };

/** This function gives the words of a count of open targets. */
export function countWords(count: number): string {
  return count === 0 ? "no open target" : count === 1 ? "1 open target" : `${count} open targets`;
}

/** This function gives the words of the targets that wait, or an empty text when no target waits. */
export function waitWords(waits: number): string {
  return waits <= 0 ? "" : waits === 1 ? "1 more target waits for the maintainer or for other targets." : `${waits} more targets wait for the maintainer or for other targets.`;
}

/** This function gives each open target of the scene, in the order of `open`: the targets of the stacks and the loose targets. */
export function openTargets(scene: Scene): SceneTarget[] {
  const byId = new Map([...Object.values(scene.stacks).flat(), ...scene.loose].map((target) => [target.id, target]));
  return scene.open.flatMap((id) => byId.get(id) ?? []);
}

/** The footprint of a stack on the ground: x and z of its corner, its width w and its depth d. */
export interface Footprint {
  readonly x: number;
  readonly z: number;
  readonly w: number;
  readonly d: number;
}

/** This function gives the footprint of the stack of the box `n`, at the east end of its header band. */
export function footprint(n: SceneNode): Footprint {
  return { x: n.x + n.w - STACK.dx - STACK.w, z: n.y + STACK.dz, w: STACK.w, d: STACK.d };
}

/** This function tells if the box `outer` holds the box `inner` on the ground. A box holds itself. */
export function holds(outer: SceneNode, inner: SceneNode): boolean {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
}

/** A stack that cuts into a child box: the spot of the stack, its count of targets and the id of the child box. */
export interface StackOverlap {
  readonly spot: string;
  readonly count: number;
  readonly child: string;
}

/**
 * The probe of the class "a mark on a box cuts into a child box". This function gives each stack whose footprint overlaps
 * a deeper box inside its own box. An empty list passes. A stack on a spot that is not a box of the scene is an overlap
 * with the child "missing".
 */
export function stackOverlaps(scene: Scene): StackOverlap[] {
  const byId = new Map(scene.nodes.map((n) => [n.id, n]));
  const out: StackOverlap[] = [];
  for (const [spot, list] of Object.entries(scene.stacks)) {
    const n = byId.get(spot);
    if (n === undefined) {
      out.push({ spot, count: list.length, child: "missing" });
      continue;
    }
    const f = footprint(n);
    for (const m of scene.nodes) {
      if (m === n || m.depth <= n.depth) continue;
      const inside = holds(n, m);
      const cuts = f.x < m.x + m.w && m.x < f.x + f.w && f.z < m.y + m.h && m.y < f.z + f.d;
      if (inside && cuts) out.push({ spot, count: list.length, child: m.id });
    }
  }
  return out;
}

/** This function gives the spots of the stacks in the order of the keys: the tallest stack first, then by the label of its box. */
export function spotOrder(scene: Scene): string[] {
  const label = new Map(scene.nodes.map((n) => [n.id, n.label]));
  return Object.entries(scene.stacks)
    .filter(([spot]) => label.has(spot))
    .sort(([a, x], [b, y]) => y.length - x.length || ((label.get(a) ?? "") < (label.get(b) ?? "") ? -1 : 1))
    .map(([spot]) => spot);
}

/**
 * This function gives the open targets of the box `node`. These are the targets of its own stack and of each stack on
 * a box that it holds, in the order of `spotOrder`. The box of the root gives each target of the map (roadmap C104).
 */
export function targetsUnder(scene: Scene, node: SceneNode): SceneTarget[] {
  const byId = new Map(scene.nodes.map((n) => [n.id, n]));
  return spotOrder(scene).flatMap((spot) => {
    const box = byId.get(spot);
    return box !== undefined && box.depth >= node.depth && holds(node, box) ? (scene.stacks[spot] ?? []) : [];
  });
}

/** This function gives the height where each stack starts: the top of the deepest slab. Thus the tops of all stacks compare. */
export function stackBase(scene: Scene): number {
  return (Math.max(...scene.nodes.map((n) => n.depth)) + 1) * LEVEL;
}

/** A point of the scene: x to the east, y up, z to the south. */
export interface ScenePoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** This function adds the 8 corners of a box of the scene to `out`. */
function addBox(out: ScenePoint[], x: number, z: number, w: number, d: number, y0: number, y1: number): void {
  for (const px of [x, x + w]) for (const py of [y0, y1]) for (const pz of [z, z + d]) out.push({ x: px, y: py, z: pz });
}

/**
 * This function gives the corners of each box that the view draws: each slab, and each stack with its plinth.
 * A view fit to these corners has no empty room above the board. The box of the scene at the height of the tallest stack has it.
 */
export function drawnCorners(scene: Scene): ScenePoint[] {
  const out: ScenePoint[] = [];
  for (const n of scene.nodes) addBox(out, n.x, n.y, n.w, n.h, n.depth * LEVEL, (n.depth + 1) * LEVEL);
  const base = stackBase(scene);
  const byId = new Map(scene.nodes.map((n) => [n.id, n]));
  for (const [id, targets] of Object.entries(scene.stacks)) {
    const n = byId.get(id);
    if (n === undefined) continue;
    const f = footprint(n);
    addBox(out, f.x, f.z, f.w, f.d, (n.depth + 1) * LEVEL, base + targets.length * STEP);
  }
  return out;
}
