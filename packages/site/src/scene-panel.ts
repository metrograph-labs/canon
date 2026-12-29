/**
 * The panel of the one page (roadmap C104): a list of open targets, or a view, over the map. This module has no 3D code. So
 * the address `?targets` shows the list of all open targets at once, also with no WebGL 2 and with the data saver.
 * - The board list has a header for each box, with the count of its targets: "home (n)" (roadmap C79). So the text gives
 *   the fact that the stacks of the map show. In a search, the count is the count of the targets that the search finds.
 * - A press on the summary of a row opens the details of its target. Each row has the press Copy.
 * - The board list gives each open target, box by box, and the count of the targets that wait.
 * - The rows come from files, and the list reads only the files of the rows that it shows (roadmap C122). A search reads
 *   the file of each target of the list. A long list shows its first rows and a press for more rows.
 * - A view shows other parts in place of the list, for example a record of `record-panel.ts`.
 * - The strip of views at the top opens the board list and the views of `views-panel.ts`. These views are the numbers,
 *   the points, the runs and the instructions for an agent.
 * - The press of the theme at the end of the strip sets the next theme: auto, light or dark. The page keeps the choice.
 * - The press × and the key `Esc` close the panel.
 * - The address names the open view of the strip, for example `?targets` or `?points`, so a link can open the view.
 */
import { copyText, h, setupTheme } from "@mark1russell7/site-pages/chrome";
import { hasWords, rowText, targetPrompt } from "./model.ts";
import { scene } from "./page-scene.ts";
import { recordEntryOf, readRows, rowsAt } from "./site-data.ts";
import { readFault } from "./site-files.ts";
import { countWords, openTargets, targetGroups, waitWords, type SceneTarget, type TargetGroup } from "./stack.ts";
import { targetRow } from "./target-row.ts";
import "./scene-colors.css";
import "./scene-panel.css";

/** A list with more targets than this count gets a search field. */
const SEARCH_FROM = 8;

/** The count of rows that a list shows at first, and that each press for more rows adds. */
export const ROWS_STEP = 500;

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
  /** The largest count of rows that the list shows. */
  limit: number;
  /** The count of the renders. A read of rows that ends after the next render shows nothing. */
  renders: number;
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
  const made: Parts = { element, name, kind, find, list, body, strip, shown: [], note: "", limit: ROWS_STEP, renders: 0 };

  for (const button of strip) {
    button.addEventListener("click", () => {
      const value = button.dataset["view"] ?? "";
      if (isViewName(value)) openView(value);
    });
  }

  setupTheme(theme, "theme");
  find.addEventListener("input", () => {
    made.limit = ROWS_STEP;
    render(made);
  });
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

/** This function gives a line of the list with words, and with a press when `press` has its words and its function. */
function listLine(words: string, press?: { readonly words: string; readonly start: () => void }): HTMLElement {
  if (press === undefined) return h("li", { class: "empty" }, words);
  const button = h("button", { type: "button", class: "show" }, press.words);
  button.addEventListener("click", press.start);
  return h("li", { class: "empty" }, words, " ", button);
}

/** This function gives the group of each target. The targets of a list are in the order of the rows, so one walk is sufficient. */
function groupsOf(targets: readonly SceneTarget[]): Map<SceneTarget, TargetGroup | undefined> {
  const groups = targetGroups(scene);
  let index = 0;
  return new Map(
    targets.map((target) => {
      while (index > 0 && target.at < (groups[index]?.from ?? 0)) index -= 1;
      while (index < groups.length - 1 && target.at >= (groups[index]?.to ?? 0)) index += 1;
      return [target, groups[index]];
    }),
  );
}

/**
 * This function gives the lines of the rows, with a header before the first row of each box. The count of a header counts
 * the targets `all`, so it includes the rows that the list does not show yet. Targets of only one box get no header.
 */
function groupedLines(shown: readonly { readonly target: SceneTarget; readonly line: HTMLElement }[], all: readonly SceneTarget[]): HTMLElement[] {
  const groups = groupsOf(all);
  const counts = new Map<TargetGroup | undefined, number>();
  for (const group of groups.values()) counts.set(group, (counts.get(group) ?? 0) + 1);
  if (counts.size < 2) return shown.map(({ line }) => line);
  let last: TargetGroup | undefined;
  return shown.flatMap(({ target, line }) => {
    const group = groups.get(target);
    if (group === undefined || group === last) return [line];
    last = group;
    return [h("li", { class: "group" }, h("h3", {}, `${group.label} (${String(counts.get(group) ?? 0)})`)), line];
  });
}

/** This function reads the files of the rows, and then shows the list again. A failed read gives a press that tries again. */
function readThenRender(made: Parts, targets: readonly SceneTarget[]): void {
  const turn = made.renders;
  made.list.setAttribute("aria-busy", "true");
  if (made.list.querySelector(".row") === null) made.list.replaceChildren(listLine("The page reads the targets."));
  readRows(targets).then(
    () => {
      if (turn === made.renders) render(made);
    },
    (error: unknown) => {
      if (turn !== made.renders) return;
      made.list.removeAttribute("aria-busy");
      made.list.replaceChildren(listLine(readFault(error, "The page did not get the targets."), { words: "Read again", start: () => render(made) }));
    },
  );
}

/**
 * This function shows the rows that hold the words of the search field. With no words, it reads only the rows that it
 * shows. When the page has the files of the rows, the list changes at once. The note comes after the rows of an empty search.
 */
function render(made: Parts): void {
  made.renders += 1;
  const words = made.find.value.trim();
  const targets = words === "" ? made.shown.slice(0, made.limit) : made.shown;
  const read = rowsAt(targets);
  if (read === undefined) {
    readThenRender(made, targets);
    return;
  }
  made.list.removeAttribute("aria-busy");
  const pairs = read.map((row, index) => ({ row, target: targets[index] as SceneTarget }));
  const found = words === "" ? pairs : pairs.filter(({ row }) => hasWords(rowText(row), words));
  if (found.length === 0) {
    made.list.replaceChildren(listLine(words === "" ? "No open target." : "No target has these words."));
    return;
  }
  const all = words === "" ? made.shown : found.map(({ target }) => target);
  const rows = found.slice(0, made.limit).map(({ row, target }) => ({ target, line: targetRow(row, async (id) => (await recordEntryOf(id))?.work) }));
  const hidden = all.length - rows.length;
  const more = (): void => {
    made.limit += ROWS_STEP;
    render(made);
  };
  const end = [
    ...(hidden > 0 ? [listLine(`The list has ${countWords(hidden)} more.`, { words: "Show more", start: more })] : []),
    ...(made.note === "" || words !== "" ? [] : [h("li", { class: "note" }, made.note)]),
  ];
  made.list.replaceChildren(...groupedLines(rows, all), ...end);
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

/**
 * This function gives a function that tells if the address still has the hash of this moment. The view of a record uses it
 * after a read: a visitor can open a list or close the panel before the read ends.
 */
export function addressWatch(): () => boolean {
  const { hash } = location;
  return () => location.hash === hash;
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
  made.limit = ROWS_STEP;
  // The rows of the list before are not the rows of this list, also while the page reads the files.
  made.list.replaceChildren();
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
  made.renders += 1;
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

/** This function shows the board list: each open target of the map, box by box from the tallest stack. */
export function showBoard(): void {
  const targets = openTargets(scene);
  showTargets("All open targets", `${countWords(targets.length)}. In each box, the smaller targets come first.`, targets, waitWords(scene.targets - targets.length));
  if (parts !== undefined) markStrip(parts, "targets");
  markAddress("targets");
}

/**
 * This function opens a view of the strip. The board list is in this module. For the other views, this function imports
 * `views-panel.ts`.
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
