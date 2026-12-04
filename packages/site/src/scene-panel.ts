/**
 * The panel of the one page (roadmap C104): a list of open targets, or a view, over the map. This module has no 3D code. So
 * the address `?targets` shows the list of all open targets at once, also with no WebGL 2 and with the data saver.
 * - A press on the summary of a row opens the details of its target. Each row has the press Copy.
 * - The board list gives each open target, the smaller targets first, and the count of the targets that wait.
 * - A view shows other parts in place of the list, for example a record of `record-panel.ts`.
 * - The strip of views at the top opens the board list and the views of `views-panel.ts`. These views are the numbers,
 *   the points, the runs and the instructions for an agent.
 * - The press of the theme at the end of the strip sets the next theme: auto, light or dark. The page keeps the choice.
 * - The press × and the key `Esc` close the panel.
 * - The address names the open view of the strip, for example `?targets` or `?points`, so a link can open the view.
 */
import { copyText, h, setupTheme } from "@mark1russell7/site-pages/chrome";
import { scene as built } from "virtual:canon-map";
import { factsText, hasWords, targetPrompt } from "./model.ts";
import { countWords, openTargets, waitWords, type Scene, type SceneTarget } from "./stack.ts";
import { targetRow } from "./target-row.ts";
import "./scene-colors.css";
import "./scene-panel.css";

/** The scene of the build. The plugin of `vite.config.ts` makes it with `buildScene`, so it has the type `Scene`. */
const scene = built as Scene;

/** A list with more targets than this count gets a search field. */
const SEARCH_FROM = 8;

/**
 * The views of the strip, with their words. The search parameter of a view has its name, for example `?points`.
 * `kernel.ts` holds a copy of the names, and a test keeps the two equal.
 */
export const VIEWS = [
  ["targets", "Targets"],
  ["numbers", "Numbers"],
  ["points", "Points"],
  ["runs", "Runs"],
  ["agent", "Agent"],
] as const;

/** The name of a view of the strip. */
export type ViewName = (typeof VIEWS)[number][0];

/** The names of the views of the strip. */
const VIEW_NAMES: readonly string[] = VIEWS.map(([name]) => name);

/** The parts of the panel, and the targets and the note that it shows. */
interface Parts {
  readonly element: HTMLElement;
  readonly name: HTMLElement;
  readonly kind: HTMLElement;
  readonly find: HTMLInputElement;
  readonly list: HTMLElement;
  readonly body: HTMLElement;
  readonly strip: readonly HTMLButtonElement[];
  shown: readonly SceneTarget[];
  note: string;
}

/** The functions that start when the panel closes. */
const closers: (() => void)[] = [];

/** The functions that start with each new view of `showView`. */
const showers: ((box: string | undefined) => void)[] = [];

/** The functions that start when the view of the strip changes. */
const stripWatchers: ((name: ViewName | undefined) => void)[] = [];

/** The view of the strip that the panel shows, or undefined for a list, a view of a record or a closed panel. */
let stripName: ViewName | undefined;

/** The view of the strip that the watchers know. */
let stripTold: ViewName | undefined;

/** The one panel of the page. `showTargets` or `showView` makes it the first time. */
let parts: Parts | undefined;

/**
 * The view that the panel shows: the box of the map that it is about, and its name in the strip. A view of a record has
 * no name. The value is undefined when the panel shows a list.
 */
let view: { readonly box: string | undefined; readonly name: ViewName | undefined } | undefined;

/** This function makes the panel, hidden, at the end of the page. */
function makePanel(): Parts {
  const name = h("h2", { id: "scene-name" });
  const kind = h("p", { class: "kind" });
  const close = h("button", { "type": "button", "class": "close", "aria-label": "Close" }, "×");
  const find = h("input", { "type": "search", "placeholder": "Search these targets", "aria-label": "Search these targets", "autocomplete": "off" });
  const list = h("ol", { class: "rows" });
  const body = h("div", { class: "body", hidden: true });
  const strip = VIEWS.map(([value, words]) => h("button", { "type": "button", "data-view": value }, words));
  const theme = h("button", { type: "button", class: "theme" });
  // A screen reader tells the name and the count of a new panel, not each row.
  const heading = h("div", { "aria-live": "polite", "aria-atomic": "true" }, name, kind);
  const element = h(
    "aside",
    { "class": "panel", "hidden": true, "aria-labelledby": "scene-name" },
    h("nav", { "class": "views", "aria-label": "Views of canon" }, strip, theme),
    h("header", {}, heading, close),
    find,
    list,
    body,
  );
  const made: Parts = { element, name, kind, find, list, body, strip, shown: [], note: "" };

  for (const button of strip) {
    button.addEventListener("click", () => {
      const value = button.dataset["view"] ?? "";
      if (isViewName(value)) openView(value);
    });
  }

  setupTheme(theme, "theme");
  find.addEventListener("input", () => render(made));
  close.addEventListener("click", closePanel);
  list.addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>("button[data-id]");
    const id = button?.dataset["id"];
    if (button && id !== undefined) void copyText(button, targetPrompt({ id }));
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented || element.hidden) return;
    event.preventDefault();
    closePanel();
  });
  document.body.append(element);
  return made;
}

/** This function shows the rows that hold the words of the search field. The note comes after the rows of an empty search. */
function render(made: Parts): void {
  const rows = made.shown.filter((target) => hasWords(factsText(target), made.find.value));
  const note = made.note === "" || made.find.value.trim() !== "" ? [] : [h("li", { class: "note" }, made.note)];
  made.list.replaceChildren(...(rows.length === 0 ? [h("li", { class: "empty" }, "No target has these words.")] : [...rows.map(targetRow), ...note]));
}

/** This function tells if a text is the name of a view of the strip. */
function isViewName(text: string): text is ViewName {
  return VIEW_NAMES.includes(text);
}

/**
 * This function puts the name of the open view of the strip into the address, for example `?points`. With no name, the
 * address has no view. The address keeps the hash `hash`, and with no `hash` it loses its hash. Thus only a view of a
 * record keeps its link. The function adds no history.
 */
function markAddress(name: ViewName | undefined, hash = ""): void {
  const params = new URLSearchParams(location.search);
  const named = VIEW_NAMES.filter((value) => params.has(value));
  if (named.join() === (name ?? "") && location.hash === hash) return;
  for (const value of VIEW_NAMES) params.delete(value);
  const rest = params.toString();
  const search = name === undefined ? (rest === "" ? "" : `?${rest}`) : `?${rest === "" ? "" : `${rest}&`}${name}`;
  history.replaceState(history.state, "", `${location.pathname}${search}${hash}`);
}

/** This function marks the open view in the strip, and a wide panel for a view of the strip other than the board list. */
function markStrip(made: Parts, name: ViewName | undefined): void {
  for (const button of made.strip) {
    if (button.dataset["view"] === name) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
  }
  made.element.classList.toggle("wide", name !== undefined && name !== "targets");
  tellStrip(name);
}

/**
 * This function keeps the view of the strip, and tells the watchers of `onStripChange` after the current task. Thus a
 * function that marks the strip two times, as `showBoard` does, tells only the last view.
 */
function tellStrip(name: ViewName | undefined): void {
  const told = stripName !== stripTold;
  stripName = name;
  if (told) return;
  queueMicrotask(() => {
    if (stripName === stripTold) return;
    stripTold = stripName;
    for (const watcher of stripWatchers) watcher(stripName);
  });
}

/**
 * This function gives a function that starts each time the view of the strip changes, with the name of the new view.
 * The name is undefined for a list, a view of a record or a closed panel. The function also starts at once.
 */
export function onStripChange(watcher: (name: ViewName | undefined) => void): void {
  stripWatchers.push(watcher);
  watcher(stripTold);
}

/**
 * This function shows the panel with a title, the words under it and the targets. The board list also has a note. With
 * a `record` id, the words end with the link Details, which shows that record.
 */
export function showTargets(title: string, words: string, targets: readonly SceneTarget[], note = "", record = ""): void {
  const made = (parts ??= makePanel());
  view = undefined;
  made.name.textContent = title;
  made.kind.replaceChildren(words, ...(record === "" ? [] : [" · ", h("a", { href: `#${encodeURIComponent(record)}` }, "Details")]));
  made.shown = targets;
  made.note = note;
  made.find.value = "";
  made.find.hidden = targets.length <= SEARCH_FROM;
  made.list.hidden = false;
  made.body.hidden = true;
  render(made);
  made.list.scrollTop = 0;
  made.element.hidden = false;
  markStrip(made, undefined);
  markAddress(undefined);
}

/** The options of `showView`. */
export interface ViewOptions {
  /** The box of the map that the view is about. */
  readonly box?: string | undefined;
  /** The name of the view in the strip. A view of a record has no name. */
  readonly name?: ViewName | undefined;
}

/**
 * This function shows a view in the panel: a title, the words under it and the parts of the view, with no list. A view
 * of a record keeps the hash of the address, so the link of the record stays. A view of the strip puts its name into
 * the address.
 */
export function showView(title: string, words: string, body: readonly (Node | string)[], options: ViewOptions = {}): void {
  const made = (parts ??= makePanel());
  const { box, name } = options;
  view = { box, name };
  made.name.textContent = title;
  made.kind.textContent = words;
  made.shown = [];
  made.find.hidden = true;
  made.list.hidden = true;
  made.body.replaceChildren(...body);
  made.body.hidden = false;
  made.body.scrollTop = 0;
  made.element.hidden = false;
  markStrip(made, name);
  markAddress(name, name === undefined ? location.hash : "");
  for (const shower of showers) shower(box);
}

/**
 * This function gives a function that starts with each new view of `showView`, with the box of the view. It also
 * starts at once when the panel shows a view, so a map that starts later selects the box of the view.
 */
export function onPanelShow(shower: (box: string | undefined) => void): void {
  showers.push(shower);
  if (view !== undefined && panelOpen()) shower(view.box);
}

/** This function closes the panel when it shows the view of a record. A list or a view of the strip stays open. */
export function closeRecordView(): void {
  if (view !== undefined && view.name === undefined) closePanel();
}

/** This function shows the board list: each open target of the map, the smaller targets first. */
export function showBoard(): void {
  const targets = openTargets(scene);
  showTargets("All open targets", `${countWords(targets.length)}. The smaller targets come first.`, targets, waitWords(scene.targets - scene.open.length));
  if (parts !== undefined) markStrip(parts, "targets");
  markAddress("targets");
}

/**
 * This function opens a view of the strip. The board list is in this module. The other views need the records, so this
 * function imports `views-panel.ts` for them.
 */
export function openView(name: ViewName): void {
  if (name === "targets") showBoard();
  else void import("./views-panel.ts").then((views) => views.showStripView(name));
}

/** This function closes the panel, and starts each function that `onPanelClose` gave. */
export function closePanel(): void {
  if (parts === undefined || parts.element.hidden) return;
  parts.element.hidden = true;
  view = undefined;
  markAddress(undefined);
  tellStrip(undefined);
  for (const closer of closers) closer();
}

/** This function gives a function that starts each time the panel closes. */
export function onPanelClose(closer: () => void): void {
  closers.push(closer);
}

/** This function tells if the panel is open. */
export function panelOpen(): boolean {
  return parts !== undefined && !parts.element.hidden;
}
