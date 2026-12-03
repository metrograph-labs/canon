/**
 * The view of the map of homes. ireko lays out the boxes and draws them (`mountSvg`), with pan and zoom.
 *
 * - A click or a tap on a box selects its record. A drag pans the view, so a drag selects nothing.
 * - The selection marks the box and each box of a related record.
 * - The colors follow the theme of the page. A change of the theme draws the view again.
 */
import { rectCenter, toRect } from "@mark1russell7/layout-contract";
import { layout, type Layout } from "ireko";
import { darkTheme, lightTheme, type Theme } from "ireko/render";
import { mountSvg, type Renderer } from "ireko/svg";
import { graphInput, relatedBoxes, type Canon } from "./model.ts";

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
function themeOfPage(): Partial<Theme> {
  const base = isDark() ? darkTheme : lightTheme;
  return { ...base, fontFamily: getComputedStyle(document.body).fontFamily || base.fontFamily };
}

/** This function mounts the graph in `host`. `onPick` gets the id of each box that the visitor selects. */
export function mountGraph(host: HTMLElement, canon: Canon, onPick: (id: string) => void): GraphView {
  const placed: Layout = layout(graphInput(canon));
  const boxes = new Set(placed.nodes.map((node) => node.id));
  let selected: string | undefined;
  let renderer: Renderer | undefined;

  const draw = (): void => {
    const view = renderer?.viewport.get();
    renderer?.destroy();
    renderer = mountSvg(host, { theme: themeOfPage(), duration: 0, fit: view === undefined });
    renderer.update(placed);
    if (view) renderer.viewport.set(view);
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
      if (box && renderer) {
        const rect = renderer.element.getBoundingClientRect();
        // Show the box with some of its neighbors. The rectangle is at least the view at the zoom MAX_ZOOM, so the zoom stays below it.
        const pad = Math.max(box.width, box.height) * 1.5;
        const width = Math.max(box.width + 2 * pad, rect.width / MAX_ZOOM);
        const height = Math.max(box.height + 2 * pad, rect.height / MAX_ZOOM);
        const center = rectCenter(toRect(box));
        renderer.viewport.fit({ x: center.x - width / 2, y: center.y - height / 2, width, height }, rect.width, rect.height, 0);
      }
    },
    fit() {
      renderer?.fit();
    },
  };
}
