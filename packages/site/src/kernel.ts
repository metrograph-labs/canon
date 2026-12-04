/**
 * The kernel page of canon (roadmap C69). The word canon is its one button. The button copies the instruction for an
 * agent, from its attribute `data-prompt`, and shows the word copied for 2 seconds. When the browser refuses the copy, the
 * page shows the instruction under the word and selects it, so a person can copy it by hand. The targets page has the
 * map, the target board and the runs.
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
 * The button shows a result for `COPY_MS`, and a press in that time does nothing. The reason: `copyText` of `site-pages`
 * 0.8.14 reads the label at each press. So a second press reads the word copied and keeps it. Roadmap C72 moves this
 * guard into `copyText`, and then this flag goes away.
 */
let busy = false;

button.addEventListener("click", () => {
  if (busy) return;
  busy = true;
  void copyText(button, prompt, { copied: "copied", failed: "no copy", ms: COPY_MS }).then((copied) => {
    if (!copied) showPrompt();
    status.textContent = copied ? "The prompt is on the clipboard." : "The browser refused the copy. The prompt is under the word, and it is selected.";
    window.setTimeout(() => {
      status.textContent = "";
      busy = false;
    }, COPY_MS);
  });
});
