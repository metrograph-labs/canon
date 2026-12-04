/**
 * The live scene of the home page (roadmap C104). The kernel imports this module when the page is idle, so the first
 * screen loads no 3D code. The live map comes in over the still, at the camera of the still, so nothing jumps.
 * - A press on a stack opens a panel with its open targets. A press on a box lists the targets in that box, and a press
 *   on the board lists each target of the map. Each row has the press Copy, which copies the prompt for that target.
 * - The keys `N` and `P` select the next and the previous stack. `Esc` closes the panel.
 * - The map turns slowly from side to side, and it stops at the first input. With reduced motion, it does not turn.
 * - With no WebGL 2, the still stays, and a press on it opens the 3D map page.
 */
import { copyText, h } from "@mark1russell7/site-pages/chrome";
import { scene as built } from "virtual:canon-map";
import { countWords, KIND_WORDS, startMap, themeOf, tiltView } from "./live-map.ts";
import type { MapPick } from "./map-content.ts";
import { hasWords, targetPrompt } from "./model.ts";
import { spotOrder, targetsUnder, type Scene, type SceneNode, type SceneTarget } from "./stack.ts";
import "./scene-colors.css";
import "./home-scene.css";

/** The scene of the build. The plugin of `vite.config.ts` makes it with `buildScene`, so it has the type `Scene`. */
const scene = built as Scene;

/** The vertical angle of the picture in degrees. A small angle looks like the still, which has no perspective. */
const FIELD_OF_VIEW = 14;

/** The turn of the map from side to side: its size in degrees, the time of one turn in seconds and the count of turns. */
const SWAY = { degrees: 9, seconds: 14, turns: 2 } as const;

/** The time in ms after the start of the page when the still has settled and its stacks have risen (`kernel.css`, `still.ts`). */
const STILL_DONE_MS = 1_400;

/** The time of the fade from the still to the live map, in ms. `home-scene.css` has the same time. */
const FADE_MS = 600;

/** A list with more targets than this count gets a search field. */
const SEARCH_FROM = 8;

/** The query of the tall still. `stillCss` uses the same query. */
const TALL = "(max-width: 40rem)";

/** This function gives a promise that ends after `ms` milliseconds. */
function wait(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}

/** The panel of the scene: a list of open targets, each with the press Copy. */
interface Panel {
  readonly element: HTMLElement;
  show(title: string, kind: string, targets: readonly SceneTarget[]): void;
  hide(): void;
}

/** This function makes the panel, hidden, at the end of the page. The panel starts `onClose` when a person closes it. */
function makePanel(onClose: () => void): Panel {
  const name = h("h2", { id: "scene-name" });
  const kind = h("p", { class: "kind" });
  const close = h("button", { "type": "button", "class": "close", "aria-label": "Close" }, "×");
  const find = h("input", { "type": "search", "placeholder": "Search these targets", "aria-label": "Search these targets", "autocomplete": "off" });
  const list = h("ol", { class: "rows" });
  // A screen reader tells the name and the count of a new panel, not each row.
  const heading = h("div", { "aria-live": "polite", "aria-atomic": "true" }, name, kind);
  const element = h("aside", { "class": "panel", "hidden": true, "aria-labelledby": "scene-name" }, h("header", {}, heading, close), find, list);
  let shown: readonly SceneTarget[] = [];

  const row = (target: SceneTarget): HTMLElement =>
    h(
      "li",
      { class: "row" },
      h("span", { class: "size" }, target.size),
      h("span", { class: "title" }, target.title),
      h("button", { "type": "button", "class": "copy", "data-id": target.id, "aria-label": `Copy the instruction for an agent: ${target.title}` }, "Copy"),
    );
  const render = (): void => {
    const rows = shown.filter((target) => hasWords(`${target.id} ${target.title}`, find.value));
    list.replaceChildren(...(rows.length === 0 ? [h("li", { class: "empty" }, "No target has these words.")] : rows.map(row)));
  };

  find.addEventListener("input", render);
  close.addEventListener("click", onClose);
  list.addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>("button[data-id]");
    const id = button?.dataset["id"];
    if (button && id !== undefined) void copyText(button, targetPrompt({ id }));
  });
  document.body.append(element);

  return {
    element,
    show(title, words, targets) {
      name.textContent = title;
      kind.textContent = words;
      shown = targets;
      find.value = "";
      find.hidden = targets.length <= SEARCH_FROM;
      render();
      list.scrollTop = 0;
      element.hidden = false;
    },
    hide() {
      element.hidden = true;
    },
  };
}

/**
 * This function starts the live scene over the still of the kernel. It gives false and keeps the still when the page
 * has no still, or when the browser has no WebGL 2.
 */
export function startScene(): boolean {
  const frame = document.querySelector<HTMLElement>(".kernel .map");
  const still = frame?.querySelector<HTMLElement>(".still");
  if (!frame || !still) return false;

  const live = h("div", { class: "live" });
  const tip = h("div", { class: "tip", hidden: true });
  live.append(tip);
  frame.append(live);

  const tall = matchMedia(TALL);
  const order = spotOrder(scene);
  const nodes = new Map(scene.nodes.map((n) => [n.id, n]));
  const counts = new Map<string, number>();
  const countOf = (node: SceneNode): number => {
    const known = counts.get(node.id);
    if (known !== undefined) return known;
    const count = targetsUnder(scene, node).length;
    counts.set(node.id, count);
    return count;
  };
  let selected = -1;

  const stage = startMap(live, scene, {
    tall: tall.matches,
    fieldOfView: FIELD_OF_VIEW,
    label: "The map of homes in 3D. Each cube is one open target. A press on a stack lists its targets. N and P select a stack.",
    onHover(pick) {
      tip.hidden = pick === undefined;
      if (pick !== undefined) tip.textContent = `${pick.node.label}: ${pick.stack ? pick.targets.length : countOf(pick.node)}`;
    },
    onSelect(pick) {
      if (pick === undefined) close();
      else open(pick);
    },
  });
  if (stage === undefined) {
    live.remove();
    document.body.dataset["mode"] = "still";
    performance.mark("canon-3d-still");
    return false;
  }

  const panel = makePanel(close);

  /** This function closes the panel and clears the selection. */
  function close(): void {
    stage?.select(undefined);
    panel.hide();
    selected = -1;
  }

  /** This function opens the panel for a pick: the targets of a stack, or each target in a box. */
  function open(pick: MapPick): void {
    halt();
    const { node } = pick;
    // The board is the slab of the root: all of the map. So its selection paints no box.
    const board = node.kind === "root" && !pick.stack;
    if (board) stage?.select(undefined);
    selected = order.indexOf(node.id);
    const targets = pick.stack ? pick.targets : targetsUnder(scene, node);
    const words = `${KIND_WORDS[node.kind] ?? node.kind} · ${countWords(targets.length)}`;
    panel.show(board ? "All open targets" : node.label, board ? countWords(targets.length) : words, targets);
  }

  /** This function selects the stack at a step from the selected stack, in the order of `spotOrder`, and opens it. */
  function step(by: number): void {
    if (order.length === 0) return;
    const at = (selected + by + order.length) % order.length;
    const node = nodes.get(order[at] ?? "");
    if (node === undefined) return;
    stage?.select(node.id);
    open({ node, targets: scene.stacks[node.id] ?? [], stack: true });
  }

  // The map turns slowly from side to side, from the view of the still and back to it. The first input stops it.
  let turning = 0;
  let halted = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function halt(): void {
    halted = true;
    cancelAnimationFrame(turning);
  }
  function sway(): void {
    if (halted) return;
    let start: number | undefined;
    const turn = (now: number): void => {
      start ??= now;
      const seconds = (now - start) / 1000;
      const done = seconds >= SWAY.seconds * SWAY.turns;
      stage?.setView(tiltView(tall.matches, done ? 0 : SWAY.degrees * Math.sin((2 * Math.PI * seconds) / SWAY.seconds)), false);
      if (!done && !halted) turning = requestAnimationFrame(turn);
    };
    turning = requestAnimationFrame(turn);
  }
  for (const type of ["pointerdown", "wheel", "keydown"] as const) addEventListener(type, halt, { capture: true, passive: true });

  stage.canvas.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const key = event.key.toLowerCase();
    if (key === "n" || key === "p") {
      event.preventDefault();
      step(key === "n" ? 1 : -1);
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented || panel.element.hidden) return;
    event.preventDefault();
    close();
  });
  live.addEventListener("pointermove", (event) => {
    // The tip goes to the left of the pointer when it does not fit on its right.
    const right = event.offsetX + 14 + tip.offsetWidth <= live.clientWidth;
    tip.style.transform = `translate(${right ? event.offsetX + 14 : event.offsetX - 14 - tip.offsetWidth}px, ${event.offsetY + 14}px)`;
  });
  tall.addEventListener("change", () => {
    halt();
    stage.setView(tiltView(tall.matches), true);
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => stage.setTheme(themeOf()));

  // The live map comes in when the still has settled and its stacks have risen, so the two motions do not overlap.
  const settled = still.getAnimations().map((animation) => animation.finished.catch(() => undefined));
  void Promise.all(settled)
    .then(() => wait(Math.max(0, STILL_DONE_MS - performance.now())))
    .then(() => {
      requestAnimationFrame(() => {
        frame.classList.add("is-live");
        document.body.dataset["mode"] = "live";
        performance.mark("canon-3d-live");
        setTimeout(sway, FADE_MS);
      });
    });
  return true;
}
