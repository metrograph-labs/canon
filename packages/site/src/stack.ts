/**
 * The scene of the 3D map (roadmap C69): the board of slabs of canon, with the words of its targets. The build, the still
 * and the live view use this one module. It imports only types, so it adds no other code to a page.
 * - The marks of a board are in `@mark1russell7/visuals/slabs`: the slabs, the stacks, their order and their probes (roadmap C106).
 * - This module keeps only the data of canon: the label and the kind of each box, and the open targets of each stack.
 */
import type { SlabBoard, SlabBox } from "@mark1russell7/visuals/slabs";
import type { TargetFacts } from "./model.ts";

/** A box of the layout of the flat map: a slab box with its label and its kind. The y of the map is z in the scene. */
export interface SceneNode extends SlabBox {
  readonly label: string;
  readonly kind: string;
}

/** An open target of the scene: the facts of its row, and its gap. */
export interface SceneTarget extends TargetFacts {
  readonly gap: string;
}

/**
 * The scene: a board of slabs with the stack of each spot, and the count of all targets. The open targets with no spot
 * are `loose`. A loose target has no box on the map, but the list of all open targets shows it.
 */
export interface Scene extends SlabBoard<SceneNode, SceneTarget> {
  readonly loose: readonly SceneTarget[];
  /** The ids of the open targets in the order of the ontology. The smaller targets come first. */
  readonly open: readonly string[];
  readonly targets: number;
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

/** This function gives each open target of the scene, in the order of `open`: the targets of the stacks and the loose targets. */
export function openTargets(scene: Scene): SceneTarget[] {
  const byId = new Map([...Object.values(scene.stacks).flat(), ...scene.loose].map((target) => [target.id, target]));
  return scene.open.flatMap((id) => byId.get(id) ?? []);
}
