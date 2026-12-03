/**
 * The first view of the map, and the view of a selection, at a zoom where a person reads the labels (roadmap C33).
 *
 * The whole map at the width of a phone gives labels of less than 2 px. Thus the zoom of a view is not less than the zoom that
 * gives each label `MIN_LABEL_PX`. A target that is larger than the screen at that zoom shows its top-left part,
 * where its label is. The button "Show all" keeps the whole map at any zoom.
 */
import type { Rect } from "ireko";

/** The smallest size in px of a label on the screen that a person reads with no zoom. */
export const MIN_LABEL_PX = 12;

/** The size in px of the screen area of the map. */
export interface Screen {
  readonly width: number;
  readonly height: number;
}

/** The input of `readableView`. */
export interface ViewTarget {
  /** The box that the view must show. */
  readonly focus: Rect;
  /** A larger rectangle around `focus` that the view shows when it fits. With no value, it is `focus`. */
  readonly context?: Rect;
  /** The size in layout units of a label at the zoom 1. */
  readonly fontSize: number;
  /** The largest zoom of the view. */
  readonly maxZoom: number;
  /** The space in px between the target and the edge of the screen. */
  readonly padding?: number;
}

/**
 * This function gives the rectangle of the layout that the screen shows, with the same aspect as the screen.
 * The zoom is the zoom that fits the context, but at least the zoom of a readable label and at most `maxZoom`.
 * The view centers the context if it fits, else the focus if it fits, else it shows the top-left part of the focus.
 */
export function readableView(target: ViewTarget, screen: Screen): Rect {
  const { focus, fontSize, maxZoom, padding = 16 } = target;
  const context = target.context ?? focus;
  const fitOf = (rect: Rect): number =>
    Math.min(Math.max(1, screen.width - 2 * padding) / rect.width, Math.max(1, screen.height - 2 * padding) / rect.height);
  const readable = MIN_LABEL_PX / fontSize;
  const zoom = Math.min(maxZoom, Math.max(fitOf(context), readable));
  const width = screen.width / zoom;
  const height = screen.height / zoom;
  const margin = padding / zoom;
  const fits = (rect: Rect): boolean => rect.width + 2 * margin <= width + 1e-9 && rect.height + 2 * margin <= height + 1e-9;
  const shown = fits(context) ? context : focus;
  const along = (start: number, size: number, view: number): number =>
    size + 2 * margin <= view + 1e-9 ? start + size / 2 - view / 2 : start - margin;
  return { x: along(shown.x, shown.width, width), y: along(shown.y, shown.height, height), width, height };
}
