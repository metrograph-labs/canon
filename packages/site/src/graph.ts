/**
 * The view of the map of homes. ireko lays out the boxes and draws them (`mountSvg`), with pan and zoom.
 *
 * - A click or a tap on a box selects its record. A drag pans the view, so a drag selects nothing.
 * - The selection marks the box and each box of a related record.
 * - The colors follow the theme of the page. A change of the theme draws the view again.
 * - The first view shows the largest home at a zoom where a person reads the labels (C33). "Show all" fits the whole map.
 */
import { layout, type Layout, type Rect } from "ireko";
import { darkTheme, lightTheme, type Theme } from "ireko/render";
import { mountSvg, type Renderer } from "ireko/svg";
import { graphInput, largestHome, relatedBoxes, type Canon } from "./model.ts";
import { readableView } from "./view.ts";

/** The most distance in px that a pointer moves in a click. A longer move is a drag. */
const CLICK_SLOP = 4;
/** The largest zoom of a selection. A larger zoom shows only a part of one box. */
const MAX_ZOOM = 1.5;

/** The view of the graph. */
export interface GraphView {
  /** This function marks the record `id` and its related boxes, and shows the box of the record. */
  select(id: string | undefined): void;
  /** This function makes the whole map fill the view. */
  fit(): void;
}

/** This function tells if the page shows the dark theme: the choice of the visitor, else the theme of the system. */
function isDark(): boolean {
  const theme = document.documentElement.dataset["theme"];
  if (theme === "dark" || theme === "light") return theme === "dark";
  return matchMedia("(prefers-color-scheme: dark)").matches;
}

/** This function gives the theme of ireko for the page, with the font of the page. */
function themeOfPage(): Theme {
  const base = isDark() ? darkTheme : lightTheme;
  return { ...base, fontFamily: getComputedStyle(document.body).fontFamily || base.fontFamily };
}

/** This function mounts the graph in `host`. `onPick` gets the id of each box that the visitor selects. */
export function mountGraph(host: HTMLElement, canon: Canon, onPick: (id: string) => void): GraphView {
  const input = graphInput(canon);
  const placed: Layout = layout(input);
  const home = largestHome(input);
  const boxes = new Set(placed.nodes.map((node) => node.id));
  let selected: string | undefined;
  let renderer: Renderer | undefined;

  /** This function shows `focus` (and `context` when it fits) at a zoom where the labels are readable. */
  const show = (focus: Rect, context?: Rect): void => {
    if (!renderer) return;
    const rect = renderer.element.getBoundingClientRect();
    const view = readableView({ focus, ...(context ? { context } : {}), fontSize: themeOfPage().fontSize, maxZoom: MAX_ZOOM }, rect);
    renderer.viewport.fit(view, rect.width, rect.height, 0);
  };

  const draw = (): void => {
    const view = renderer?.viewport.get();
    renderer?.destroy();
    const first = view === undefined ? placed.nodes.find((node) => node.id === home) : undefined;
    renderer = mountSvg(host, { theme: themeOfPage(), duration: 0, fit: view === undefined && first === undefined });
    renderer.update(placed);
    if (view) renderer.viewport.set(view);
    else if (first) show(first);
    renderer.select(selected ? relatedBoxes(canon, selected, boxes) : []);
    renderer.element.setAttribute("role", "img");
    renderer.element.setAttribute("aria-label", "The map of homes: each repository holds the areas of its home, and each area holds its packages.");
    let down: { x: number; y: number } | undefined;
    renderer.element.addEventListener("pointerdown", (event) => {
      down = { x: event.clientX, y: event.clientY };
    });
    renderer.element.addEventListener("pointerup", (event) => {
      if (!down || !renderer) return;
      const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
      down = undefined;
      if (moved > CLICK_SLOP) return;
      const rect = renderer.element.getBoundingClientRect();
      const id = renderer.pick({ x: event.clientX - rect.left, y: event.clientY - rect.top });
      if (id !== undefined && id !== "canon") onPick(id);
    });
  };

  draw();
  new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", draw);

  return {
    select(id) {
      selected = id;
      renderer?.select(id ? relatedBoxes(canon, id, boxes) : []);
      const box = id ? placed.nodes.find((node) => node.id === id) : undefined;
      if (box) {
        // Show the box with some of its neighbors when they fit at a readable zoom, else the box alone.
        const pad = Math.max(box.width, box.height) * 1.5;
        show(box, { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad });
      }
    },
    fit() {
      renderer?.fit();
    },
  };
}
