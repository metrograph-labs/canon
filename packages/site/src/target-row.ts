/**
 * The row of an open target in a list (roadmap C104). The targets page and the panel of the live scene on the home page
 * both use it, so the two lists show the same facts.
 *
 * - The summary gives the size, the title and the home. A press on it opens the work, the checks, the why and the id.
 * - The press Copy holds the id of its target in `data-id`. The page copies the instruction for an agent.
 */
import { h } from "@mark1russell7/site-pages/chrome";
import type { TargetFacts } from "./model.ts";

/** This function makes the row of a target from its facts. */
export function targetRow(facts: TargetFacts): HTMLElement {
  return h(
    "li",
    { class: "row" },
    h(
      "details",
      {},
      h("summary", {}, h("span", { class: "size" }, facts.size), h("span", { class: "title" }, facts.title), h("span", { class: "home" }, facts.home)),
      h("p", {}, facts.work),
      h(
        "ul",
        {},
        facts.checks.map((check) => h("li", {}, check)),
      ),
      h("p", { class: "quiet" }, facts.why),
      facts.partial === "" ? undefined : h("p", { class: "quiet" }, facts.partial),
      h("p", { class: "quiet" }, h("code", {}, facts.id)),
    ),
    h("button", { "type": "button", "class": "copy", "data-id": facts.id, "aria-label": `Copy the instruction for an agent: ${facts.title}` }, "Copy"),
  );
}
