/**
 * The still of the 3D map (roadmap C69): an orthographic picture of the scene as SVG, with no browser. The kernel page
 * shows it as the link to the 3D map (roadmap C102). The map page shows it when the browser has no WebGL 2.
 * - Each box of the layout is a slab one level above its parent. Each spot carries a stack of one cube for each open target.
 * - Each stack starts at one height, on a plinth in the color of its box.
 * - The build draws four stills: `STILL_WIDE` for a wide screen and `STILL_TALL` for a phone, each in the light theme and the dark theme.
 */
import { footprint, LEVEL, STEP, stackBase, type Scene, type SceneNode } from "./stack.ts";

/** The camera of the still for a wide screen: 22 degrees around the vertical axis and 35 degrees down. */
export const STILL_WIDE = { yaw: 22, pitch: 35 } as const;

/** The camera of the still for a phone: the long side of the map goes down the screen. */
export const STILL_TALL = { yaw: 90, pitch: 62 } as const;

type Point = readonly [number, number];

/** The three faces of a box that the camera sees. */
interface Faces {
  readonly top: Point[];
  readonly south: Point[];
  readonly side: Point[];
}

/** A face set to paint, with its class and its nearness to the camera. */
interface Piece {
  readonly cls: string;
  readonly f: Faces;
  readonly order: number;
}

/** The class of the slab of each kind of box. */
const LEVEL_CLASS: Readonly<Record<string, string>> = { root: "r", repository: "h", group: "h", area: "a", package: "p" };

/**
 * The theme of a still. Each still has the colors of one theme. An `img` or a CSS picture cannot see the theme of its
 * page, so the page chooses the still of its theme (roadmap C102).
 */
export type StillTheme = "light" | "dark";

/**
 * The motion of a still: each stack rises from its plinth one time when the picture loads, in three groups. A picture
 * of a page plays the animation with no script. With reduced motion, the stacks do not move.
 */
const MOTION = `
.k{transform-box:fill-box;transform-origin:50% 100%;animation:u .7s cubic-bezier(.2,.9,.3,1.15) both}
.k:nth-child(3n){animation-delay:.14s}.k:nth-child(3n+1){animation-delay:.28s}
@keyframes u{from{transform:scaleY(0);opacity:0}}
@media (prefers-reduced-motion:reduce){.k{animation:none}}`.trim();

/**
 * The colors of the faces in each theme. In the dark theme, each level is a clear step lighter than its parent, and
 * each top face has a thin light edge. So the map does not sink into the dark page.
 */
const STYLE: Readonly<Record<StillTheme, string>> = {
  light: `
.r.t{fill:#ecece8}.r.f,.r.s{fill:#d6d6d0}
.h.t{fill:#e0e0db}.h.f{fill:#c4c4bd}.h.s{fill:#cfcfc9}
.a.t{fill:#d2d2cc}.a.f{fill:#b5b5ad}.a.s{fill:#c1c1ba}
.p.t{fill:#c5c5be}.p.f{fill:#a6a69e}.p.s{fill:#b3b3ab}
.k .t{fill:#5a76dd}.k .f{fill:#2346c4}.k .s{fill:#1a379f}.k .l{fill:none;stroke:#fbfbfa;stroke-opacity:.55;stroke-width:2}
${MOTION}`.trim(),
  dark: `
.r.t{fill:#2a2a27}.r.f,.r.s{fill:#1e1e1c}
.h.t{fill:#373733}.h.f{fill:#262624}.h.s{fill:#2e2e2b}
.a.t{fill:#46463f}.a.f{fill:#30302d}.a.s{fill:#3a3a36}
.p.t{fill:#58584f}.p.f{fill:#3c3c38}.p.s{fill:#48483f}
.r.t,.h.t,.a.t,.p.t{stroke:#fff;stroke-opacity:.08;stroke-width:1;vector-effect:non-scaling-stroke}
.k .t{fill:#d6e6ff}.k .f{fill:#8ab8ff}.k .s{fill:#5f8fe0}.k .l{fill:none;stroke:#161615;stroke-opacity:.55;stroke-width:2}
${MOTION}`.trim(),
};

/** The two themes, in the order of the files of the build. */
export const STILL_THEMES: readonly StillTheme[] = ["light", "dark"];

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

/** The SVG of a still and its facts. */
export interface Still {
  readonly svg: string;
  readonly viewBox: readonly number[];
  readonly stacks: number;
  readonly paths: number;
}

/**
 * This function draws the still of `scene` from the camera at `yawDeg` around the vertical axis and `pitchDeg` down, in
 * the colors of `theme`.
 */
export function drawStill(scene: Scene, yawDeg: number, pitchDeg: number, theme: StillTheme): Still {
  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  // The point on the picture of a point of the scene: x to the east, z to the south, y up.
  const project = (x: number, y: number, z: number): Point => [x * cy - z * sy, (x * sy + z * cy) * sp - y * cp];
  // The nearness of a point to the camera, for the order of the paint.
  const near = (x: number, y: number, z: number): number => (x * sy + z * cy) * cp + y * sp;
  const fmt = (n: number): string => Math.round(n).toString();
  const poly = (pts: readonly Point[]): string => "M" + pts.map(([u, v]) => `${fmt(u)} ${fmt(v)}`).join("L") + "Z";
  // The camera sees the top, the south face and the east face (yaw >= 0) or the west face.
  const faces = (x: number, z: number, w: number, d: number, y0: number, y1: number): Faces => ({
    top: [project(x, y1, z), project(x + w, y1, z), project(x + w, y1, z + d), project(x, y1, z + d)],
    south: [project(x, y1, z + d), project(x + w, y1, z + d), project(x + w, y0, z + d), project(x, y0, z + d)],
    side: yaw >= 0
      ? [project(x + w, y1, z), project(x + w, y1, z + d), project(x + w, y0, z + d), project(x + w, y0, z)]
      : [project(x, y1, z), project(x, y1, z + d), project(x, y0, z + d), project(x, y0, z)],
  });

  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  const grow = (f: Faces): void => {
    for (const [u, v] of [...f.top, ...f.south, ...f.side]) {
      minU = Math.min(minU, u); maxU = Math.max(maxU, u); minV = Math.min(minV, v); maxV = Math.max(maxV, v);
    }
  };
  const byLevel = new Map<number, Piece[]>();
  const add = (depth: number, piece: Piece): void => {
    const list = byLevel.get(depth) ?? [];
    list.push(piece);
    byLevel.set(depth, list);
  };

  for (const n of scene.nodes) {
    const y0 = n.depth * LEVEL, y1 = y0 + LEVEL;
    const f = faces(n.x, n.y, n.w, n.h, y0, y1);
    grow(f);
    add(n.depth, { cls: LEVEL_CLASS[n.kind] ?? "p", f, order: near(n.x + n.w / 2, y1, n.y + n.h / 2) });
  }

  // The plinth of each stack: one piece at each level above its box, in the color of its box, drawn with the boxes of that level.
  const base = stackBase(scene);
  const nodeById = new Map(scene.nodes.map((n) => [n.id, n]));
  const spots: { n: SceneNode; count: number }[] = [];
  for (const [id, targets] of Object.entries(scene.stacks)) {
    const n = nodeById.get(id);
    if (n !== undefined) spots.push({ n, count: targets.length });
  }
  for (const { n } of spots) {
    const { x, z, w, d } = footprint(n);
    for (let depth = n.depth + 1; (depth + 1) * LEVEL <= base; depth++) {
      add(depth, { cls: LEVEL_CLASS[n.kind] ?? "p", f: faces(x, z, w, d, depth * LEVEL, (depth + 1) * LEVEL), order: near(x + w / 2, (depth + 1) * LEVEL, z + d / 2) });
    }
  }

  // One path for each face class of each level. Boxes of one level do not overlap on the ground, so one path keeps the order.
  const parts: string[] = [];
  for (const depth of [...byLevel.keys()].sort((a, b) => a - b)) {
    const list = (byLevel.get(depth) ?? []).sort((a, b) => a.order - b.order);
    const classes = [...new Set(list.map((b) => b.cls))];
    for (const [face, key] of [["s", "side"], ["f", "south"], ["t", "top"]] as const) {
      for (const cls of classes) parts.push(`<path class="${cls} ${face}" d="${list.filter((b) => b.cls === cls).map((b) => poly(b.f[key])).join("")}"/>`);
    }
  }

  // The stacks, from the back to the front. Each stack is one box with a line between its cubes.
  const stacks = spots
    .map(({ n, count }) => ({ ...footprint(n), count }))
    .sort((a, b) => near(a.x + a.w / 2, base, a.z + a.d / 2) - near(b.x + b.w / 2, base, b.z + b.d / 2));
  for (const s of stacks) {
    const f = faces(s.x, s.z, s.w, s.d, base, base + s.count * STEP);
    grow(f);
    const lines: string[] = [];
    for (let i = 1; i < s.count; i++) {
      const y = base + i * STEP;
      const a = project(s.x, y, s.z + s.d), b = project(s.x + s.w, y, s.z + s.d);
      const c = yaw >= 0 ? project(s.x + s.w, y, s.z) : project(s.x, y, s.z);
      lines.push(yaw >= 0 ? `M${fmt(a[0])} ${fmt(a[1])}L${fmt(b[0])} ${fmt(b[1])}L${fmt(c[0])} ${fmt(c[1])}` : `M${fmt(c[0])} ${fmt(c[1])}L${fmt(a[0])} ${fmt(a[1])}L${fmt(b[0])} ${fmt(b[1])}`);
    }
    parts.push(`<g class="k"><path class="s" d="${poly(f.side)}"/><path class="f" d="${poly(f.south)}"/><path class="t" d="${poly(f.top)}"/>${lines.length > 0 ? `<path class="l" d="${lines.join("")}"/>` : ""}</g>`);
  }

  const pad = 12;
  const viewBox = [minU - pad, minV - pad, maxU - minU + 2 * pad, maxV - minV + 2 * pad].map((n) => Math.round(n));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox.join(" ")}" width="${viewBox[2]}" height="${viewBox[3]}"><style>${STYLE[theme]}</style>${parts.join("")}</svg>`;
  return { svg, viewBox, stacks: stacks.length, paths: parts.length };
}

