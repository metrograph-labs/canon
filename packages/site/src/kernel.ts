/**
 * The kernel page of canon (roadmap C69). The word canon is its one button. The button copies the instruction for an
 * agent, from its attribute `data-prompt`, and shows the word copied for 2 seconds. A second press in that time copies
 * again and starts the 2 seconds again. When the browser refuses the copy, the
 * page shows the instruction under the word and selects it, so a person can copy it by hand.
 *
 * The still of the 3D map opens the live 3D map (roadmap C102). When the page is idle, this script imports the live scene
 * of `home-scene.ts`, and the live map comes in over the still (roadmap C104). So the first screen loads no 3D code. With
 * the data saver of the browser, the still stays.
 */
import { byId, copyText } from "@mark1russell7/site-pages/chrome";

/** The time in milliseconds that the button shows the result of a copy. */
const COPY_MS = 2000;

/** The longest time in milliseconds from the load of the page to the import of the live scene. */
const IDLE_MS = 1500;

const button = byId<HTMLButtonElement>("copy-prompt");
const prompt = button.dataset["prompt"] ?? "";
const status = byId("copy-status");

/** This function shows the instruction under the word, one time, and selects its text. */
function showPrompt(): void {
  let text = document.getElementById("prompt-text");
  if (text === null) {
    text = document.createElement("p");
    text.id = "prompt-text";
    text.className = "prompt";
    text.textContent = prompt;
    button.closest("h1")?.after(text);
  }
  getSelection()?.selectAllChildren(text);
}

/**
 * The timer that clears the status. A press in the result time copies again, and `copyText` starts the time of the
 * button again. So each press also starts this timer again, and the status and the button end together.
 */
let clear: number | undefined;

button.addEventListener("click", () => {
  void copyText(button, prompt, { copied: "copied", failed: "no copy", ms: COPY_MS }).then((copied) => {
    if (!copied) showPrompt();
    status.textContent = copied ? "The prompt is on the clipboard." : "The browser refused the copy. The prompt is under the word, and it is selected.";
    window.clearTimeout(clear);
    clear = window.setTimeout(() => {
      status.textContent = "";
    }, COPY_MS);
  });
});

/** This function imports the live scene and starts it. The mark `canon-3d-import` tells the probes where the 3D code starts. */
function startLive(): void {
  performance.mark("canon-3d-import");
  void import("./home-scene.ts").then((scene) => scene.startScene());
}

/**
 * The address `?targets` opens the list of all open targets at once, also in the still mode (roadmap C104). The targets
 * page forwards to this address. `scene-panel.ts` holds the name of the parameter, and a test keeps the two equal.
 */
if (new URLSearchParams(location.search).has("targets")) void import("./scene-panel.ts").then((panel) => panel.showBoard());

/** The data saver of the browser, where the browser tells it. */
const saveData = (navigator as Navigator & { readonly connection?: { readonly saveData?: boolean } }).connection?.saveData === true;

if (!saveData) {
  const idle = (): void => {
    if ("requestIdleCallback" in window) requestIdleCallback(startLive, { timeout: IDLE_MS });
    else setTimeout(startLive, 200);
  };
  if (document.readyState === "complete") idle();
  else addEventListener("load", idle, { once: true });
}
