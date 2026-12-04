/**
 * The kernel page of canon (roadmap C69). Its one button copies the instruction for an agent, from the attribute
 * `data-prompt` of the button. The targets page has the map, the target board and the runs.
 */
import { byId, copyText } from "@mark1russell7/site-pages/chrome";

const button = byId<HTMLButtonElement>("copy-prompt");
button.addEventListener("click", () => {
  void copyText(button, button.dataset["prompt"] ?? "");
});
