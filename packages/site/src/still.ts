/**
 * The stills of the 3D map (roadmap C69): orthographic pictures of the scene as SVG, with no browser. The kernel page
 * shows a still under the word (roadmap C102). It stays when the browser has no WebGL 2 (roadmap C104).
 * - `drawStill` of `@mark1russell7/visuals/slabs` draws each still (roadmap C106). This module gives the colors of canon.
 * - The build draws four stills: wide and tall, each in the light theme and the dark theme.
 */
import { drawStill, SLAB_ANGLES, type Still, type StillColors } from "@mark1russell7/visuals/slabs";
import type { Scene } from "./stack.ts";

/**
 * The theme of a still. Each still has the colors of one theme. An `img` or a CSS picture cannot see the theme of its
 * page, so the page chooses the still of its theme (roadmap C102).
 */
export type StillTheme = "light" | "dark";

/**
 * The colors of the faces in each theme: one tone for each depth of box, and the stacks. In the dark theme, each level
 * is a clear step lighter than its parent, and each top face has a thin light edge. So the map does not sink into the dark page.
 */
export const STILL_COLORS: Readonly<Record<StillTheme, StillColors>> = {
  light: {
    levels: [
      { top: "#ecece8", south: "#d6d6d0", side: "#d6d6d0" },
      { top: "#e0e0db", south: "#c4c4bd", side: "#cfcfc9" },
      { top: "#d2d2cc", south: "#b5b5ad", side: "#c1c1ba" },
      { top: "#c5c5be", south: "#a6a69e", side: "#b3b3ab" },
    ],
    stack: { top: "#5a76dd", south: "#2346c4", side: "#1a379f" },
    line: { color: "#fbfbfa", opacity: 0.55 },
  },
  dark: {
    levels: [
      { top: "#2a2a27", south: "#1e1e1c", side: "#1e1e1c" },
      { top: "#373733", south: "#262624", side: "#2e2e2b" },
      { top: "#46463f", south: "#30302d", side: "#3a3a36" },
      { top: "#58584f", south: "#3c3c38", side: "#48483f" },
    ],
    stack: { top: "#d6e6ff", south: "#8ab8ff", side: "#5f8fe0" },
    line: { color: "#161615", opacity: 0.55 },
    edge: { color: "#fff", opacity: 0.08 },
  },
};

/** The two themes, in the order of the files of the build. */
export const STILL_THEMES: readonly StillTheme[] = ["light", "dark"];

/**
 * This function draws the still of `scene` in the colors of `theme`. A tall still is for a phone: the long side of the map
 * goes down the screen. The live map has the same cameras, so it comes in over the still with no jump.
 */
export function stillOf(scene: Scene, tall: boolean, theme: StillTheme): Still {
  return drawStill(scene, tall ? SLAB_ANGLES.tall : SLAB_ANGLES.wide, STILL_COLORS[theme]);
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
