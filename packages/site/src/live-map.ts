/**
 * The live 3D map in a page (roadmap C69, C104): the stage of the map, its views and its colors. The map page and the
 * live scene of the home page use this one module.
 * - The 3D view has the camera of the still: `STILL_WIDE` on a wide screen and `STILL_TALL` on a phone. So the live map
 *   comes in over the still with no jump.
 * - The colors come from the CSS variables of the page, so the map follows the light and dark themes.
 */
import { fitView, type StageView } from "@mark1russell7/visuals";
import { createStage, type Stage } from "@mark1russell7/visuals/three";
import { mapContent, type MapPick, type MapTheme } from "./map-content.ts";
import type { Scene } from "./stack.ts";
import { STILL_TALL, STILL_WIDE } from "./still.ts";

const DEG = Math.PI / 180;

/** The space around the map in a view, as a factor of the distance. */
export const MAP_MARGIN = 1.02;

/** The word for each kind of box. */
export const KIND_WORDS: Readonly<Record<string, string>> = { repository: "home", group: "group", area: "area", package: "package", root: "map" };

/** This function gives the words of a count of open targets. */
export function countWords(count: number): string {
  return count === 0 ? "no open target" : count === 1 ? "1 open target" : `${count} open targets`;
}

/** The colors of the page, from its CSS, so the map follows the light and dark themes. */
export function themeOf(): MapTheme {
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

/**
 * This function gives the angles of the camera of the still. A still looks `pitch` degrees down. The stage measures its
 * polar angle from the vertical axis. `turn` adds degrees around the vertical axis.
 */
export function stillAngles(tall: boolean, turn = 0): { readonly polar: number; readonly azimuth: number } {
  const camera = tall ? STILL_TALL : STILL_WIDE;
  return { polar: (90 - camera.pitch) * DEG, azimuth: (camera.yaw + turn) * DEG };
}

/** This function gives the 3D view of the map: the camera of the still, with `turn` degrees around the vertical axis. */
export function tiltView(tall: boolean, turn = 0): StageView {
  return fitView(stillAngles(tall, turn), MAP_MARGIN);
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
export function startMap(root: HTMLElement, scene: Scene, start: MapStart): Stage<MapPick, MapTheme> | undefined {
  return createStage(root, {
    content: mapContent(scene, () => root.clientHeight, start.fieldOfView),
    theme: themeOf(),
    label: start.label,
    views: { tilt: tiltView(start.tall), flat: fitView({ polar: 0.001, azimuth: 0 }, MAP_MARGIN) },
    home: "tilt",
    keys: start.keys,
    fieldOfView: start.fieldOfView,
    onHover: start.onHover,
    onSelect: start.onSelect,
  });
}
