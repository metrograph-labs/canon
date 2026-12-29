/**
 * The row of an open target in a list (roadmap C104).
 *
 * - The summary gives the size, the title and the home. A press on it opens the work, the checks, the why and the id.
 * - The row reads the text of its details at its first opening, from the file of the record of the target (roadmap C122).
 * - The press Copy holds the id of its target in `data-id`. The page copies the instruction for an agent.
 */
import { h } from "@mark1russell7/site-pages/chrome";
import type { TargetRow, TargetWork } from "./model.ts";
import { readFault } from "./site-files.ts";

/** This function gives the parts of an open row: the work, the checks, the why and the partial results. */
function workParts(work: TargetWork): HTMLElement[] {
  return [
    h("p", {}, work.work),
    h(
      "ul",
      {},
      work.checks.map((check) => h("li", {}, check)),
    ),
    h("p", { class: "quiet" }, work.why),
    ...(work.partial === "" ? [] : [h("p", { class: "quiet" }, work.partial)]),
  ];
}

/** This function makes the row of a target. The function `read` gives the text of its details, or `undefined` when the site has none. */
export function targetRow(row: TargetRow, read: (id: string) => Promise<TargetWork | undefined>): HTMLElement {
  const work = h("div", { "class": "work", "aria-live": "polite" });
  const details = h(
    "details",
    {},
    h("summary", {}, h("span", { class: "size" }, row.size), h("span", { class: "title" }, row.title), h("span", { class: "home" }, row.home)),
    work,
    h("p", { class: "quiet" }, h("code", {}, row.id)),
  );
  let state: "none" | "reads" | "shown" = "none";
  details.addEventListener("toggle", () => {
    if (!details.open || state !== "none") return;
    state = "reads";
    read(row.id).then(
      (found) => {
        if (found === undefined) throw new Error("The site has no text for this target.");
        state = "shown";
        work.replaceChildren(...workParts(found));
      },
    ).catch((error: unknown) => {
      state = "none";
      work.replaceChildren(h("p", { class: "quiet" }, readFault(error, "The page did not get the text of this target. Close the row and open it to try again.")));
    });
  });
  return h(
    "li",
    { class: "row" },
    details,
    h("button", { "type": "button", "class": "copy", "data-id": row.id, "aria-label": `Copy the instruction for an agent: ${row.title}` }, "Copy"),
  );
}
