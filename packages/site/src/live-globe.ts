/**
 * The live scene of the home page (roadmap C113, C123): its stage, its views and its colors. The stage shows the
 * globe, the flat map or the orrery.
 * - The 3D view is a globe. The boxes of the flat map wrap around a ball (`globe-data.ts`). The open targets circle
 *   above their stacks as satellites, a cup stands on a home for each closed target, and each run is a comet.
 * - The flat view is the flat map of slabs from above (roadmap C104), with a stack of cubes for each spot.
 * - The orrery has the tube with the word canon at its center, and the homes move in orbits around it (`orrery.ts`).
 * - The colors come from the CSS variables of the page, so the scene follows the light and dark themes.
 * - The view and the colors of the globe are in `globe-view.ts`, so the still of the globe has them too (roadmap C124).
 */
import { fitView, type StageView } from "@mark1russell7/visuals";
import { createGlobe, type GlobeTheme } from "@mark1russell7/visuals/globe";
import { createComets, createCups, createSatellites, type OrbitTheme } from "@mark1russell7/visuals/orbits";
import { SLAB_ANGLES, SLAB_MARGIN } from "@mark1russell7/visuals/slabs";
import { createStage, slabContent, stackContents, type SlabTheme, type Stage, type StageContent } from "@mark1russell7/visuals/three";
import { cupAnchors, globeAreas, satelliteAnchors, type Sky, stackPlaces } from "./globe-data.ts";
import { FIELD_OF_VIEW, GLOBE_GRID, GLOBE_HOME, globeColorsOf, globeViewAt } from "./globe-view.ts";
import { themeOf, type MapPick } from "./live-map.ts";
import { homeBoxes } from "./orrery-data.ts";
import { createOrrery, type OrreryTheme } from "./orrery.ts";
import type { Scene } from "./stack.ts";

/** The colors of the scene: the slabs of the flat map, the globe, the marks that move around it and the orrery. */
export type SceneTheme = SlabTheme & GlobeTheme & OrbitTheme & OrreryTheme;

/** The three views of the scene: the globe, the flat map from above, and the orbits of the homes around the tube. */
export type SceneView = "globe" | "flat" | "orrery";

/** The angles of the flat map in a tall picture: from above, with the turn of the tall still, so the long side goes down. */
const FLAT_TALL = { polar: SLAB_ANGLES.flat.polar, azimuth: SLAB_ANGLES.tall.azimuth } as const;

/** The view of the flat map: from above. In a tall picture, as on a phone, the long side of the map goes down the screen. */
export const FLAT_VIEW: StageView = (frame) => fitView(frame.aspect < 1 ? FLAT_TALL : SLAB_ANGLES.flat, SLAB_MARGIN)(frame);

/** The view of the orrery: from above at a slope, so the orbits are ellipses. In a tall picture, the camera is higher. */
export const ORRERY_VIEW: StageView = (frame) => fitView({ polar: frame.aspect < 1 ? 0.6 : 0.95, azimuth: 0 }, SLAB_MARGIN)(frame);

/** The word of the tube at the center of the orrery. */
const TUBE_WORD = "canon";

/** The colors of the page, from its CSS, so the scene follows the light and dark themes. */
export function sceneThemeOf(): SceneTheme {
  const css = getComputedStyle(document.documentElement);
  const value = (name: string): string => css.getPropertyValue(name).trim();
  return {
    ...themeOf(),
    ...globeColorsOf((name) => value(`--${name}`)),
    hovered: value("--hover"),
    selected: value("--pick"),
    satellite: value("--press"),
    landed: value("--landed"),
    trail: [value("--trail-1"), value("--trail-2"), value("--trail-3")],
    cup: value("--cup"),
    planet: value("--l3"),
    orbit: value("--line"),
    tube: { face: value("--press"), ink: value("--press-ink"), cap: value("--tube-cap") },
  };
}

/** The start of a live globe: its name for a screen reader and what a pointer does. */
export interface GlobeStart {
  readonly label: string;
  readonly onHover?: ((pick: MapPick | undefined) => void) | undefined;
  readonly onSelect?: ((pick: MapPick | undefined) => void) | undefined;
}

/** A live scene in a page: its stage, and the change between its views. */
export interface LiveGlobe {
  readonly stage: Stage<MapPick, SceneTheme>;
  /** This function gives the view that the stage shows. */
  view(): SceneView;
  /** This function shows the globe, the flat map or the orrery. The stage keeps its selection. */
  show(view: SceneView): void;
  /**
   * This function selects a box, or no box, as `select` of the stage does. With `turn`, the globe also turns to the stack
   * of the box. The flat map and the orrery do not turn. The orrery selects the home of the box.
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
      createGlobe<MapPick>({ areas: globeAreas(scene), grid: GLOBE_GRID }),
      createCups<MapPick>({ anchors: cupAnchors(scene, sky.cups), radius: 1 }),
      createSatellites<MapPick>({ anchors: satelliteAnchors(scene), radius: 1 }),
      createComets({ radius: 1, tails: sky.tails }),
    ]);
  const flatContent = (): StageContent<MapPick, SceneTheme> => slabContent(scene, { height, fieldOfView: FIELD_OF_VIEW });
  const homes = homeBoxes(scene);
  const contents: Readonly<Record<SceneView, () => StageContent<MapPick, SceneTheme>>> = {
    globe: globeContent,
    flat: flatContent,
    orrery: () => createOrrery(scene, { word: TUBE_WORD, font: getComputedStyle(root).fontFamily }),
  };
  const stage = createStage<MapPick, SceneTheme>(root, {
    content: globeContent(),
    theme: sceneThemeOf(),
    label: start.label,
    views: { globe: globeViewAt(GLOBE_HOME), flat: FLAT_VIEW, orrery: ORRERY_VIEW },
    home: "globe",
    fieldOfView: FIELD_OF_VIEW,
    onHover: start.onHover,
    onSelect: start.onSelect,
  });
  if (stage === undefined) return undefined;
  let shown: SceneView = "globe";
  let selected: string | undefined;
  const viewOf = (view: SceneView, place = GLOBE_HOME): StageView => (view === "globe" ? globeViewAt(place) : view === "flat" ? FLAT_VIEW : ORRERY_VIEW);
  const shownRecord = (box: string | undefined): string | undefined => (shown === "orrery" && box !== undefined ? (homes.get(box) ?? box) : box);
  return {
    stage,
    view: () => shown,
    show(view) {
      if (view === shown) {
        stage.setView(viewOf(view), true);
        return;
      }
      shown = view;
      stage.setContent(contents[view]());
      stage.select(shownRecord(selected));
      stage.setView(viewOf(view, places.get(selected ?? "")), false);
    },
    select(box, turn = false) {
      selected = box;
      stage.select(shownRecord(box));
      const place = places.get(box ?? "");
      if (turn && shown === "globe" && place !== undefined) stage.setView(globeViewAt(place), true);
    },
    turn(lon) {
      if (shown === "globe") stage.setView(globeViewAt({ lat: GLOBE_HOME.lat, lon }), false);
    },
  };
}
