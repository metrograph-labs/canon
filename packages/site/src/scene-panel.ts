/**
 * The panel of the one page (roadmap C104): a list of open targets, or a view, over the map. This module has no 3D code. So
 * the address `?targets` shows the list of all open targets at once, also with no WebGL 2 and with the data saver.
 * - A press on the summary of a row opens the details of its target. Each row has the press Copy.
 * - The board list gives each open target, the smaller targets first, and the count of the targets that wait.
 * - A view shows other parts in place of the list, for example a record of `record-panel.ts`.
 * - The press × and the key `Esc` close the panel.
 * - The address has `?targets` while the board list is open, so a link can open the list. The targets page forwards to it.
 */
import { copyText, h } from "@mark1russell7/site-pages/chrome";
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

/** The search parameter of the address of the board list. `kernel.ts` holds a copy, and a test keeps the two equal. */
export const TARGETS_PARAM = "targets";

/** The parts of the panel, and the targets and the note that it shows. */
interface Parts {
  readonly element: HTMLElement;
  readonly name: HTMLElement;
  readonly kind: HTMLElement;
  readonly find: HTMLInputElement;
  readonly list: HTMLElement;
  readonly body: HTMLElement;
  shown: readonly SceneTarget[];
  note: string;
}

/** The functions that start when the panel closes. */
const closers: (() => void)[] = [];

/** The functions that start with each new view of `showView`. */
const showers: ((box: string | undefined) => void)[] = [];

/** The one panel of the page. `showTargets` or `showView` makes it the first time. */
let parts: Parts | undefined;

/** The view that the panel shows, with the box of the map that it is about. It is undefined when the panel shows a list. */
let view: { readonly box: string | undefined } | undefined;

/** This function makes the panel, hidden, at the end of the page. */
function makePanel(): Parts {
  const name = h("h2", { id: "scene-name" });
  const kind = h("p", { class: "kind" });
  const close = h("button", { "type": "button", "class": "close", "aria-label": "Close" }, "×");
  const find = h("input", { "type": "search", "placeholder": "Search these targets", "aria-label": "Search these targets", "autocomplete": "off" });
  const list = h("ol", { class: "rows" });
  const body = h("div", { class: "body", hidden: true });
  // A screen reader tells the name and the count of a new panel, not each row.
  const heading = h("div", { "aria-live": "polite", "aria-atomic": "true" }, name, kind);
  const element = h("aside", { "class": "panel", "hidden": true, "aria-labelledby": "scene-name" }, h("header", {}, heading, close), find, list, body);
  const made: Parts = { element, name, kind, find, list, body, shown: [], note: "" };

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

/**
 * This function puts `?targets` into the address when the board list is open, and removes it when not. The address keeps
 * the hash `hash`, and with no `hash` it loses its hash. Thus only a view of a record keeps its link. It adds no history.
 */
function markAddress(board: boolean, hash = ""): void {
  const params = new URLSearchParams(location.search);
  if (params.has(TARGETS_PARAM) === board && location.hash === hash) return;
  params.delete(TARGETS_PARAM);
  const rest = params.toString();
  const search = board ? `?${rest === "" ? "" : `${rest}&`}${TARGETS_PARAM}` : rest === "" ? "" : `?${rest}`;
  history.replaceState(history.state, "", `${location.pathname}${search}${hash}`);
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
  markAddress(false);
}

/**
 * This function shows a view in the panel: a title, the words under it and the parts of the view, with no list. The
 * address keeps its hash, so the link of a record stays. `box` is the box of the map that the view is about.
 */
export function showView(title: string, words: string, body: readonly (Node | string)[], box?: string): void {
  const made = (parts ??= makePanel());
  view = { box };
  made.name.textContent = title;
  made.kind.textContent = words;
  made.shown = [];
  made.find.hidden = true;
  made.list.hidden = true;
  made.body.replaceChildren(...body);
  made.body.hidden = false;
  made.body.scrollTop = 0;
  made.element.hidden = false;
  markAddress(false, location.hash);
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

/** This function closes the panel when it shows a view, and not when it shows a list. */
export function closeView(): void {
  if (view !== undefined) closePanel();
}

/** This function shows the board list: each open target of the map, the smaller targets first. */
export function showBoard(): void {
  const targets = openTargets(scene);
  showTargets("All open targets", `${countWords(targets.length)}. The smaller targets come first.`, targets, waitWords(scene.targets - scene.open.length));
  markAddress(true);
}

/** This function closes the panel, and starts each function that `onPanelClose` gave. */
export function closePanel(): void {
  if (parts === undefined || parts.element.hidden) return;
  parts.element.hidden = true;
  view = undefined;
  markAddress(false);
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
