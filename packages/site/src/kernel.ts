/**
 * The kernel page of canon (roadmap C69). The word canon is its one button. The button copies the instruction for an
 * agent, from its attribute `data-prompt`, and shows the word copied for 2 seconds. A second press in that time copies
 * again and starts the 2 seconds again. When the browser refuses the copy, the
 * page shows the instruction under the word and selects it, so a person can copy it by hand.
 *
 * The still of the 3D map opens the live 3D map (roadmap C102), and the 3D map links to the targets page. This script
 * imports no 3D code.
 */
import { byId, copyText } from "@mark1russell7/site-pages/chrome";

/** The time in milliseconds that the button shows the result of a copy. */
const COPY_MS = 2000;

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
