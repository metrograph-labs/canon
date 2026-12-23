/**
 * The views of the strip of the panel, other than the board list (roadmap C104). These views are the numbers, the points,
 * the runs and the instructions for an agent. They were the sections of the page About, which forwards to them.
 *
 * The module makes each view at its first show, and keeps it. Thus the live numbers, the points and the runs read GitHub
 * and the site only when a visitor opens their view, and only one time. The module has only the counts of the records, and
 * the view of the points reads its points from a file (roadmap C122). It has no 3D code.
 */
import { copyText, h } from "@mark1russell7/site-pages/chrome";
import { mountLive } from "./live-view.ts";
import { AGENT_PROMPT, AGENTS_PAGE } from "./model.ts";
import { showPoints } from "./points-view.ts";
import { mountRuns } from "./runs-view.ts";
import { openView, showView, type ViewName } from "./scene-panel.ts";
import { readPoints, summary } from "./site-data.ts";
import "./views.css";

/** The command that starts the work by hand: it clones canon, installs it and lists the open targets. */
export const START_COMMAND = "git clone https://github.com/metrograph-labs/canon && cd canon && corepack enable && pnpm install && pnpm canon targets";

/** A view of the strip: its title, the words under the title, and the function that makes its parts. */
interface StripView {
  readonly title: string;
  readonly words: string;
  readonly make: () => HTMLElement;
}

/** This function gives a row with the status of a read and the press that reads again. */
function readTools(status: HTMLElement, again: HTMLButtonElement): HTMLElement {
  return h("div", { class: "read-tools" }, status, again);
}

/** This function gives an empty status line that a screen reader tells at each change. */
function statusLine(): HTMLElement {
  return h("p", { "class": "note", "aria-live": "polite" });
}

/** This function gives the press that reads the numbers again. */
function againButton(): HTMLButtonElement {
  return h("button", { type: "button" }, "Read again");
}

/** This function makes the view of the numbers: the size of the map, the age of the map and the live numbers of GitHub. */
function numbersView(): HTMLElement {
  const count = (kind: string): number => summary.counts[kind] ?? 0;
  // The count of the command `canon count`, so the site and the command give one number (roadmap C108).
  const all = summary.targets;
  const counts = h(
    "ul",
    { "class": "counts", "aria-label": "The size of the map" },
    (
      [
        [count("area"), "areas of code"],
        [count("repository"), "repositories"],
        [count("package"), "packages"],
        [count("problem"), "open problems"],
        [all.claimable, `claimable targets of ${String(all.total)}`],
      ] as const
    ).map(([value, words]) => h("li", {}, h("strong", {}, String(value)), " ", words)),
  );
  const mapAge = h("p", { class: "note map-age" });
  const status = statusLine();
  const again = againButton();
  const board = h("p", { class: "board-line" });
  const tiles = h("ul", { "class": "tiles", "aria-label": "The live numbers of the target board and of the pull requests from outside" });
  mountLive({ tiles, status, again, mapAge, board }, __MAP_COMMIT__, all.claimable, summary.closed);
  return h(
    "div",
    {},
    counts,
    mapAge,
    h("h3", {}, "Live numbers"),
    readTools(status, again),
    board,
    tiles,
    h(
      "p",
      { class: "note" },
      "Each number is a link to the page of GitHub that gives it. The number of the done targets is the count of the ledger at the last build. A pull request and an agent count only when they come from outside the team of canon. The team file of the ontology names the accounts of the team, and bots do not count.",
    ),
  );
}

/** This function makes the view of the points: one row for each person, with the rank, the login and the count (roadmap C69). */
function pointsView(): HTMLElement {
  const list = h("ol", { "class": "points-list", "aria-label": "The people with the most points" });
  const status = statusLine();
  const again = againButton();
  const tools = readTools(status, again);
  const words = h("div", { "class": "note points-words", "aria-live": "polite" });
  const search = h("a", { href: "https://github.com/search?type=pullrequests", rel: "noopener" }, "The search of GitHub");
  const start = (): void => {
    tools.hidden = false;
    again.disabled = true;
    status.textContent = "The page reads the points.";
    readPoints().then(
      (points) => {
        tools.hidden = true;
        showPoints({ list, words, search }, points);
      },
      () => {
        status.textContent = "The page did not get the points.";
        again.disabled = false;
        again.addEventListener("click", start, { once: true });
      },
    );
  };
  start();
  return h(
    "div",
    {},
    h("p", {}, "You get one point for each target that your merged pull request closes. Put the line ", h("code", {}, "Target: <the id of the target>"), " in the body of the pull request."),
    tools,
    list,
    words,
    h(
      "p",
      { class: "note" },
      "A pull request in a repository of the map gives a point when the map no longer has its target. The daily import then adds the target to the ledger of the closed targets. The first merge gets the point. The proposer of a target kind also gets one point when another person closes a target of the kind. The team and bots get no points. ",
      search,
      " shows each pull request that names a target.",
    ),
  );
}

/** This function gives a field of the filters of the runs: its words, and the control. */
function filterField(words: string, control: HTMLElement, grow = false): HTMLElement {
  return h("label", grow ? { class: "grow" } : {}, h("span", {}, words), control);
}

/** This function gives a choice of the filters of the runs, with one option for each pair of value and words. */
function filterChoice(pairs: readonly (readonly [string, string])[]): HTMLSelectElement {
  return h(
    "select",
    {},
    pairs.map(([value, words]) => h("option", { value }, words)),
  );
}

/** This function makes the view of the runs: a chart of the time of each run, the filters and the list (roadmap C19). */
function runsView(): HTMLElement {
  const status = statusLine();
  const chart = h("div", { class: "run-chart-wrap" });
  const ids = filterChoice([
    ["all", "All runs"],
    ["targets", "Runs with a target"],
    ["roadmap", "Runs with a roadmap item"],
  ]);
  const result = filterChoice([
    ["all", "All results"],
    ["merged", "Merged"],
    ["open", "Open"],
    ["closed", "Closed"],
  ]);
  const words = h("input", { type: "search", placeholder: "C19, waterfall, #84", autocomplete: "off" });
  const count = statusLine();
  const list = h("ol", { class: "run-list" });
  const more = h("button", { type: "button", hidden: true }, "Show more runs");
  void mountRuns({ status, chart, ids, result, words, count, list, more });
  return h(
    "div",
    {},
    h("p", {}, "A run starts at the claim of its target and ends at its merge or close. Open a run to see a waterfall of its claim, its pull request and each check."),
    status,
    h("figure", { class: "run-figure" }, h("figcaption", { class: "note" }, "The time of each run, on a log scale. The newest run is at the right. Select a mark to open its run."), chart),
    h("form", { "class": "filters", "aria-label": "Filter the runs" }, filterField("Ids", ids), filterField("Result", result), filterField("Words", words, true)),
    count,
    list,
    h("p", {}, more),
    h("p", { class: "note" }, "The same runs go to an OpenTelemetry store as traces, with the same ids."),
  );
}

/** This function gives a command with the press Copy at its right. */
function commandRow(text: string): HTMLElement {
  const copy = h("button", { type: "button", class: "copy" }, "Copy");
  copy.addEventListener("click", () => void copyText(copy, text));
  return h("div", { class: "command" }, h("code", {}, text), copy);
}

/** This function makes the view of the instructions for an agent: the prompt, the start command and the three steps. */
function agentView(): HTMLElement {
  const list = h("a", { "href": "?targets", "data-view": "targets" }, "the list of the open targets");
  return h(
    "div",
    {},
    h("p", {}, "Give your agent this instruction. The agent page tells it how to choose a target, claim it, do the work and open the pull request."),
    commandRow(AGENT_PROMPT),
    h("p", {}, "Or start the work yourself:"),
    commandRow(START_COMMAND),
    h(
      "ol",
      { class: "steps" },
      h("li", {}, h("strong", {}, "Choose"), " a target on ", list, ". The smaller targets come first."),
      h("li", {}, h("strong", {}, "Claim"), " it: write ", h("code", {}, "/claim"), " on its issue. A claim stops after 48 hours with no pull request."),
      h("li", {}, h("strong", {}, "Close"), " it with one pull request to its home. The acceptance checks of the target tell when the work is done."),
    ),
    h(
      "p",
      { class: "note" },
      h("a", { href: AGENTS_PAGE }, "The agent page"),
      ", ",
      h("a", { href: "https://github.com/metrograph-labs/canon/issues?q=is%3Aissue+is%3Aopen+label%3Atarget" }, "the open target issues"),
      ", ",
      h("a", { href: "releases/" }, "Releases"),
      " and ",
      h("a", { href: "status/" }, "Status"),
      ".",
    ),
  );
}

/** The views of the strip, other than the board list of `scene-panel.ts`. */
const VIEWS: Readonly<Record<Exclude<ViewName, "targets">, StripView>> = {
  numbers: { title: "canon in numbers", words: "The size of the map, and the live numbers of GitHub.", make: numbersView },
  points: { title: "Points", words: "One point for each target that a merged pull request closes.", make: pointsView },
  runs: { title: "Contribution runs", words: "Each pull request is one run, from its claim to its merge.", make: runsView },
  agent: { title: "Connect your agent", words: "One instruction starts the work of an agent.", make: agentView },
};

/** The views that the module made, by their names. */
const made = new Map<ViewName, HTMLElement>();

/**
 * This function shows a view of the strip in the panel. The board list stays in `scene-panel.ts`. A link of a view to
 * another view of the strip, `a[data-view]`, opens that view in the panel. A press with a modifier key keeps the link.
 */
export function showStripView(name: Exclude<ViewName, "targets">): void {
  const view = VIEWS[name];
  let element = made.get(name);
  if (element === undefined) {
    element = view.make();
    element.classList.add("view", `view-${name}`);
    element.addEventListener("click", (event) => {
      const link = (event.target as Element).closest<HTMLAnchorElement>("a[data-view]");
      if (link === null || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (link.dataset["view"] === "targets") openView("targets");
    });
    made.set(name, element);
  }
  showView(view.title, view.words, [element], { name });
}
