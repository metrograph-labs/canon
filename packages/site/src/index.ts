/**
 * The targets page of canon (roadmap C103): the open targets that an agent can take at this time, with one search field.
 * - Each row gives the size, the title and the home of a target. A press on the title opens its work, its checks and its why.
 * - The press Copy copies the instruction for an agent with the id of the target.
 * - The page About (`about.ts`) has the map of homes, the numbers, the points and the runs. The home page is `kernel.ts`.
 */
import type { TargetRecord } from "@mark1russell7/canon-ontology/targets";
import { byId, copyText, h } from "@mark1russell7/site-pages/chrome";
import { canon } from "./data.ts";
import { filterTargets, GAP_WORDS, partialResultsOf, targetCounts, targetPrompt } from "./model.ts";

const all = targetCounts(canon.targets);
const list = byId("targets");
const find = byId<HTMLInputElement>("find");
const count = byId("count");

/** This function makes the row of a target: its summary, the details that a press opens, and the press Copy. */
function row(target: TargetRecord): HTMLElement {
  const attrs = target.attrs;
  const partial = partialResultsOf(canon, target);
  return h(
    "li",
    { class: "row" },
    h(
      "details",
      {},
      h("summary", {}, h("span", { class: "size" }, attrs.size), h("span", { class: "title" }, attrs.title), h("span", { class: "home" }, attrs.home)),
      h("p", {}, attrs.acceptance.text),
      h("ul", {}, attrs.acceptance.checks.map((check) => h("li", {}, check))),
      h("p", { class: "quiet" }, `${GAP_WORDS[attrs.gap]}. ${attrs.why}`),
      partial.length === 0 ? undefined : h("p", { class: "quiet" }, `Partial results: ${partial.map((result) => `${result.name}: ${result.summary}`).join(" · ")}`),
      h("p", { class: "quiet" }, h("code", {}, target.id)),
    ),
    h("button", { "type": "button", "class": "copy", "data-id": target.id, "aria-label": `Copy the instruction for an agent: ${attrs.title}` }, "Copy"),
  );
}

/** This function shows the claimable targets that hold the words of the search field. */
function render(): void {
  const shown = filterTargets(canon.targets, { claimable: true, words: find.value });
  count.textContent = find.value.trim() === "" ? `${all.claimable} targets that you can take. The smaller targets come first.` : `${shown.length} of ${all.claimable} targets.`;
  list.replaceChildren(...(shown.length === 0 ? [h("li", { class: "empty" }, "No target has these words.")] : shown.map(row)));
}

find.addEventListener("input", render);
list.addEventListener("click", (event) => {
  const button = (event.target as Element).closest<HTMLButtonElement>("button[data-id]");
  const target = canon.targets.find((candidate) => candidate.id === button?.dataset["id"]);
  if (button && target) void copyText(button, targetPrompt(target));
});
const waits = all.total - all.claimable;
byId("waits").textContent = waits === 0 ? "" : `${waits} more targets wait for the maintainer or for other targets.`;
render();
