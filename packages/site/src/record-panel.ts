/**
 * The records in the panel of the one page (roadmap C104). A link with the id of a record, `/#<id>`, shows the record in
 * the panel. The view gives its kind, its id, its facts, its open targets and its relations. Each relation is a link to
 * its record, so the back press of the browser goes to the record before. The full Lean name of a problem also finds its record, as a
 * proof board gives it (roadmap C12). The tools of canon send such links (C105).
 *
 * A long group of relations shows its first ones, and a press reads and shows more of them (roadmap C115).
 *
 * The module reads the file of the record of the link (roadmap C122), and no other record. When the record is a box of the
 * map, the live map selects the box.
 */
import { copyText, h } from "@mark1russell7/site-pages/chrome";
import { itemsUnder } from "@mark1russell7/visuals/slabs";
import { addTo, type Detail, type Relation, targetPrompt } from "./model.ts";
import { scene } from "./page-scene.ts";
import { addressWatch, closeRecordView, showTargets, showView } from "./scene-panel.ts";
import { type MoreRelations, readFault, type RecordEntry, RELATIONS_PER_FILE } from "./site-files.ts";
import { readRelations, recordEntryOf } from "./site-data.ts";
import { countWords, KIND_WORDS, labelOf } from "./stack.ts";

/** The boxes of the homes and the areas by their ids. The box has the id of its record. No target stands on a package. */
const boxes = new Map(scene.boxes.map((box) => [box.id, box]));

/** The count of the links that the panel got. A read of an older link shows nothing. */
let links = 0;

/** This function gives the item of one relation: a link to the other record, and the kind of that record. */
function relationItem(relation: Relation): HTMLElement {
  return h("li", {}, h("a", { href: `#${encodeURIComponent(relation.id)}` }, relation.title), " ", h("span", { class: "chip" }, relation.kind));
}

/**
 * This function gives the press that shows more relations of a long group. Each press reads one file and adds its
 * relations to `list`. The press goes away after the last file. After a failed read, the next press tries again.
 */
function morePress(list: HTMLElement, { count, folder }: MoreRelations): HTMLElement {
  let at = 0;
  const press = h("button", { type: "button", class: "show" });
  const label = (): void => {
    press.textContent = `Show ${String(Math.min(RELATIONS_PER_FILE, count - at))} more of ${String(count - at)}`;
  };
  label();
  press.addEventListener("click", () => {
    if (press.hasAttribute("disabled")) return;
    press.setAttribute("disabled", "");
    void readRelations(folder, at).then(
      (relations) => {
        list.append(...relations.map(relationItem));
        at += RELATIONS_PER_FILE;
        press.removeAttribute("disabled");
        if (at < count) label();
        else press.remove();
      },
      () => {
        press.removeAttribute("disabled");
        press.textContent = "The page did not get the relations. Try again.";
      },
    );
  });
  return press;
}

/**
 * This function gives the parts of the view of a record: its id, its facts and its relations. A target gets the press
 * Copy for its prompt. A box of the map with open targets gets a press that lists them.
 */
function partsOf(detail: Detail, more: RecordEntry["more"] = {}): (Node | string)[] {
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
  // A home can have thousands of relations of one type, so each list grows in place.
  for (const relation of detail.relations) addTo(groups, relation.words, relation);
  for (const [words, group] of groups) {
    const rest = more[words];
    const list = h("ul", { class: "relations" }, group.map(relationItem));
    parts.push(h("h3", {}, `${words} (${String(group.length + (rest?.count ?? 0))})`), list);
    if (rest !== undefined) parts.push(morePress(list, rest));
  }
  return parts;
}

/**
 * This function shows the record of a link in the panel. An empty link closes the view, for the back press to the address
 * with no hash. A link to no record shows a short note. A read that ends after the next link, or after the address
 * changed, shows nothing.
 */
export async function showLinked(linked: string): Promise<void> {
  links += 1;
  const link = links;
  if (linked === "") {
    closeRecordView();
    return;
  }
  const kept = addressWatch();
  let entry: RecordEntry | undefined;
  let fault: string | undefined;
  try {
    entry = await recordEntryOf(linked);
  } catch (error) {
    fault = readFault(error, "The page did not get the record. Load the page again to try again.");
  }
  if (link !== links || !kept()) return;
  if (fault !== undefined) {
    showView("No answer", fault, []);
    return;
  }
  if (entry === undefined) {
    showView("No record", `The map has no record with the id ${linked}.`, []);
    return;
  }
  const { detail, more, box } = entry;
  showView(detail.title, KIND_WORDS[detail.kind] ?? detail.kind, partsOf(detail, more), { box: box === true ? detail.id : undefined });
}
