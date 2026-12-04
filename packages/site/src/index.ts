/**
 * The targets page of canon. It shows the counts, the map of homes, the details of a record, the target board and the
 * instructions for an agent. The home page is the kernel of `kernel.ts` (roadmap C69). The model is in `model.ts`, and the view of the map is in `graph.ts`.
 */
import { type Gap, problemIdOf, type Size, type TargetRecord } from "@mark1russell7/canon-ontology/targets";
import { byId, copyText, followHash, h, setupTheme } from "@mark1russell7/site-pages/chrome";
import { canon } from "./data.ts";
import { mountGraph } from "./graph.ts";
import { mountLive } from "./live-view.ts";
import { mountPoints } from "./points-view.ts";
import { ownersOf, pointRulesOf } from "./points.ts";
import { mountRuns } from "./runs-view.ts";
import { detailOf, filterTargets, GAP_WORDS, issuesUrl, partialResultsOf, shortName, targetCounts, titleOf, type TargetFilter } from "./model.ts";

/** The number of targets that the board shows before the button "Show more targets". */
const PAGE = 24;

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
  if (move && matchMedia("(max-width: 52rem)").matches) byId("graph").scrollIntoView({ block: "start", behavior: "smooth" });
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

// The target board.
const gap = byId<HTMLSelectElement>("gap");
const size = byId<HTMLSelectElement>("size");
const claimable = byId<HTMLInputElement>("claimable");
const words = byId<HTMLInputElement>("words");
gap.append(...all.byGap.map(([value, n]) => h("option", { value }, `${GAP_WORDS[value]} (${n})`)));
size.append(...all.bySize.map(([value, n]) => h("option", { value }, `${value} (${n})`)));
let shown = PAGE;

function card(target: TargetRecord): HTMLElement {
  const attrs = target.attrs;
  return h(
    "li",
    { class: "target" },
    h(
      "div",
      { class: "chips" },
      h("span", { class: `size size-${attrs.size}` }, attrs.size),
      h("span", { class: "chip" }, GAP_WORDS[attrs.gap]),
      attrs.claimable ? h("span", { class: "chip open" }, "Claimable") : h("span", { class: "chip" }, "Waits"),
    ),
    h("h3", {}, attrs.title),
    h("p", {}, attrs.acceptance.text),
    h(
      "p",
      { class: "meta" },
      "Home ",
      h("a", { href: `https://github.com/${attrs.home}`, rel: "noopener" }, attrs.home),
      attrs.area ? [" · area ", h("button", { "type": "button", "class": "link", "data-id": attrs.area }, shortName(canon, attrs.area))] : "",
      " · ",
      h("a", { href: issuesUrl(target), rel: "noopener" }, "Issue"),
    ),
    h("details", {}, h("summary", {}, "Why and the checks"), h("p", {}, attrs.why), h("ul", {}, attrs.acceptance.checks.map((check) => h("li", {}, check)))),
    partialResults(target),
  );
}

/** The results that settle only a part of the problem: the target stays open, and each result opens in the details. */
function partialResults(target: TargetRecord): HTMLElement | undefined {
  const results = partialResultsOf(canon, target);
  if (results.length === 0) return undefined;
  return h(
    "details",
    {},
    h("summary", {}, `Partial results (${String(results.length)})`),
    h("ul", {}, results.map((result) => h("li", {}, h("button", { "type": "button", "class": "link", "data-id": result.id }, result.name), `: ${result.summary}`))),
  );
}

function render(): void {
  const filter: TargetFilter = {
    ...(gap.value ? { gap: gap.value as Gap } : {}),
    ...(size.value ? { size: size.value as Size } : {}),
    ...(claimable.checked ? { claimable: true } : {}),
    words: words.value,
  };
  const list = filterTargets(canon.targets, filter);
  byId("target-count").textContent = `${list.length} of ${all.total} targets`;
  byId("targets").replaceChildren(...(list.length === 0 ? [h("li", { class: "empty" }, "No target passes these filters.")] : list.slice(0, shown).map(card)));
  const more = byId<HTMLButtonElement>("more");
  more.hidden = list.length <= shown;
  more.textContent = `Show more targets (${list.length - shown})`;
}
for (const control of [gap, size, claimable, words]) {
  control.addEventListener("input", () => {
    shown = PAGE;
    render();
  });
}
byId("filters").addEventListener("submit", (event) => event.preventDefault());
byId<HTMLButtonElement>("more").addEventListener("click", () => {
  shown += PAGE;
  render();
});
byId("targets").addEventListener("click", (event) => {
  const button = (event.target as Element).closest<HTMLButtonElement>("button[data-id]");
  if (!button?.dataset["id"]) return;
  select(button.dataset["id"], false);
  byId("map-title").scrollIntoView({ block: "start", behavior: "smooth" });
});
render();

// A link to a record: the address ends with the id of the record, or with the full Lean name of a problem, as a proof
// board gives it (roadmap C12). A second link in the same tab changes only the hash, so the page follows each change (C49).
followHash((linked) => {
  const record = canon.byId.has(linked) ? linked : problemIdOf(canon.byId.values(), linked);
  if (record !== undefined) select(record, false);
});
