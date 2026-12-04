/**
 * The live scene of the home page (roadmap C104). The kernel imports this module when the page is idle, so the first
 * screen loads no 3D code. The live map comes in over the still, at the camera of the still, so nothing jumps.
 * - A press on a stack opens a panel with its open targets. A press on a box lists the targets in that box, and a press
 *   on the board lists each target of the map. Each row has the press Copy, which copies the prompt for that target.
 * - The keys `N` and `P` select the next and the previous stack. `Esc` closes the panel. The keys `F` and `T` show the
 *   flat view and the 3D view. The keys work also when nothing has the focus, as on the arrival at the page (roadmap C93).
 * - The map turns slowly from side to side, and it stops at the first input. With reduced motion, it does not turn.
 * - With no WebGL 2, the still stays, and a press on it opens the list of all open targets.
 */
import { h } from "@mark1russell7/site-pages/chrome";
import { itemsUnder, stackOrder } from "@mark1russell7/visuals/slabs";
import { scene as built } from "virtual:canon-map";
import { startMap, themeOf, tiltView, type MapPick } from "./live-map.ts";
import { closePanel, onPanelClose, onPanelShow, panelOpen, showBoard, showTargets } from "./scene-panel.ts";
import { countWords, KIND_WORDS, labelOf, type Scene, type SceneNode } from "./stack.ts";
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

/** The query of the tall still. `stillCss` uses the same query. */
const TALL = "(max-width: 40rem)";

/** The view of each key of the stage. The stage also shows its first view, `tilt`, for the keys `Home` and `0`. */
const VIEW_KEYS: Readonly<Record<string, string>> = { t: "tilt", f: "flat" };

/** The keys of the map that work when nothing has the focus. */
const MAP_KEYS = new Set(["n", "p", "t", "f"]);

/** The kinds of box that are records of the ontology. The root and the group with no home are not records. */
const RECORD_KINDS: ReadonlySet<string> = new Set(["repository", "area", "package"]);

/** This function gives a promise that ends after `ms` milliseconds. */
function wait(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}

/**
 * This function starts the live scene over the still of the kernel. It gives false and keeps the still when the page
 * has no still, or when the browser has no WebGL 2.
 */
export function startScene(): boolean {
  const frame = document.querySelector<HTMLElement>(".kernel .map");
  const still = frame?.querySelector<HTMLElement>(".still");
  if (!frame || !still) return false;

  // The attribute `data-view` tells the view of the map: `tilt` or `flat`.
  const live = h("div", { class: "live", "data-view": "tilt" });
  const tip = h("div", { class: "tip", hidden: true });
  live.append(tip);
  frame.append(live);

  const tall = matchMedia(TALL);
  const order = stackOrder(scene, labelOf);
  const nodes = new Map(scene.boxes.map((n) => [n.id, n]));
  const counts = new Map<string, number>();
  const countOf = (node: SceneNode): number => {
    const known = counts.get(node.id);
    if (known !== undefined) return known;
    const count = itemsUnder(scene, node, labelOf).length;
    counts.set(node.id, count);
    return count;
  };
  let selected = -1;

  const stage = startMap(live, scene, {
    tall: tall.matches,
    fieldOfView: FIELD_OF_VIEW,
    label: "The map of homes in 3D. Each cube is one open target. A press on a stack lists its targets. N and P select a stack. F and T show the flat view and the 3D view.",
    keys: VIEW_KEYS,
    onHover(pick) {
      tip.hidden = pick === undefined;
      if (pick !== undefined) tip.textContent = `${pick.box.label}: ${pick.stack ? pick.items.length : countOf(pick.box)}`;
    },
    onSelect(pick) {
      if (pick === undefined) closePanel();
      else open(pick);
    },
  });
  if (stage === undefined) {
    live.remove();
    document.body.dataset["mode"] = "still";
    performance.mark("canon-3d-still");
    return false;
  }

  // The panel of `scene-panel.ts` closes with its press × and the key Esc. Then the map clears its selection.
  onPanelClose(() => {
    stage.select(undefined);
    selected = -1;
  });

  /** This function opens the panel for a pick: the targets of a stack, or each target in a box. */
  function open(pick: MapPick): void {
    halt();
    const node = pick.box;
    // The board is the slab of the root: all of the map. So its selection paints no box.
    const board = node.kind === "root" && !pick.stack;
    selected = order.indexOf(node.id);
    // The board lists each open target of the map, also the loose targets with no box.
    if (board) {
      stage?.select(undefined);
      showBoard();
      return;
    }
    const targets = pick.stack ? pick.items : itemsUnder(scene, node, labelOf);
    // A home, an area and a package are records, so their panel links to the view of the record.
    const record = RECORD_KINDS.has(node.kind) ? node.id : "";
    showTargets(node.label, `${KIND_WORDS[node.kind] ?? node.kind} · ${countWords(targets.length)}`, targets, "", record);
  }

  /** This function selects the stack at a step from the selected stack, in the order of `stackOrder`, and opens it. */
  function step(by: number): void {
    if (order.length === 0) return;
    const at = (selected + by + order.length) % order.length;
    const node = nodes.get(order[at] ?? "");
    if (node === undefined) return;
    stage?.select(node.id);
    open({ box: node, items: scene.stacks[node.id] ?? [], stack: true });
  }

  // The map turns slowly from side to side, from the view of the still and back to it. The first input stops it.
  let turning = 0;
  // The map does not turn under a panel that is open at the start, for the address `?targets`.
  let halted = matchMedia("(prefers-reduced-motion: reduce)").matches || panelOpen();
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

  // A view of a record selects its box, so the map shows the place of the record. The map does not turn under a view.
  onPanelShow((box) => {
    halt();
    stage.select(box);
    selected = box === undefined ? -1 : order.indexOf(box);
  });

  stage.canvas.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const key = event.key.toLowerCase();
    const view = VIEW_KEYS[key] ?? (key === "home" || key === "0" ? "tilt" : undefined);
    if (view !== undefined) live.dataset["view"] = view;
    if (key === "n" || key === "p") {
      event.preventDefault();
      step(key === "n" ? 1 : -1);
    }
  });
  // A key of the map with no focus goes to the map, so the keys work at once. The map then keeps the focus.
  document.addEventListener("keydown", (event) => {
    if (event.target !== document.body || event.altKey || event.ctrlKey || event.metaKey || !MAP_KEYS.has(event.key.toLowerCase())) return;
    event.preventDefault();
    stage.canvas.focus({ preventScroll: true });
    stage.canvas.dispatchEvent(new KeyboardEvent("keydown", { key: event.key, bubbles: true, cancelable: true }));
  });
  live.addEventListener("pointermove", (event) => {
    // The tip goes to the left of the pointer when it does not fit on its right.
    const right = event.offsetX + 14 + tip.offsetWidth <= live.clientWidth;
    tip.style.transform = `translate(${right ? event.offsetX + 14 : event.offsetX - 14 - tip.offsetWidth}px, ${event.offsetY + 14}px)`;
  });
  tall.addEventListener("change", () => {
    halt();
    live.dataset["view"] = "tilt";
    stage.setView(tiltView(tall.matches), true);
  });
  // The map follows the theme of the system, and the theme that the visitor chooses with the press of the panel.
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => stage.setTheme(themeOf()));
  new MutationObserver(() => stage.setTheme(themeOf())).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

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
