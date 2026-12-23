/**
 * The scene of the 3D map (roadmap C69), from the records of the ontology. The build makes it one time, so the home page
 * gets the boxes and the stacks as data and does not load the layout code.
 * - The boxes are the boxes of the flat map: the same ireko layout of the same input.
 * - Each box goes on whole pixels by its edges, so two boxes that touch still touch.
 * - Each claimable target goes on a spot: its area box, or else its home box. A target with no spot is `loose`.
 * - The rows of the open targets go stack by stack, from the tallest stack. Thus a box reads only a few files of rows.
 */
import type { TargetRecord } from "@mark1russell7/canon-ontology/targets";
import { snapRect, toRect } from "@mark1russell7/layout-contract";
import { textOf } from "@mark1russell7/optional/read";
import { stackOrder } from "@mark1russell7/visuals/slabs";
import { layout } from "ireko";
import { type Canon, graphInput } from "./model.ts";
import { labelOf, type Scene, type SceneNode, type SceneTarget } from "./stack.ts";

/** The scene of the build: the scene of the page, and the target of each place of the rows. */
export interface BuiltScene extends Scene {
  readonly rows: readonly TargetRecord[];
}

/** This function gives the id of the box of the home repository `owner/name` in the layout. */
function homeBox(home: string): string {
  return `repository.${home.split("/").join(".")}`;
}

/** This function builds the scene of the 3D map from the model of the records. */
export function buildScene(model: Canon): BuiltScene {
  const placed = layout(graphInput(model));
  const boxes: SceneNode[] = placed.nodes.map((n) => ({
    id: n.id,
    label: n.label,
    kind: textOf(n.data, "kind") ?? "package",
    depth: n.depth,
    ...snapRect(toRect(n)),
  }));
  const ids = new Set(boxes.map((n) => n.id));
  const stacks = new Map<string, TargetRecord[]>();
  const loose: TargetRecord[] = [];
  for (const target of model.targets) {
    const { attrs } = target;
    if (!attrs.claimable) continue;
    const spot = attrs.area !== undefined && ids.has(attrs.area) ? attrs.area : ids.has(homeBox(attrs.home)) ? homeBox(attrs.home) : undefined;
    const stack = spot === undefined ? loose : (stacks.get(spot) ?? []);
    stack.push(target);
    if (spot !== undefined) stacks.set(spot, stack);
  }
  const bounds = { width: Math.round(placed.bounds.width), height: Math.round(placed.bounds.height) };
  const rows: TargetRecord[] = [];
  const place = (targets: readonly TargetRecord[]): SceneTarget[] => targets.map((target) => ({ at: rows.push(target) - 1 }));
  const order = stackOrder({ bounds, boxes, stacks: Object.fromEntries(stacks) }, labelOf);
  const placedStacks = Object.fromEntries(order.map((spot) => [spot, place(stacks.get(spot) ?? [])]));
  return { bounds, boxes, stacks: placedStacks, loose: place(loose), targets: model.targets.length, rows };
}
