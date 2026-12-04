/**
 * The kernel page of canon (roadmap C69). The word canon is its one button. The button copies the instruction for an
 * agent, from its attribute `data-prompt`, and shows the word copied for a short time. The targets page has the map, the target board and the runs.
 */
import { byId, copyText } from "@mark1russell7/site-pages/chrome";

const button = byId<HTMLButtonElement>("copy-prompt");
button.addEventListener("click", () => {
  void copyText(button, button.dataset["prompt"] ?? "", { copied: "copied", failed: "no copy" });
});
