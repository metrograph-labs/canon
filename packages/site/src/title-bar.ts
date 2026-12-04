/**
 * The tube title bar of the home page (roadmap C113): the word canon on a tube that rolls. Each face of the tube is a
 * word: canon, then one face for each view of the panel strip.
 * - A vertical drag or the wheel on the word rolls the tube by one face, and opens the view of the new face. The face
 *   canon closes the panel. The keys up and down on the word do the same.
 * - When the panel shows a view, the tube rolls to the face of that view. When the panel closes, it rolls back to canon.
 * - The words copied and no copy of the press show on the tube for a moment.
 * - The word stays a real button for the keyboard and for a screen reader. The tube is a picture under it.
 */
import { h } from "@mark1russell7/site-pages/chrome";
import { startTitle, type Title, type TitleTheme } from "@mark1russell7/visuals/orbits";
import { closePanel, onStripChange, openView, VIEWS, type ViewName } from "./scene-panel.ts";

/** The view of each face of the tube. The first face, canon, has no view. */
export const FACE_VIEWS: readonly (ViewName | undefined)[] = [undefined, ...VIEWS.map(([name]) => name)];

/** The word of each face of the tube. */
export const FACE_WORDS: readonly string[] = ["canon", ...VIEWS.map(([name]) => name)];

/** This function gives the face of a view, or the face canon for no view. */
export function faceOf(view: ViewName | undefined): number {
  return Math.max(0, FACE_VIEWS.indexOf(view));
}

/** This function gives the face after a step of `by` faces from `face`. The faces go around the tube. */
export function stepFace(face: number, by: number): number {
  return (((face + by) % FACE_WORDS.length) + FACE_WORDS.length) % FACE_WORDS.length;
}

/** The colors of the tube, from the CSS of the page. */
function tubeThemeOf(): TitleTheme {
  const css = getComputedStyle(document.documentElement);
  const value = (name: string): string => css.getPropertyValue(name).trim();
  return { face: value("--press"), ink: value("--press-ink"), rim: value("--tube-rim"), cap: value("--tube-cap") };
}

/** This function opens the view of a face, or closes the panel for the face canon. */
function openFace(face: number): void {
  const view = FACE_VIEWS[face];
  if (view === undefined) closePanel();
  else openView(view);
}

/** The tube of the page, with the function that shows it. The tube is hidden until the live scene comes in. */
export interface Tube {
  readonly title: Title;
  /** This function shows the tube over the word. */
  show(): void;
  /** This function gives the tube the colors of the page again, after a change of the theme. */
  repaint(): void;
}

/**
 * This function starts the tube under the word of the kernel, hidden. It gives undefined when the page has no word, or
 * when the browser has no WebGL 2. Then the word stays a plain button.
 */
export function startTube(): Tube | undefined {
  const heading = document.querySelector<HTMLElement>(".kernel h1");
  const button = document.querySelector<HTMLButtonElement>("#copy-prompt");
  if (!heading || !button) return undefined;
  const box = h("span", { class: "tube" });
  heading.prepend(box);
  const title = startTitle(box, { words: FACE_WORDS, theme: tubeThemeOf(), font: getComputedStyle(button).fontFamily, surface: button, onRoll: openFace });
  if (title === undefined) {
    box.remove();
    return undefined;
  }
  // The tube follows the panel: the face of its view, or canon when it closes. The first call gives the face at the start.
  let first = true;
  onStripChange((view) => {
    const face = faceOf(view);
    if (face !== title.index) title.roll(face, !first);
    first = false;
  });
  // The press puts the word copied or no copy into the button for a moment. The tube shows the word, and then rolls back.
  new MutationObserver(() => {
    const word = button.textContent.trim();
    if (word !== "" && word !== FACE_WORDS[0]) title.say(word);
  }).observe(button, { childList: true, characterData: true, subtree: true });
  button.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const face = stepFace(title.index, event.key === "ArrowDown" ? 1 : -1);
    title.roll(face);
    openFace(face);
  });
  return {
    title,
    show: () => heading.classList.add("tubed"),
    repaint: () => title.setTheme(tubeThemeOf()),
  };
}
