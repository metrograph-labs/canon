/**
 * The live scene of the home page (roadmap C104, C113). The kernel imports this module when the page is idle, so the
 * first screen loads no 3D code. The live globe comes in over the still, and the word becomes a tube that rolls.
 * - The map of homes wraps around a globe. The open targets of each stack circle above it as satellites. Each home has
 *   a cup for each closed target, and each recent run is a comet (`live-globe.ts`).
 * - A press on a satellite opens a panel with the open targets of its stack. A press on an area lists the targets in
 *   that area. Each row has the press Copy, which copies the prompt for that target.
 * - The keys `N` and `P` select the next and the previous stack, and the globe turns to it. `Esc` closes the panel.
 *   The keys `F`, `T` and `O` show the flat map, the globe and the orrery (roadmap C123). The keys work also when nothing has the focus (roadmap C93).
 * - A drag or the wheel on the word rolls the tube to the next view of the panel (`title-bar.ts`).
 * - The globe turns slowly one time, and it stops at the first input. With reduced motion, it does not turn.
 * - The boxes of the packages are in files, and the scene reads them before it starts (roadmap C115).
 * - With no WebGL 2, or when that read fails, the still and the plain word stay, and a press on the still opens the list of all open targets.
 */
import { h } from "@mark1russell7/site-pages/chrome";
import { itemsUnder, stackOrder } from "@mark1russell7/visuals/slabs";
import { sky as builtSky } from "virtual:canon-sky";
import type { Sky } from "./globe-data.ts";
import { GLOBE_HOME } from "./globe-view.ts";
import { sceneThemeOf, type SceneView, startGlobe } from "./live-globe.ts";
import type { MapPick } from "./live-map.ts";
import { closePanel, onPanelClose, onPanelShow, panelOpen, showBoard, showTargets } from "./scene-panel.ts";
import { readScene } from "./site-data.ts";
import { countWords, KIND_WORDS, labelOf, type Scene, type SceneNode } from "./stack.ts";
import { startTube } from "./title-bar.ts";
import "./scene-colors.css";
import "./home-scene.css";

/** The sky of the build. The plugin of `vite.config.ts` makes it with `skyOf`, so it has the type `Sky`. */
const sky = builtSky as Sky;

/** The name of the live globe for a screen reader. The test of the page counts its words. */
export const GLOBE_LABEL =
  "The map of homes as a globe. Each satellite is an open target, and each cup is a closed target. A press on a satellite lists its stack. N and P select a stack. F, T and O show the map, globe and orbits.";

/** The turn of the globe at the start: the time of one turn in seconds, and the count of turns. */
const SPIN = { seconds: 90, turns: 1 } as const;

/** The time of the fade from the still to the live map, in ms. `home-scene.css` has the same time. */
const FADE_MS = 600;

/** The view of each key of the map. The keys `Home` and `0` also show the globe. */
const VIEW_KEYS: Readonly<Record<string, SceneView>> = { t: "globe", f: "flat", o: "orrery", home: "globe", "0": "globe" };

/** The keys of the map that work when nothing has the focus. */
const MAP_KEYS = new Set(["n", "p", "t", "f", "o"]);

/** The kinds of box that are records of the ontology. The root and the group with no home are not records. */
const RECORD_KINDS: ReadonlySet<string> = new Set(["repository", "area", "package"]);

/** This function keeps the still, and tells the probes that no live map comes. */
function keepStill(): false {
  document.body.dataset["mode"] = "still";
  performance.mark("canon-3d-still");
  return false;
}

/**
 * This function reads the boxes of the packages and starts the live scene over the still of the kernel. It gives false
 * and keeps the still when the page has no still, when a read of the boxes fails, or when the browser has no WebGL 2.
 */
export async function startScene(): Promise<boolean> {
  const frame = document.querySelector<HTMLElement>(".kernel .map");
  const still = frame?.querySelector<HTMLElement>(".still");
  if (!frame || !still) return false;
  let scene: Scene;
  try {
    scene = await readScene();
  } catch (error) {
    reportError(error);
    return keepStill();
  }
  return startLive(frame, still, scene);
}

/** This function starts the live scene of `scene` in `frame`, over `still`. It gives false when the browser has no WebGL 2. */
function startLive(frame: HTMLElement, still: HTMLElement, scene: Scene): boolean {
  // The attribute `data-view` tells the view of the map: `globe`, `flat` or `orrery`.
  const live = h("div", { class: "live", "data-view": "globe" });
  const tip = h("div", { class: "tip", hidden: true });
  live.append(tip);
  frame.append(live);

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

  const globe = startGlobe(live, scene, sky, {
    label: GLOBE_LABEL,
    onHover(pick) {
      tip.hidden = pick === undefined;
      if (pick !== undefined) tip.textContent = `${pick.box.label}: ${pick.stack ? pick.items.length : countOf(pick.box)}`;
    },
    onSelect(pick) {
      if (pick === undefined) closePanel();
      else open(pick);
    },
  });
  if (globe === undefined) {
    live.remove();
    return keepStill();
  }

  const { stage } = globe;
  const tube = startTube();

  // The panel of `scene-panel.ts` closes with its press × and the key Esc. Then the map clears its selection.
  onPanelClose(() => {
    globe.select(undefined);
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
      globe?.select(undefined);
      showBoard();
      return;
    }
    // The globe keeps the selection, so the flat map selects the same box.
    globe?.select(node.id);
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
    globe?.select(node.id, true);
    open({ box: node, items: scene.stacks[node.id] ?? [], stack: true });
  }

  // The globe turns slowly one time, back to its first view. The first input stops it.
  let turning = 0;
  // The globe does not turn under a panel that is open at the start, for the address `?targets`.
  let halted = matchMedia("(prefers-reduced-motion: reduce)").matches || panelOpen();
  function halt(): void {
    halted = true;
    cancelAnimationFrame(turning);
  }
  function spin(): void {
    if (halted) return;
    let start: number | undefined;
    const turn = (now: number): void => {
      start ??= now;
      const seconds = (now - start) / 1000;
      const done = seconds >= SPIN.seconds * SPIN.turns;
      globe?.turn(done ? GLOBE_HOME.lon : GLOBE_HOME.lon + (360 * seconds) / SPIN.seconds);
      if (!done && !halted) turning = requestAnimationFrame(turn);
    };
    turning = requestAnimationFrame(turn);
  }
  for (const type of ["pointerdown", "wheel", "keydown"] as const) addEventListener(type, halt, { capture: true, passive: true });

  // A view of a record selects its box, so the map shows the place of the record. The map does not turn under a view.
  onPanelShow((box) => {
    halt();
    globe.select(box, true);
    selected = box === undefined ? -1 : order.indexOf(box);
  });

  stage.canvas.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const key = event.key.toLowerCase();
    const view = VIEW_KEYS[key];
    if (view !== undefined) {
      event.preventDefault();
      halt();
      globe.show(view);
      live.dataset["view"] = view;
    }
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
  // The globe and the tube follow the theme of the system, and the theme that the visitor chooses with the press of the panel.
  const repaint = (): void => {
    stage.setTheme(sceneThemeOf());
    tube?.repaint();
  };
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", repaint);
  new MutationObserver(repaint).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  // The live map comes in when the still has settled (`kernel.css`), so the two motions do not overlap. The still of the globe has no motion of its own.
  const settled = still.getAnimations().map((animation) => animation.finished.catch(() => undefined));
  void Promise.all(settled).then(() => {
    requestAnimationFrame(() => {
      frame.classList.add("is-live");
      tube?.show();
      document.body.dataset["mode"] = "live";
      performance.mark("canon-3d-live");
      setTimeout(spin, FADE_MS);
    });
  });
  return true;
}
