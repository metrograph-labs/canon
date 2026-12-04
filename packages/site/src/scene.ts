/**
 * The scene of the 3D map (roadmap C69), from the records of the ontology. The build makes it one time, so the home page
 * gets the boxes and the stacks as data and does not load the layout code.
 * - The boxes are the boxes of the flat map: the same ireko layout of the same input.
 * - Each box goes on whole pixels by its edges, so two boxes that touch still touch.
 * - Each claimable target goes on a spot: its area box, or else its home box. A target with no spot counts in `off`.
 */
import type { EntityRecord } from "@mark1russell7/canon-ontology/targets";
import { snapRect, toRect } from "@mark1russell7/layout-contract";
import { textOf } from "@mark1russell7/optional/read";
import { layout } from "ireko";
import { canonOf, factsOf, graphInput } from "./model.ts";
import type { Scene, SceneNode, SceneTarget } from "./stack.ts";

/** This function gives the id of the box of the home repository `owner/name` in the layout. */
function homeBox(home: string): string {
  return `repository.${home.split("/").join(".")}`;
}

/** This function builds the scene of the 3D map from the records of the ontology. */
export function buildScene(records: readonly EntityRecord[]): Scene {
  const model = canonOf(records);
  const placed = layout(graphInput(model));
  const boxes: SceneNode[] = placed.nodes.map((n) => ({
    id: n.id,
    label: n.label,
    kind: textOf(n.data, "kind") ?? "package",
    depth: n.depth,
    ...snapRect(toRect(n)),
  }));
  const ids = new Set(boxes.map((n) => n.id));
  const stacks = new Map<string, SceneTarget[]>();
  const loose: SceneTarget[] = [];
  const open: string[] = [];
  for (const target of model.targets) {
    const { attrs } = target;
    if (!attrs.claimable) continue;
    const spot = attrs.area !== undefined && ids.has(attrs.area) ? attrs.area : ids.has(homeBox(attrs.home)) ? homeBox(attrs.home) : undefined;
    const facts: SceneTarget = { ...factsOf(model, target), gap: attrs.gap };
    open.push(target.id);
    if (spot === undefined) loose.push(facts);
    else stacks.set(spot, [...(stacks.get(spot) ?? []), facts]);
  }
  const bounds = { width: Math.round(placed.bounds.width), height: Math.round(placed.bounds.height) };
  return { bounds, boxes, stacks: Object.fromEntries(stacks), loose, open, targets: model.targets.length };
}
