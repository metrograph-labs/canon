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
export interface SceneData extends Pick<Scene, "bounds" | "boxes" | "targets"> {
  /** The count of the open targets of each stack, by the id of its box, in the order of the rows. */
  readonly stacks: Readonly<Record<string, number>>;
  readonly loose: number;
  /** The name of the folder of the rows. */
  readonly rows: string;
}

/** This function gives the data of a scene, with the name of the folder of its rows. */
export function dataOfScene(scene: Scene, rows: string): SceneData {
  const { bounds, boxes, targets } = scene;
  const stacks = Object.fromEntries(Object.entries(scene.stacks).map(([box, stack]) => [box, stack.length]));
  return { bounds, boxes, stacks, loose: scene.loose.length, targets, rows };
}

/** This function gives the scene of its data: each target gets its place in the rows. */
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

/** This function gives each open target of the scene, in the order of the rows: the targets of the stacks, then the loose targets. */
export function openTargets(scene: Scene): SceneTarget[] {
  return [...Object.values(scene.stacks).flat(), ...scene.loose];
}
