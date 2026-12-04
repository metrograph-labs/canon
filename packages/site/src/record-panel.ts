/**
 * The records in the panel of the one page (roadmap C104). A link with the id of a record, `/#<id>`, shows the record in
 * the panel. The view gives its kind, its id, its facts, its open targets and its relations. Each relation is a link to
 * its record, so the back press of the browser goes to the record before. The full Lean name of a problem also finds its record, as a
 * proof board gives it (roadmap C12). The tools of canon send such links (C105).
 *
 * This module has each record of the ontology, so the kernel imports it only for an address with a hash. When the record
 * is a box of the map, the live map selects the box.
 */
import { problemIdOf } from "@mark1russell7/canon-ontology/targets";
import { copyText, h } from "@mark1russell7/site-pages/chrome";
import { itemsUnder } from "@mark1russell7/visuals/slabs";
import { scene as built } from "virtual:canon-map";
import { canon } from "./data.ts";
import { type Detail, detailOf, type Relation, targetPrompt } from "./model.ts";
import { closeRecordView, showTargets, showView } from "./scene-panel.ts";
import { countWords, KIND_WORDS, labelOf, type Scene } from "./stack.ts";

/** The scene of the build, as in `scene-panel.ts`. */
const scene = built as Scene;

/** The boxes of the map by their ids. A box of a home, an area or a package has the id of its record. */
const boxes = new Map(scene.boxes.map((box) => [box.id, box]));

/** This function gives the id of the record of a link: the id of a record, or the full Lean name of a problem. */
function idOfLink(linked: string): string | undefined {
  return canon.byId.has(linked) ? linked : problemIdOf(canon.byId.values(), linked);
}

/** This function gives the item of one relation: a link to the other record, and the kind of that record. */
function relationItem(relation: Relation): HTMLElement {
  return h("li", {}, h("a", { href: `#${encodeURIComponent(relation.id)}` }, relation.title), " ", h("span", { class: "chip" }, relation.kind));
}

/**
 * This function gives the parts of the view of a record: its id, its facts and its relations. A target gets the press
 * Copy for its prompt. A box of the map with open targets gets a press that lists them.
 */
function partsOf(detail: Detail): (Node | string)[] {
  const parts: (Node | string)[] = [h("p", { class: "record-id" }, h("code", {}, detail.id))];
  if (detail.kind === "target") {
    const copy = h("button", { type: "button", class: "copy" }, "Copy the prompt");
    copy.addEventListener("click", () => void copyText(copy, targetPrompt({ id: detail.id })));
    parts.push(copy);
  }
  if (detail.facts.length > 0) {
    const facts = detail.facts.flatMap((fact) => [h("dt", {}, fact.label), h("dd", {}, fact.url ? h("a", { href: fact.url, rel: "noopener" }, fact.value) : fact.value)]);
    parts.push(h("dl", { class: "facts" }, facts));
  }
  const box = boxes.get(detail.id);
  const targets = box === undefined ? [] : itemsUnder(scene, box, labelOf);
  if (box !== undefined && targets.length > 0) {
    const words = `${KIND_WORDS[box.kind] ?? box.kind} · ${countWords(targets.length)}`;
    const show = h("button", { type: "button", class: "show" }, `Show its ${countWords(targets.length)}`);
    show.addEventListener("click", () => showTargets(box.label, words, targets, "", box.id));
    parts.push(show);
  }
  const groups = new Map<string, Relation[]>();
  for (const relation of detail.relations) groups.set(relation.words, [...(groups.get(relation.words) ?? []), relation]);
  for (const [words, list] of groups) parts.push(h("h3", {}, `${words} (${String(list.length)})`), h("ul", { class: "relations" }, list.map(relationItem)));
  return parts;
}

/**
 * This function shows the record of a link in the panel. An empty link closes the view, for the back press to the address
 * with no hash. A link to no record shows a short note.
 */
export function showLinked(linked: string): void {
  if (linked === "") {
    closeRecordView();
    return;
  }
  const id = idOfLink(linked);
  const detail = id === undefined ? undefined : detailOf(canon, id);
  if (detail === undefined) {
    showView("No record", `The map has no record with the id ${linked}.`, []);
    return;
  }
  showView(detail.title, KIND_WORDS[detail.kind] ?? detail.kind, partsOf(detail), { box: boxes.has(detail.id) ? detail.id : undefined });
}
