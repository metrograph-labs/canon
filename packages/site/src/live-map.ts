/**
 * The live 3D map in a page (roadmap C69, C104): the stage of the map, its views and its colors. The live scene of the
 * home page uses this module.
 * - The content of the stage is `slabContent` of `@mark1russell7/visuals/three` (roadmap C106).
 * - The 3D view has the camera of the still: `SLAB_ANGLES.wide` on a wide screen and `SLAB_ANGLES.tall` on a phone. So
 *   the live map comes in over the still with no jump.
 * - The colors come from the CSS variables of the page, so the map follows the light and dark themes.
 */
import { fitView, type StageView } from "@mark1russell7/visuals";
import { SLAB_ANGLES, SLAB_MARGIN } from "@mark1russell7/visuals/slabs";
import { createStage, slabContent, type SlabPick, type SlabTheme, type Stage } from "@mark1russell7/visuals/three";
import type { Scene, SceneNode, SceneTarget } from "./stack.ts";

const DEG = Math.PI / 180;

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

/** This function gives the 3D view of the map: the camera of the still, with `turn` degrees around the vertical axis. */
export function tiltView(tall: boolean, turn = 0): StageView {
  const angles = tall ? SLAB_ANGLES.tall : SLAB_ANGLES.wide;
  return fitView({ polar: angles.polar, azimuth: angles.azimuth + turn * DEG }, SLAB_MARGIN);
}

/** The start of a live map: the shape of its view, its name for a screen reader and what a pointer does. */
export interface MapStart {
  /** This value is true for a phone: the long side of the map goes down the screen. */
  readonly tall: boolean;
  readonly label: string;
  /** The vertical angle of the picture in degrees. A small angle gives the look of the still. */
  readonly fieldOfView?: number | undefined;
  /** The name of the view of a key, for example `{ f: "flat" }`. */
  readonly keys?: Readonly<Record<string, string>> | undefined;
  readonly onHover?: ((pick: MapPick | undefined) => void) | undefined;
  readonly onSelect?: ((pick: MapPick | undefined) => void) | undefined;
}

/**
 * This function starts the live map of `scene` in the container `root`, and gives undefined when the browser has no
 * WebGL 2. The map has two views: `tilt`, the camera of the still, and `flat`, from above.
 */
export function startMap(root: HTMLElement, scene: Scene, start: MapStart): Stage<MapPick, SlabTheme> | undefined {
  const height = (): number => root.clientHeight;
  return createStage(root, {
    content: slabContent(scene, start.fieldOfView === undefined ? { height } : { height, fieldOfView: start.fieldOfView }),
    theme: themeOf(),
    label: start.label,
    views: { tilt: tiltView(start.tall), flat: fitView(SLAB_ANGLES.flat, SLAB_MARGIN) },
    home: "tilt",
    keys: start.keys,
    fieldOfView: start.fieldOfView,
    onHover: start.onHover,
    onSelect: start.onSelect,
  });
}
