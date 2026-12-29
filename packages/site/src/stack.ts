/**
 * The scene of the 3D map (roadmap C69): the board of slabs of canon, with the words of its targets. The build, the still
 * and the live view use this one module. It imports only types, so it adds no other code to a page.
 * - The marks of a board are in `@mark1russell7/visuals/slabs`: the slabs, the stacks, their order and their probes (roadmap C106).
 * - This module keeps only the data of canon: the label and the kind of each box, and the open targets of each stack.
 */
import type { SlabBoard, SlabBox } from "@mark1russell7/visuals/slabs";

/** A box of the layout of the flat map: a slab box with its label and its kind. The y of the map is z in the scene. */
export interface SceneNode extends SlabBox {
  readonly label: string;
  readonly kind: string;
}

/**
 * An open target of the scene: its place in the rows of all open targets. The rows are in files, so the scene does not
 * hold a title or an id (roadmap C122).
 */
export interface SceneTarget {
  readonly at: number;
}

/**
 * The scene: a board of slabs with the stack of each spot, and the count of all targets. The open targets with no spot
 * are `loose`. A loose target has no box on the map, but the list of all open targets shows it.
 */
export interface Scene extends SlabBoard<SceneNode, SceneTarget> {
  readonly loose: readonly SceneTarget[];
  readonly targets: number;
}

/**
 * The data of the scene in the scripts of the page (roadmap C122): the count of each stack, and not its targets. The
 * places of the targets go through the stacks in order, then through the loose targets.
 */
export interface SceneData extends Pick<Scene, "bounds" | "targets"> {
  /** The boxes of the scripts: each box that is not in `inner`. */
  readonly boxes: readonly SceneNode[];
  /**
   * The count of the boxes of packages that follow a box, by the id of that box (roadmap C115). These boxes are in files,
   * because their count grows with the records. No target stands on one of them, so only the 3D map needs them.
   */
  readonly inner: Readonly<Record<string, number>>;
  /** The name of the folder of the boxes of the packages. */
  readonly packages: string;
  /** The count of the open targets of each stack, by the id of its box, in the order of the rows. */
  readonly stacks: Readonly<Record<string, number>>;
  readonly loose: number;
  /** The name of the folder of the rows. */
  readonly rows: string;
}

/**
 * This function tells if the box at the place `at` goes into a file: the box of a package with no stack. The first box
 * stays in the scripts, because each count of `inner` belongs to a box before.
 */
function inFile(scene: Scene, box: SceneNode, at: number): boolean {
  return at > 0 && box.kind === "package" && !Object.hasOwn(scene.stacks, box.id);
}

/** This function gives the boxes of the packages that go into files, in the order of the scene. */
export function packageBoxes(scene: Scene): SceneNode[] {
  return scene.boxes.filter((box, at) => inFile(scene, box, at));
}

/** This function gives the data of a scene, with the names of the folders of its rows and of its packages. */
export function dataOfScene(scene: Scene, rows: string, packages: string): SceneData {
  const { bounds, targets } = scene;
  const boxes: SceneNode[] = [];
  const inner: Record<string, number> = {};
  for (const [at, box] of scene.boxes.entries()) {
    const before = boxes.at(-1);
    if (before !== undefined && inFile(scene, box, at)) inner[before.id] = (inner[before.id] ?? 0) + 1;
    else boxes.push(box);
  }
  const stacks = Object.fromEntries(Object.entries(scene.stacks).map(([box, stack]) => [box, stack.length]));
  return { bounds, boxes, inner, packages, stacks, loose: scene.loose.length, targets, rows };
}

/** This function gives the count of the boxes of packages in the files of a scene. */
export function packageCount(data: SceneData): number {
  return Object.values(data.inner).reduce((sum, count) => sum + count, 0);
}

/**
 * This function puts the boxes of the packages into the scene of the scripts, each at its place in the scene of the
 * build. It throws when the count of the boxes is wrong, because a map with a wrong box is worse than the still.
 */
export function withPackages(scene: Scene, data: SceneData, packages: readonly SceneNode[]): Scene {
  const count = packageCount(data);
  if (packages.length !== count) throw new Error(`The files have ${String(packages.length)} boxes of packages, and the scene has ${String(count)}.`);
  let at = 0;
  const boxes = scene.boxes.flatMap((box) => [box, ...packages.slice(at, (at += data.inner[box.id] ?? 0))]);
  return { ...scene, boxes };
}

/** This function gives the scene of its data with no box of a package in a file: each target gets its place in the rows. */
export function sceneOfData(data: SceneData): Scene {
  let at = 0;
  const take = (count: number): SceneTarget[] => Array.from({ length: count }, () => ({ at: at++ }));
  const stacks = Object.fromEntries(Object.entries(data.stacks).map(([box, count]) => [box, take(count)]));
  return { bounds: data.bounds, boxes: data.boxes, stacks, loose: take(data.loose), targets: data.targets };
}

/** The word for each kind of box. */
export const KIND_WORDS: Readonly<Record<string, string>> = { repository: "home", group: "group", area: "area", package: "package", root: "map" };

/** This function gives the label of a box. The order of the stacks uses it when two stacks have the same height. */
export function labelOf(node: SceneNode): string {
  return node.label;
}

/** This function gives the words of a count of open targets. */
export function countWords(count: number): string {
  return count === 0 ? "no open target" : count === 1 ? "1 open target" : `${count} open targets`;
}

/** This function gives the words of the targets that wait, or an empty text when no target waits. */
export function waitWords(waits: number): string {
  return waits <= 0 ? "" : waits === 1 ? "1 more target waits for the maintainer or for other targets." : `${waits} more targets wait for the maintainer or for other targets.`;
}

/** The open targets of one box in the order of the rows: the first place, and the place after the last. */
export interface TargetGroup {
  readonly label: string;
  readonly from: number;
  readonly to: number;
}

/** The words for the open targets that have no box on the map. */
export const LOOSE_LABEL = "No box on the map";

/** This function gives the groups of the rows: one for each box with open targets, then one for the loose targets. */
export function targetGroups(scene: Scene): TargetGroup[] {
  const labels = new Map(scene.boxes.map((box) => [box.id, labelOf(box)]));
  const stacks = Object.entries(scene.stacks).map(([box, stack]) => [labels.get(box) ?? box, stack.length] as const);
  let from = 0;
  return [...stacks, [LOOSE_LABEL, scene.loose.length] as const]
    .map(([label, count]) => ({ label, from, to: (from += count) }))
    .filter((group) => group.to > group.from);
}

/** This function gives each open target of the scene, in the order of the rows: the targets of the stacks, then the loose targets. */
export function openTargets(scene: Scene): SceneTarget[] {
  return [...Object.values(scene.stacks).flat(), ...scene.loose];
}
