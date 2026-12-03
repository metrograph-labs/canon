/**
 * The view of the contribution runs (roadmap C19). It reads `runs.json` after the first paint, and shows a chart of the
 * runs, the filters, and a list. A click on a run, or on its dot in the chart, opens the waterfall of its spans. The
 * pure parts are in `runs.ts`.
 */
import { h, svg } from "@mark1russell7/site-pages/chrome";
import {
  chartOf,
  countRuns,
  countWords,
  filterRuns,
  type PageRun,
  type PageRuns,
  pageRunsOf,
  readWords,
  RESULT_WORDS,
  type RunFilter,
  type RunIds,
  type RunResult,
  runRowOf,
  RUNS_FILE,
  RUNS_SHOWN,
  waterfallOf,
} from "./runs.ts";

/** The longest time of the read of the file of the runs, in milliseconds. */
const READ_LIMIT_MS = 20_000;

/**
 * The size of the chart, in CSS pixels. The width is the width of its box, so the text and the marks keep their size on
 * each screen. A box with no width yet gets `width`.
 */
const CHART = { width: 720, height: 200, left: 52, right: 12, top: 10, bottom: 10 } as const;

/** The elements of the runs. */
export interface RunsElements {
  readonly status: HTMLElement;
  readonly chart: HTMLElement;
  readonly ids: HTMLSelectElement;
  readonly result: HTMLSelectElement;
  readonly words: HTMLInputElement;
  readonly count: HTMLElement;
  readonly list: HTMLElement;
  readonly more: HTMLButtonElement;
}

/** This function gives the element id of the row of a run. */
function rowId(run: PageRun): string {
  return `run-${String(run.number)}`;
}

/** This function gives the waterfall of a run: a time axis and one bar for each span after the first. */
function waterfallElement(run: PageRun, now: number): HTMLElement {
  const waterfall = waterfallOf(run, now);
  const bars = waterfall.bars.map((bar) => {
    const fill = h("span", { class: `bar bar-${bar.status}` });
    fill.style.setProperty("--left", `${(bar.left * 100).toFixed(3)}%`);
    fill.style.setProperty("--width", `${(bar.width * 100).toFixed(3)}%`);
    const sign = bar.status === "error" ? "✕ " : "";
    const name = bar.url === undefined ? h("span", {}, `${sign}${bar.name}`) : h("a", { href: bar.url, rel: "noopener" }, `${sign}${bar.name}`);
    return h(
      "li",
      { class: `span span-${bar.kind}`, title: `${bar.name}: starts ${bar.after} after the start of the run, ${bar.words}` },
      h("span", { class: "span-name" }, name),
      h("span", { class: "span-track", "aria-hidden": "true" }, fill),
      h("span", { class: "span-words" }, bar.words),
    );
  });
  return h(
    "div",
    { class: "waterfall" },
    h("p", { class: "axis", "aria-hidden": "true" }, h("span", {}, "0 s"), h("span", {}, waterfall.total)),
    h("ol", { class: "spans", "aria-label": `The spans of run #${String(run.number)}, in the order of their start. The whole run takes ${waterfall.total}.` }, bars),
  );
}

/** This function gives the row of a run. The waterfall is made when the row opens for the first time. */
function rowElement(run: PageRun, now: number): HTMLElement {
  const row = runRowOf(run, now);
  const ids = row.ids.map((id) => h("span", { class: "chip" }, id));
  const details = h(
    "details",
    {},
    h(
      "summary",
      {},
      h("span", { class: "run-number" }, row.number),
      h("span", { class: "run-title" }, run.title, ids.length > 0 ? h("span", { class: "chips" }, ids) : null),
      h("span", { class: `result result-${run.result}` }, RESULT_WORDS[run.result]),
      h("span", { class: "run-time" }, h("strong", {}, row.duration), h("span", { class: "note" }, row.age)),
    ),
  );
  const fill = (): void => {
    if (details.dataset["filled"] === "true") return;
    details.dataset["filled"] = "true";
    details.append(
      h(
        "p",
        { class: "run-meta note" },
        `${run.author}${run.bot ? " (a bot)" : ""} · ${row.checks} · `,
        h("a", { href: run.url, rel: "noopener" }, "the pull request"),
        " · trace ",
        h("code", {}, run.traceId),
      ),
      waterfallElement(run, now),
    );
  };
  details.addEventListener("toggle", () => {
    if (details.open) fill();
  });
  return h("li", { id: rowId(run), class: "run" }, details);
}

/** This function gives the chart: a dot for each run, at its start and its duration, with the ticks of the duration axis. */
function chartElement(runs: readonly PageRun[], now: number, open: (run: PageRun) => void, width: number): SVGSVGElement {
  const chart = chartOf(runs, now);
  const plotWidth = Math.max(1, width - CHART.left - CHART.right);
  const plotHeight = CHART.height - CHART.top - CHART.bottom;
  const xOf = (x: number): number => CHART.left + x * plotWidth;
  const yOf = (y: number): number => CHART.top + (1 - y) * plotHeight;
  const ticks = chart.ticks.map((tick) =>
    svg(
      "g",
      { class: "tick" },
      svg("line", { x1: CHART.left, x2: CHART.left + plotWidth, y1: yOf(tick.y), y2: yOf(tick.y) }),
      svg("text", { x: CHART.left - 8, y: yOf(tick.y), "text-anchor": "end", "dominant-baseline": "middle" }, tick.label),
    ),
  );
  const byNumber = new Map(runs.map((run) => [run.number, run]));
  const dots = chart.dots.map((dot) => {
    const x = xOf(dot.x);
    const y = yOf(dot.y);
    const mark =
      dot.result === "closed"
        ? svg("rect", { class: "mark", x: x - 4, y: y - 4, width: 8, height: 8 })
        : svg("circle", { class: "mark", cx: x, cy: y, r: dot.result === "open" ? 3.5 : 4.5 });
    const link = svg("a", { class: `dot dot-${dot.result}`, href: `#run-${String(dot.number)}`, "aria-label": dot.label }, svg("title", {}, dot.label), svg("circle", { class: "hit", cx: x, cy: y, r: 12 }), mark);
    link.addEventListener("click", (event) => {
      const run = byNumber.get(dot.number);
      if (run === undefined) return;
      event.preventDefault();
      open(run);
    });
    return link;
  });
  return svg(
    "svg",
    { class: "run-chart", viewBox: `0 0 ${String(width)} ${String(CHART.height)}`, role: "group", "aria-label": "A dot for each run: its start along the axis, and its duration up the axis, on a log scale." },
    ticks,
    dots,
  );
}

/** The legend of the chart. The shape and the words carry the result, not only the color. */
function legendElement(): HTMLElement {
  const item = (result: RunResult, shape: SVGElement): HTMLElement =>
    h("li", {}, svg("svg", { class: `key dot-${result}`, viewBox: "0 0 12 12", "aria-hidden": "true" }, shape), RESULT_WORDS[result].replace(/^\S+ /, ""));
  return h(
    "ul",
    { class: "legend", "aria-label": "The marks of the results" },
    item("merged", svg("circle", { class: "mark", cx: 6, cy: 6, r: 4.5 })),
    item("closed", svg("rect", { class: "mark", x: 2, y: 2, width: 8, height: 8 })),
    item("open", svg("circle", { class: "mark", cx: 6, cy: 6, r: 3.5 })),
  );
}

function idsOf(value: string): RunIds {
  return value === "targets" || value === "roadmap" ? value : "all";
}

function resultOf(value: string): RunResult | "all" {
  return value === "merged" || value === "closed" || value === "open" ? value : "all";
}

/** This function reads the file of the runs. A failed read gives no runs and a note. */
async function readRunsFile(): Promise<PageRuns> {
  try {
    const answer = await fetch(`${import.meta.env.BASE_URL}${RUNS_FILE}`, { signal: AbortSignal.timeout(READ_LIMIT_MS) });
    if (!answer.ok) return { readAt: undefined, runs: [], complete: false, note: `The page did not get the runs: the site gave the status ${String(answer.status)}.` };
    return pageRunsOf(await answer.json());
  } catch {
    return { readAt: undefined, runs: [], complete: false, note: "The page did not get the runs. Load the page again to try again." };
  }
}

/** This function shows the runs. The filters change the chart and the list together. */
export async function mountRuns(elements: RunsElements): Promise<void> {
  elements.status.textContent = "The page reads the runs.";
  const read = await readRunsFile();
  let shown = RUNS_SHOWN;

  const filter = (): RunFilter => ({ ids: idsOf(elements.ids.value), result: resultOf(elements.result.value), words: elements.words.value });

  const open = (run: PageRun): void => {
    const runs = filterRuns(read.runs, filter());
    const index = runs.findIndex((item) => item.number === run.number);
    if (index >= shown) {
      shown = index + 1;
      show();
    }
    const row = document.getElementById(rowId(run));
    const details = row?.querySelector("details");
    if (row === null || details === null || details === undefined) return;
    details.open = true;
    row.scrollIntoView({ block: "center", behavior: "smooth" });
    details.querySelector("summary")?.focus({ preventScroll: true });
  };

  let chartRuns: readonly PageRun[] = [];
  let chartWidth = 0;
  const drawChart = (): void => {
    chartWidth = elements.chart.clientWidth;
    const width = chartWidth > 0 ? chartWidth : CHART.width;
    elements.chart.replaceChildren(...(chartRuns.length === 0 ? [] : [chartElement(chartRuns, Date.now(), open, width), legendElement()]));
  };

  const show = (): void => {
    const now = Date.now();
    const runs = filterRuns(read.runs, filter());
    elements.status.textContent = readWords(read, now);
    elements.count.textContent = read.runs.length === 0 ? "" : `${String(runs.length)} of ${String(read.runs.length)} runs. ${countWords(countRuns(runs), runs.length)}`;
    chartRuns = runs;
    drawChart();
    elements.list.replaceChildren(...runs.slice(0, shown).map((run) => rowElement(run, now)));
    elements.more.hidden = runs.length <= shown;
    elements.more.textContent = `Show more runs (${String(runs.length - Math.min(shown, runs.length))} more)`;
  };

  const again = (): void => {
    shown = RUNS_SHOWN;
    show();
  };
  // A change of the width draws the chart again in the next frame, so the text and the marks keep their size.
  let frame = 0;
  new ResizeObserver(() => {
    if (frame !== 0 || elements.chart.clientWidth === chartWidth) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      drawChart();
    });
  }).observe(elements.chart);
  elements.ids.addEventListener("change", again);
  elements.result.addEventListener("change", again);
  elements.words.addEventListener("input", again);
  elements.more.addEventListener("click", () => {
    shown += RUNS_SHOWN;
    show();
  });
  show();
}
