/**
 * The page About of canon (roadmap C103). It shows the counts, the live numbers, the points and the map of homes. It also
 * shows the details of a record, the runs and the instructions for an agent. The list of the open targets is on the targets page
 * (`index.ts`), and the home page is the kernel of `kernel.ts`. The model is in `model.ts`, and the view of the map is in
 * `graph.ts`.
 */
import { problemIdOf } from "@mark1russell7/canon-ontology/targets";
import { byId, copyText, followHash, h, setupTheme } from "@mark1russell7/site-pages/chrome";
import { canon } from "./data.ts";
import { mountGraph } from "./graph.ts";
import { mountLive } from "./live-view.ts";
import { mountPoints } from "./points-view.ts";
import { ownersOf, pointRulesOf } from "./points.ts";
import { mountRuns } from "./runs-view.ts";
import { detailOf, targetCounts, titleOf } from "./model.ts";

setupTheme(byId<HTMLButtonElement>("theme"), "theme");
for (const [button, code] of [["copy", "install"], ["copy-prompt", "prompt"]] as const) {
  const element = byId<HTMLButtonElement>(button);
  element.addEventListener("click", () => {
    void copyText(element, byId(code).textContent ?? "");
  });
}

// The counts of the map.
const count = (kind: string): number => canon.ofKind.get(kind)?.length ?? 0;
const all = targetCounts(canon.targets);
byId("counts").replaceChildren(
  ...[
    [count("area"), "areas of code"],
    [count("repository"), "repositories"],
    [count("package"), "packages"],
    [count("problem"), "open problems"],
    [all.claimable, `claimable targets of ${all.total}`],
  ].map(([value, words]) => h("li", {}, h("strong", {}, String(value)), " ", String(words))),
);

// The live numbers of GitHub, and the age of the map (roadmap C23).
mountLive({ tiles: byId("live-tiles"), status: byId("live-status"), again: byId<HTMLButtonElement>("live-again"), mapAge: byId("map-age"), board: byId("live-board") }, __MAP_COMMIT__, all.claimable);

// The points: one for each target that a merged pull request closes (roadmap C69).
const rules = pointRulesOf(canon);
mountPoints(
  { list: byId("points"), status: byId("points-status"), again: byId<HTMLButtonElement>("points-again"), words: byId("points-words"), search: byId<HTMLAnchorElement>("points-search") },
  rules,
  ownersOf(rules.repositories),
);

// The runs of the contributions, from the file that the build writes (roadmap C19).
void mountRuns({
  status: byId("runs-status"),
  chart: byId("runs-chart"),
  ids: byId<HTMLSelectElement>("runs-ids"),
  result: byId<HTMLSelectElement>("runs-result"),
  words: byId<HTMLInputElement>("runs-words"),
  count: byId("runs-count"),
  list: byId("runs"),
  more: byId<HTMLButtonElement>("runs-more"),
});

// The details of a record.
const detail = byId("detail");
function showDetail(id: string): void {
  const record = detailOf(canon, id);
  if (!record) return;
  const groups = new Map<string, { id: string; title: string; kind: string }[]>();
  for (const relation of record.relations) groups.set(relation.words, [...(groups.get(relation.words) ?? []), relation]);
  detail.replaceChildren(
    h("p", { class: "kind" }, record.kind),
    h("h3", {}, record.title),
    h("p", { class: "id" }, h("code", {}, record.id)),
    record.facts.length === 0
      ? ""
      : h(
          "dl",
          {},
          record.facts.flatMap((fact) => [h("dt", {}, fact.label), h("dd", {}, fact.url ? h("a", { href: fact.url, rel: "noopener" }, fact.value) : fact.value)]),
        ),
    ...[...groups].flatMap(([words, list]) => [
      h("h4", {}, `${words} (${list.length})`),
      h(
        "ul",
        { class: "relations" },
        list.map((relation) =>
          h(
            "li",
            {},
            h("button", { "type": "button", "class": "link", "data-id": relation.id }, relation.title),
            " ",
            h("span", { class: "kind-chip" }, relation.kind),
          ),
        ),
      ),
    ]),
  );
}
detail.addEventListener("click", (event) => {
  const button = (event.target as Element).closest<HTMLButtonElement>("button[data-id]");
  if (button?.dataset["id"]) select(button.dataset["id"], true);
});

// The map.
const graph = mountGraph(byId("graph"), canon, (id) => select(id, false));
function select(id: string, move: boolean): void {
  if (!canon.byId.has(id)) return;
  showDetail(id);
  graph.select(id);
  history.replaceState(null, "", `#${encodeURIComponent(id)}`);
  if (move && matchMedia("(max-width: 52rem)").matches) holdMap();
}

/** This function scrolls the map to the top of the window. The scroll is smooth only when the visitor lets the page move. */
function showMap(): void {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  byId("graph").scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
}

/** The function that ends the hold of the map, or undefined when the page holds no map. The page has at most one hold. */
let release: (() => void) | undefined;

/**
 * This function scrolls the map to the top of the window, and keeps it there (roadmap C105). The live numbers and the
 * points come later from GitHub, above the map. A smooth scroll goes to the old place of the map, so they push the
 * map down. Thus each move of the map scrolls it back, until the visitor scrolls, presses or types.
 */
function holdMap(): void {
  release?.();
  const graph = byId("graph");
  const topOf = (): number => graph.getBoundingClientRect().top + scrollY;
  let top = topOf();
  const watch = new ResizeObserver(() => {
    const now = topOf();
    if (Math.abs(now - top) < 1) return;
    top = now;
    showMap();
  });
  watch.observe(document.querySelector("main") ?? document.body);
  const inputs = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
  const stop = (): void => {
    watch.disconnect();
    for (const type of inputs) removeEventListener(type, stop, true);
    release = undefined;
  };
  for (const type of inputs) addEventListener(type, stop, { capture: true, passive: true });
  release = stop;
  showMap();
}
byId<HTMLButtonElement>("fit").addEventListener("click", () => graph.fit());

// The search of the records: a list of the names of the areas, the packages and the repositories.
const names = new Map<string, string>();
for (const kind of ["area", "repository", "package", "function", "problem"]) {
  for (const record of canon.ofKind.get(kind) ?? []) names.set(`${titleOf(canon, record.id)} (${kind})`, record.id);
}
byId("records").replaceChildren(...[...names.keys()].map((name) => h("option", { value: name })));
const find = byId<HTMLInputElement>("find");
find.addEventListener("change", () => {
  const id = names.get(find.value) ?? (canon.byId.has(find.value) ? find.value : undefined);
  if (id) select(id, false);
});

// A link to a record: the address ends with the id of the record, or with the full Lean name of a problem, as a proof
// board gives it (roadmap C12). A second link in the same tab changes only the hash, so the page follows each change (C49).
// The home page and the targets page send a link with a hash to this page (roadmap C102), and so do the tools of canon
// (C105). The map is below the first screen, so a link scrolls it into view at each width.
followHash((linked) => {
  const record = canon.byId.has(linked) ? linked : problemIdOf(canon.byId.values(), linked);
  if (record === undefined) return;
  select(record, false);
  holdMap();
});
