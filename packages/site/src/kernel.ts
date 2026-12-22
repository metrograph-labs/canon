/**
 * The kernel page of canon (roadmap C69). The word canon is its one button. The button copies the instruction for an
 * agent, from its attribute `data-prompt`, and shows the word copied for 2 seconds. A second press in that time copies
 * again and starts the 2 seconds again. When the browser refuses the copy, the
 * page shows the instruction under the word and selects it, so a person can copy it by hand.
 *
 * The still of the 3D map is under the word (roadmap C102). When the page is idle, this script imports the live scene of
 * `home-scene.ts`, and the live map comes in over the still (roadmap C104). So the first screen loads no 3D code. With
 * the data saver of the browser, or with no WebGL 2, the still stays. A press on the still opens the list of all open targets.
 * A link with the id of a record, `/#<id>`, shows the record in the panel.
 */
import { byId, copyText, followHash } from "@mark1russell7/site-pages/chrome";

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
 * The views of the panel that the address opens, for example `?targets` or `?points` (roadmap C104). The old pages
 * forward to them. `scene-panel.ts` holds the same names, and a test keeps the two equal.
 */
const VIEWS = ["targets", "numbers", "points", "runs", "agent"] as const;

/** This function imports the panel and opens one of its views. The panel has no 3D code. */
function openView(name: (typeof VIEWS)[number]): void {
  void import("./scene-panel.ts").then((panel) => panel.openView(name));
}

/** This value is true after the first import of the records. */
let records = false;

/**
 * This function shows the record of the hash of the address in the panel (roadmap C104). The tools of canon and the proof
 * boards send such links. The records are a large file, so the kernel imports them only for an address with a hash. An
 * empty hash after a record, from the back press of the browser, closes the view of the record.
 */
function showRecord(linked: string): void {
  if (linked === "" && !records) return;
  records = true;
  void import("./record-panel.ts").then((panel) => panel.showLinked(linked));
}
// A second link of canon in the same tab changes only the hash, so the page follows each change, not only the first hash.
followHash(showRecord);

/** The address of a view opens the view at once, also in the still mode. For example `?targets` lists all open targets. */
const opened = VIEWS.find((name) => new URLSearchParams(location.search).has(name));
if (opened !== undefined) openView(opened);

/**
 * A press on the still opens the list on this page. The live map covers the still, so only the still mode gets the
 * press. A press with a modifier key keeps the link, which goes to the address `?targets`.
 */
document.querySelector(".kernel .still")?.addEventListener("click", (event) => {
  if (!(event instanceof MouseEvent) || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  openView("targets");
});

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
