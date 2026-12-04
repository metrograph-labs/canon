/**
 * The view and the colors of the globe of the home page (roadmap C113, C124). The live globe and its still use them. So
 * the still agrees with the first picture of the live globe, and the live globe comes in over the still with no jump.
 * This module imports no three.js: the build draws the still in Node.js.
 */
import type { StageView } from "@mark1russell7/visuals";
import { globeView, type GlobeStillColors, type GlobeStyle } from "@mark1russell7/visuals/globe-still";
import type { LatLon } from "./globe-data.ts";
import type { SceneColorName } from "./scene-colors.ts";

/** The place below the camera of the first view. It is north of the middle of the map, so the camera looks down on the satellites. */
export const GLOBE_HOME: LatLon = { lat: 22, lon: 0 };

/** The latitudes that the camera stays in when it turns to a home. A camera over a pole turns badly. */
const CAMERA_LAT = 40;

/** The cap of the globe that a view shows, in degrees: a half of the ball. */
const GLOBE_CAP = 90;

/** The space around the cap, as a factor of the height of the camera above the surface. The satellites and the comets are in it. */
const GLOBE_MARGIN = 1.5;

/** The vertical angle of the picture, in degrees. The flat map, the globe and its still use the same angle. */
export const FIELD_OF_VIEW = 18;

/** The angle between two lines of the grid of the globe, in degrees. */
export const GLOBE_GRID = 15;

/** This function gives the view of the globe from above a place, with room for the satellites and the comets. */
export function globeViewAt(place: LatLon): StageView {
  return globeView({ lat: Math.max(-CAMERA_LAT, Math.min(CAMERA_LAT, place.lat)), lon: place.lon }, GLOBE_CAP, GLOBE_MARGIN);
}

/**
 * This function gives the colors of the ball, its grid, its shade and its areas from the colors of the scene. The live
 * globe reads each color from the CSS of the page. The still reads it from `SCENE_COLORS`.
 */
export function globeColorsOf(color: (name: SceneColorName) => string): GlobeStillColors {
  const level = (fill: string): GlobeStyle => ({ fill, line: color("line") });
  return {
    ball: color("l0"),
    grid: color("line"),
    shade: color("ground"),
    styles: { "level-1": level(color("l1")), "level-2": level(color("l2")), "level-3": level(color("l3")) },
    other: level(color("l1")),
  };
}
