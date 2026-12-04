/**
 * The 3D map page of canon (roadmap C69): the boxes of the flat map as slabs, with one cube for each open target. The
 * still of the kernel opens it (roadmap C102), so the kernel loads no 3D code.
 * - A drag or the arrow keys turn the map. The buttons and the keys `T` and `F` show the 3D view or the flat view.
 * - A click or the key `N` (next) or `P` (previous) selects a stack. The panel tells its box and its open targets.
 * - `Esc` closes the panel, and else goes back to the kernel. The back button of the browser also goes back.
 * - With no WebGL 2, the page shows a still picture of the same map.
 */
import { byId } from "@mark1russell7/site-pages/chrome";
import { fitView, stageSupported } from "@mark1russell7/visuals";
import { createStage, type Stage } from "@mark1russell7/visuals/three";
import { scene as built } from "virtual:canon-map";
import { mapContent, type MapPick, type MapTheme } from "./map-content.ts";
import { spotOrder, type Scene } from "./stack.ts";
import { stillFile } from "./still.ts";

/** The scene of the build. The plugin of `vite.config.ts` makes it with `buildScene`, so it has the type `Scene`. */
const scene = built as Scene;

const DEG = Math.PI / 180;

/** The most titles that the panel lists for one box. */
const LISTED = 8;

/** The word for each kind of box. */
const KIND_WORDS: Readonly<Record<string, string>> = { repository: "home", group: "group", area: "area", package: "package", root: "map" };

const root = byId("stage");
const tip = byId("tip");
const still = byId<HTMLImageElement>("still");
const info = byId("info");
const back = byId<HTMLAnchorElement>("back");
const viewButtons = [...document.querySelectorAll<HTMLButtonElement>("[data-view]")];

/** The colors of the page, from its CSS, so the map follows the light and dark themes. */
function themeOf(): MapTheme {
  const css = getComputedStyle(document.documentElement);
  const value = (name: string): string => css.getPropertyValue(name).trim();
  return {
    sky: value("--sky"),
    ground: value("--ground"),
    levels: [value("--l0"), value("--l1"), value("--l2"), value("--l3")],
    stack: value("--press"),
    hover: value("--hover"),
    pick: value("--pick"),
  };
}

/** This function gives the words of a count of open targets. */
function countWords(count: number): string {
  return count === 0 ? "no open target" : count === 1 ? "1 open target" : `${count} open targets`;
}

/** This function shows the box of a pick and its open targets in the panel, or hides the panel for no pick. */
function show(pick: MapPick | undefined): void {
  info.hidden = pick === undefined;
  if (pick === undefined) return;
  const { node, targets } = pick;
  byId("info-name").textContent = node.label;
  byId("info-kind").textContent = `${KIND_WORDS[node.kind] ?? node.kind} · ${countWords(targets.length)}`;
  byId("info-list").replaceChildren(...targets.slice(0, LISTED).map((t) => Object.assign(document.createElement("li"), { textContent: t.title })));
  byId("info-more").textContent = targets.length > LISTED ? `and ${targets.length - LISTED} more` : "";
}

/**
 * This function shows the still picture: the tall still on a narrow screen, else the wide still. The still has the theme
 * of the page: the choice of the visitor, else the theme of the system (roadmap C102).
 */
function showStill(): void {
  const chosen = document.documentElement.dataset["theme"];
  const dark = chosen === "dark" || (chosen !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  still.src = `./${stillFile(matchMedia("(max-width: 40rem)").matches, dark ? "dark" : "light")}`;
  document.body.dataset["mode"] = "still";
  performance.mark("canon-3d-still");
}

/** This function marks the button of a view as pressed. */
function pressView(view: string): void {
  for (const button of viewButtons) button.setAttribute("aria-pressed", String(button.dataset["view"] === view));
}

/** This function starts the live map, and gives undefined when the browser cannot draw it. */
function startStage(): Stage<MapPick, MapTheme> | undefined {
  if (!stageSupported()) return undefined;
  // A portrait screen turns the map upright, so its long side runs down the screen. From 28 degrees off vertical, the map fills most of a phone.
  const portrait = root.clientWidth < root.clientHeight;
  const views = {
    tilt: portrait ? fitView({ polar: 28 * DEG, azimuth: 90 * DEG }, 1.02) : fitView({ polar: 55 * DEG, azimuth: 22 * DEG }, 1.02),
    flat: fitView({ polar: 0.001, azimuth: 0 }, 1.02),
  };
  return createStage(root, {
    content: mapContent(scene, () => root.clientHeight),
    theme: themeOf(),
    label: "The map of homes in 3D. Each cube is one open target. The arrow keys turn the map. N and P select a stack.",
    views,
    home: "tilt",
    keys: { t: "tilt", f: "flat" },
    onHover(pick) {
      tip.hidden = pick === undefined;
      if (pick !== undefined) tip.textContent = `${pick.node.label}: ${pick.targets.length}`;
    },
    onSelect(pick) {
      selected = pick === undefined ? -1 : order.indexOf(pick.node.id);
      show(pick);
    },
  });
}

const order = spotOrder(scene);
const nodes = new Map(scene.nodes.map((n) => [n.id, n]));
let selected = -1;
const stage = startStage();

/** This function selects the stack at a step from the selected stack, in the order of `spotOrder`, and shows it. */
function step(by: number): void {
  if (stage === undefined || order.length === 0) return;
  selected = (selected + by + order.length) % order.length;
  const node = nodes.get(order[selected] ?? "");
  if (node === undefined) return;
  stage.select(node.id);
  show({ node, targets: scene.stacks[node.id] ?? [] });
}

if (stage === undefined) {
  showStill();
} else {
  document.body.dataset["mode"] = "live";
  // The stage draws its first frame in the next animation frame. This callback comes after it, so the mark is the time of that frame.
  requestAnimationFrame(() => performance.mark("canon-3d-live"));
  // The map takes the keyboard focus when the page opens, so the arrow keys, `N` and `P` work at once (roadmap C93).
  stage.canvas.focus({ preventScroll: true });
  root.addEventListener("pointermove", (event) => {
    // The tip goes to the left of the pointer when it does not fit on its right.
    const right = event.offsetX + 14 + tip.offsetWidth <= root.clientWidth;
    tip.style.transform = `translate(${right ? event.offsetX + 14 : event.offsetX - 14 - tip.offsetWidth}px, ${event.offsetY + 14}px)`;
  });
  for (const button of viewButtons) {
    button.addEventListener("click", () => {
      const view = button.dataset["view"] ?? "tilt";
      pressView(view);
      stage.setView(view, true);
    });
  }
  stage.canvas.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const key = event.key.toLowerCase();
    if (key === "t" || key === "home" || key === "0") pressView("tilt");
    if (key === "f") pressView("flat");
    if (key === "n" || key === "p") {
      event.preventDefault();
      step(key === "n" ? 1 : -1);
    }
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => stage.setTheme(themeOf()));
}

/** This function closes the panel and clears the selection. */
function close(): void {
  stage?.select(undefined);
  show(undefined);
}

byId("info-close").addEventListener("click", close);
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  event.preventDefault();
  if (!info.hidden) close();
  else back.click();
});
