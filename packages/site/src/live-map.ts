/**
 * The slab parts of the live scene (roadmap C69, C104, C113): the value of a pick and the colors of the slabs. The flat
 * map of the live globe is the content `slabContent` of `@mark1russell7/visuals/three` (roadmap C106). `live-globe.ts`
 * starts it. The colors come from the CSS variables of the page, so the map follows the light and dark themes.
 */
import type { SlabPick, SlabTheme } from "@mark1russell7/visuals/three";
import type { SceneNode, SceneTarget } from "./stack.ts";

/** The value of a pick: the box, the open targets of its stack, and true for a pick on the stack, not on the slab. */
export type MapPick = SlabPick<SceneNode, SceneTarget>;

/** The colors of the page, from its CSS, so the map follows the light and dark themes. */
export function themeOf(): SlabTheme {
  const css = getComputedStyle(document.documentElement);
  const value = (name: string): string => css.getPropertyValue(name).trim();
  return {
    sky: value("--sky"),
    ground: value("--ground"),
    levels: [value("--l0"), value("--l1"), value("--l2"), value("--l3")],
    stack: value("--press"),
    hover: value("--hover"),
    pick: value("--pick"),
  };
}
