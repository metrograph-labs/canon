/**
 * The stills of the 3D map (roadmap C69): pictures of the globe as SVG, with no browser. The kernel page shows a still
 * under the word (roadmap C102). It stays when the browser has no WebGL 2 (roadmap C104).
 * - `drawGlobeStill` of `@mark1russell7/visuals/globe-still` draws each still (roadmap C124). It uses the camera of a stage.
 * - The still has the view, the grid and the colors of the live globe (`globe-view.ts`, `scene-colors.ts`). So the live
 *   globe comes in over the still with no jump.
 * - The build draws four stills: wide and tall, each in the light theme and the dark theme.
 */
import { drawGlobeStill, type GlobeStill } from "@mark1russell7/visuals/globe-still";
import { globeAreas } from "./globe-data.ts";
import { FIELD_OF_VIEW, GLOBE_GRID, GLOBE_HOME, globeColorsOf, globeViewAt } from "./globe-view.ts";
import { SCENE_COLORS, type SceneColorTheme } from "./scene-colors.ts";
import { packageBoxes, type Scene } from "./stack.ts";

/**
 * The theme of a still. Each still has the colors of one theme. An `img` or a CSS picture cannot see the theme of its
 * page, so the page chooses the still of its theme (roadmap C102).
 */
export type StillTheme = SceneColorTheme;

/** The two themes, in the order of the files of the build. */
export const STILL_THEMES: readonly StillTheme[] = ["light", "dark"];

/**
 * The shape of each still, as its width divided by its height. The box of the map on the kernel page has this shape, and
 * the live globe fills that box. A tall still is for a phone. The shapes are near the shapes of the old stills of the flat map.
 */
export const STILL_ASPECT = { wide: 2.3, tall: 0.56 } as const;

/**
 * The most boxes of packages that a still draws (roadmap C115). The still is the first picture of the page, so its size
 * must not grow with the records. With more packages, each one is only some pixels wide. The still then shows the homes
 * and the areas, and the live globe adds the packages.
 */
export const STILL_PACKAGES = 2_000;

/** This function gives the scene that a still draws: with no package when the map has more than `STILL_PACKAGES` of them. */
export function stillScene(scene: Scene): Scene {
  const packages = new Set(packageBoxes(scene));
  return packages.size <= STILL_PACKAGES ? scene : { ...scene, boxes: scene.boxes.filter((box) => !packages.has(box)) };
}

/** This function draws the still of the globe of `scene` in the colors of `theme`. */
export function stillOf(scene: Scene, tall: boolean, theme: StillTheme): GlobeStill {
  const colors = globeColorsOf((name) => SCENE_COLORS[theme][name]);
  const aspect = tall ? STILL_ASPECT.tall : STILL_ASPECT.wide;
  return drawGlobeStill(globeAreas(stillScene(scene)), globeViewAt(GLOBE_HOME), colors, { fieldOfView: FIELD_OF_VIEW, aspect, grid: GLOBE_GRID });
}

/** This function gives the name of the file of a still under `map/`, for example `still-tall-dark.svg`. */
export function stillFile(tall: boolean, theme: StillTheme): string {
  return `${tall ? "still-tall" : "still"}-${theme}.svg`;
}

/** The rule of the dark theme of the site: the choice of the visitor first, else the theme of the system. */
const DARK_RULES = [':root[data-theme="dark"] .kernel .still', '@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .kernel .still'] as const;

/**
 * This function gives the CSS of the still on the kernel page (roadmap C102). The CSS gives the picture and the aspect
 * ratio of the still for each width and each theme. It uses the rules of the theme of `kernel.css`. The browser loads only
 * the picture of the rule that applies. The still fills the width and keeps its height under 60 percent of the screen.
 *
 * `base` is the base path of the site. `wide` and `tall` are the view boxes of the two stills.
 */
export function stillCss(base: string, wide: readonly number[], tall: readonly number[]): string {
  const rules = (isTall: boolean, box: readonly number[]): string => {
    const [width = 1, height = 1] = box.slice(2);
    const url = (theme: StillTheme): string => `background-image:url("${base}map/${stillFile(isTall, theme)}")`;
    return [
      `.kernel .still{aspect-ratio:${width} / ${height};width:min(calc(100vw - 4rem),56rem,calc(60dvh * ${width} / ${height}));${url("light")}}`,
      `${DARK_RULES[0]}{${url("dark")}}`,
      `${DARK_RULES[1]}{${url("dark")}}}`,
    ].join("\n");
  };
  return `${rules(false, wide)}\n@media (max-width:40rem){\n${rules(true, tall)}\n}`;
}
