/**
 * The live globe of the home page (roadmap C113): the stage of the globe and of the flat map, its views and its colors.
 * - The 3D view is a globe. The boxes of the flat map wrap around a ball (`globe-data.ts`). The open targets circle
 *   above their stacks as satellites, a cup stands on a home for each closed target, and each run is a comet.
 * - The flat view is the flat map of slabs from above (roadmap C104), with a stack of cubes for each spot.
 * - The colors come from the CSS variables of the page, so the scene follows the light and dark themes.
 */
import { fitView, type StageView } from "@mark1russell7/visuals";
import { createGlobe, GLOBE_POLAR, globeView, type GlobeStyle, type GlobeTheme } from "@mark1russell7/visuals/globe";
import { createComets, createCups, createSatellites, type OrbitTheme } from "@mark1russell7/visuals/orbits";
import { SLAB_ANGLES, SLAB_MARGIN } from "@mark1russell7/visuals/slabs";
import { createStage, slabContent, stackContents, type SlabTheme, type Stage, type StageContent } from "@mark1russell7/visuals/three";
import { cupAnchors, globeAreas, type LatLon, satelliteAnchors, type Sky, stackPlaces } from "./globe-data.ts";
import { themeOf, type MapPick } from "./live-map.ts";
import type { Scene } from "./stack.ts";

/** The colors of the scene: the slabs of the flat map, the globe and the marks that move around it. */
export type SceneTheme = SlabTheme & GlobeTheme & OrbitTheme;

/** The two views of the scene: the globe, and the flat map from above. */
export type SceneView = "globe" | "flat";

/** The place below the camera of the first view. It is north of the middle of the map, so the camera looks down on the satellites. */
export const GLOBE_HOME: LatLon = { lat: 22, lon: 0 };

/** The latitudes that the camera stays in when it turns to a home. A camera over a pole turns badly. */
const CAMERA_LAT = 40;

/** The cap of the globe that a view shows, in degrees: a half of the ball. */
const GLOBE_CAP = 90;

/** The space around the cap, as a factor of the height of the camera above the surface. The satellites and the comets are in it. */
const GLOBE_MARGIN = 1.5;

/** The vertical angle of the picture, in degrees. The flat map and the globe use the same angle. */
export const FIELD_OF_VIEW = 18;

/** This function gives the view of the globe from above a place, with room for the satellites and the comets. */
export function globeViewAt(place: LatLon): StageView {
  return globeView({ lat: Math.max(-CAMERA_LAT, Math.min(CAMERA_LAT, place.lat)), lon: place.lon }, GLOBE_CAP, GLOBE_MARGIN);
}

/** The angles of the flat map in a tall picture: from above, with the turn of the tall still, so the long side goes down. */
const FLAT_TALL = { polar: SLAB_ANGLES.flat.polar, azimuth: SLAB_ANGLES.tall.azimuth } as const;

/** The view of the flat map: from above. In a tall picture, as on a phone, the long side of the map goes down the screen. */
export const FLAT_VIEW: StageView = (frame) => fitView(frame.aspect < 1 ? FLAT_TALL : SLAB_ANGLES.flat, SLAB_MARGIN)(frame);

/** The colors of the page, from its CSS, so the scene follows the light and dark themes. */
export function sceneThemeOf(): SceneTheme {
  const css = getComputedStyle(document.documentElement);
  const value = (name: string): string => css.getPropertyValue(name).trim();
  const level = (fill: string): GlobeStyle => ({ fill, line: value("--line") });
  return {
    ...themeOf(),
    ball: value("--l0"),
    grid: value("--line"),
    shade: value("--ground"),
    styles: { "level-1": level(value("--l1")), "level-2": level(value("--l2")), "level-3": level(value("--l3")) },
    other: level(value("--l1")),
    hovered: value("--hover"),
    selected: value("--pick"),
    satellite: value("--press"),
    landed: value("--landed"),
    trail: [value("--trail-1"), value("--trail-2"), value("--trail-3")],
    cup: value("--cup"),
  };
}

/** The start of a live globe: its name for a screen reader and what a pointer does. */
export interface GlobeStart {
  readonly label: string;
  readonly onHover?: ((pick: MapPick | undefined) => void) | undefined;
  readonly onSelect?: ((pick: MapPick | undefined) => void) | undefined;
}

/** A live globe in a page: its stage, and the change between the globe and the flat map. */
export interface LiveGlobe {
  readonly stage: Stage<MapPick, SceneTheme>;
  /** This function gives the view that the stage shows. */
  view(): SceneView;
  /** This function shows the globe or the flat map. The stage keeps its selection. */
  show(view: SceneView): void;
  /**
   * This function selects a box, or no box, as `select` of the stage does. With `turn`, the globe also turns to the stack
   * of the box. The flat map does not turn.
   */
  select(box: string | undefined, turn?: boolean): void;
  /** This function puts the camera above a longitude, at the latitude of the first view. The turn of the page uses it. */
  turn(lon: number): void;
}

/**
 * This function starts the live globe of `scene` and its `sky` in the container `root`, and gives undefined when the
 * browser has no WebGL 2.
 */
export function startGlobe(root: HTMLElement, scene: Scene, sky: Sky, start: GlobeStart): LiveGlobe | undefined {
  const height = (): number => root.clientHeight;
  const places = stackPlaces(scene);
  const globeContent = (): StageContent<MapPick, SceneTheme> =>
    stackContents<MapPick, SceneTheme>([
      createGlobe<MapPick>({ areas: globeAreas(scene), grid: 15 }),
      createCups<MapPick>({ anchors: cupAnchors(scene, sky.cups), radius: 1 }),
      createSatellites<MapPick>({ anchors: satelliteAnchors(scene), radius: 1 }),
      createComets({ radius: 1, tails: sky.tails }),
    ]);
  const flatContent = (): StageContent<MapPick, SceneTheme> => slabContent(scene, { height, fieldOfView: FIELD_OF_VIEW });
  const stage = createStage<MapPick, SceneTheme>(root, {
    content: globeContent(),
    theme: sceneThemeOf(),
    label: start.label,
    views: { globe: globeViewAt(GLOBE_HOME), flat: FLAT_VIEW },
    home: "globe",
    fieldOfView: FIELD_OF_VIEW,
    polar: GLOBE_POLAR,
    pan: false,
    onHover: start.onHover,
    onSelect: start.onSelect,
  });
  if (stage === undefined) return undefined;
  let shown: SceneView = "globe";
  let selected: string | undefined;
  return {
    stage,
    view: () => shown,
    show(view) {
      if (view === shown) {
        stage.setView(view === "globe" ? globeViewAt(GLOBE_HOME) : FLAT_VIEW, true);
        return;
      }
      shown = view;
      stage.setContent(view === "globe" ? globeContent() : flatContent());
      stage.select(selected);
      stage.setView(view === "globe" ? globeViewAt(places.get(selected ?? "") ?? GLOBE_HOME) : FLAT_VIEW, false);
    },
    select(box, turn = false) {
      selected = box;
      stage.select(box);
      const place = places.get(box ?? "");
      if (turn && shown === "globe" && place !== undefined) stage.setView(globeViewAt(place), true);
    },
    turn(lon) {
      if (shown === "globe") stage.setView(globeViewAt({ lat: GLOBE_HOME.lat, lon }), false);
    },
  };
}
