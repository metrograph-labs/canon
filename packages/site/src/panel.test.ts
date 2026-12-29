/**
 * The panel of the page on a DOM of Node.js (roadmap C79, C122): the list of the open targets, its search, its open rows
 * and the view of a record, with the files of the build. The site check does the same steps in a browser.
 */
import { fileURLToPath } from "node:url";
import { readOntology, type TargetRecord } from "@mark1russell7/canon-ontology";
import { parseHTML } from "linkedom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { kindDataOf, siteRecordsOf } from "../scripts/kind-data.ts";
import { type SiteData, siteDataOf } from "../scripts/site-data.ts";
import { itemsUnder } from "@mark1russell7/visuals/slabs";
import { type Canon, canonOf, detailOf, hasWords, rowOf, rowText } from "./model.ts";
import { type BuiltScene, buildScene } from "./scene.ts";
import type { SiteStore } from "./site-files.ts";
import { countWords, labelOf } from "./stack.ts";
import { storedFile } from "../scripts/site-store.ts";
import { groupsOf, rungSite } from "../scripts/test-site.ts";

const ontology = readOntology(fileURLToPath(new URL("../../../", import.meta.url)));
const kinds = kindDataOf(ontology);

/** The data of one site: its model, its scene and its files. */
interface Site {
  readonly canon: Canon;
  readonly built: BuiltScene;
  readonly data: SiteData;
}

/** This function gives the site of the ontology with `copies` more copies of each target. */
function siteOf(copies = 0): Site {
  const records = siteRecordsOf(ontology, kinds);
  const targets = canonOf(records).targets;
  const more = targets.flatMap((target) => Array.from({ length: copies }, (_, n): TargetRecord => ({ ...target, id: `${target.id}-c${String(n)}` })));
  const canon = canonOf([...records, ...more]);
  const built = buildScene(canon);
  return { canon, built, data: siteDataOf(canon, built, kinds.kinds) };
}

/** The site of the ontology, and a site with a list that is longer than the first rows. */
const site = siteOf();

/**
 * The least number of the rows of the long list: more than one step of the panel (`ROWS_STEP`). The number of the copies
 * comes from the ontology, because each closed target makes the list shorter.
 */
const LONG_ROWS = 501;
const long = siteOf(Math.ceil(LONG_ROWS / site.built.rows.length) - 1);

/** The site of the synthetic ontology of the rung of 10,000 targets, with split files (roadmap C115). */
const rung: Site = rungSite(10_000);

/** The paths that the page read, in order. */
let read: string[] = [];

/** With this value, each read of a file gives the status 503. */
let refuse = false;

const { document: page, window, Event: PageEvent } = parseHTML("<html><body></body></html>");

/** This function gives the file of a path as the site holds it, or `undefined` when the site has no such file. */
function fileOf(site: Site, path: string, store: SiteStore): string | Uint8Array | undefined {
  const plain = path.replace(/\.gz$/, "");
  const text = site.data.files.get(plain);
  const file = text === undefined ? undefined : storedFile(plain, text, store);
  return file?.fileName === path ? file.source : undefined;
}

/** This function starts the panel with the data of `site` in a store, as a new page does. */
async function open(site: Site, store: SiteStore = "compact"): Promise<{ readonly panel: typeof import("./scene-panel.ts"); readonly records: typeof import("./record-panel.ts") }> {
  vi.resetModules();
  vi.doMock("virtual:canon-map", () => ({ scene: site.data.scene }));
  vi.doMock("virtual:canon-summary", () => ({ summary: { ...site.data.summary, store } }));
  vi.stubGlobal("fetch", (url: string) => {
    const path = url.replace(/^\//, "");
    read.push(path);
    const file = refuse ? undefined : fileOf(site, path, store);
    return Promise.resolve(file === undefined ? new Response("", { status: 503 }) : new Response(file as BodyInit));
  });
  return { panel: await import("./scene-panel.ts"), records: await import("./record-panel.ts") };
}

const rows = (): Element[] => [...page.querySelectorAll("aside.panel .row")];
const headers = (): string[] => [...page.querySelectorAll("aside.panel .rows .group h3")].map((header) => header.textContent ?? "");
const shownText = (selector: string): string => page.querySelector(`aside.panel ${selector}`)?.textContent ?? "";

/** This function types words into the search field. */
function search(words: string): void {
  const find = page.querySelector("aside.panel input") as unknown as { value: string; dispatchEvent: (event: unknown) => void };
  find.value = words;
  find.dispatchEvent(new PageEvent("input", { bubbles: true }));
}

beforeEach(() => {
  read = [];
  refuse = false;
  page.body.replaceChildren();
  const address = { search: "", hash: "", pathname: "/", href: "http://site.test/" };
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", window);
  vi.stubGlobal("location", address);
  vi.stubGlobal("history", {
    state: null,
    replaceState: (_state: unknown, _title: string, url: string) => {
      const next = new URL(url, "http://site.test/");
      Object.assign(address, { search: next.search, hash: next.hash });
    },
  });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock("virtual:canon-map");
  vi.doUnmock("virtual:canon-summary");
});

describe("the list of the open targets", () => {
  it("reads only the rows, shows one row for each open target, and searches with no other read", async () => {
    const { panel } = await open(site);
    panel.showBoard();
    await vi.waitFor(() => expect(rows().length).toBe(site.built.rows.length));
    expect(read.every((path) => path.startsWith("data/rows/"))).toBe(true);
    expect(page.querySelector("aside.panel .rows")?.lastElementChild?.getAttribute("class")).toBe("note");
    const before = read.length;
    const id = site.built.rows.at(-1)?.id ?? "";
    search(id);
    expect(rows().map((row) => row.querySelector("button.copy")?.getAttribute("data-id"))).toContain(id);
    expect(rows().length).toBeLessThan(site.built.rows.length);
    search("no-such-word-in-any-target");
    expect(shownText(".empty")).toBe("No target has these words.");
    search("");
    expect(rows().length).toBe(site.built.rows.length);
    expect(read).toHaveLength(before);
  });

  it("puts the rows of each box under a header with the count of the box", async () => {
    const { panel } = await open(site);
    panel.showBoard();
    await vi.waitFor(() => expect(rows().length).toBe(site.built.rows.length));
    const { boxes, stacks, loose } = site.built;
    const expected = Object.entries(stacks).map(([id, stack]) => `${boxes.find((box) => box.id === id)?.label ?? "?"} (${String(stack.length)})`);
    expect(headers()).toEqual([...expected, ...(loose.length === 0 ? [] : [`No box on the map (${String(loose.length)})`])]);
    // The count of each header is the count of the rows between it and the next header.
    const counted: number[] = [];
    for (const line of page.querySelectorAll("aside.panel .rows > li")) {
      if (line.getAttribute("class") === "group") counted.push(0);
      else if (line.getAttribute("class") === "row") counted[counted.length - 1] = (counted.at(-1) ?? 0) + 1;
    }
    expect(headers().map((text) => Number(/\((\d+)\)$/.exec(text)?.[1]))).toEqual(counted);
  });

  it("counts the targets that a search finds, and gives no header to a list of one box", async () => {
    const { panel } = await open(site);
    panel.showBoard();
    await vi.waitFor(() => expect(rows().length).toBe(site.built.rows.length));
    search("function");
    const total = headers().reduce((sum, text) => sum + Number(/\((\d+)\)$/.exec(text)?.[1]), 0);
    expect(headers().length).toBeGreaterThan(1);
    expect(total).toBe(rows().length);
    search(site.built.rows[0]?.id ?? "");
    expect(rows().length).toBeGreaterThan(0);
    const [stack = []] = Object.values(site.built.stacks);
    panel.showTargets("One box", "", stack);
    await vi.waitFor(() => expect(rows().length).toBe(stack.length));
    expect(headers()).toEqual([]);
  });

  it("reads the text of a target at the first opening of its row, and tries again after a refused read", async () => {
    const { panel } = await open(site);
    panel.showBoard();
    await vi.waitFor(() => expect(rows().length).toBeGreaterThan(0));
    const details = rows()[0]?.querySelector("details") as unknown as HTMLDetailsElement;
    const toggle = (value: boolean): void => {
      Object.defineProperty(details, "open", { configurable: true, value });
      details.dispatchEvent(new PageEvent("toggle") as unknown as Event);
    };
    refuse = true;
    toggle(true);
    await vi.waitFor(() => expect(shownText(".work")).toContain("did not get the text"));
    refuse = false;
    toggle(false);
    toggle(true);
    const target = site.built.rows[0]?.attrs;
    await vi.waitFor(() => expect(shownText(".work")).toContain(target?.acceptance.text ?? "?"));
    expect(page.querySelectorAll("aside.panel .work li")).toHaveLength(target?.acceptance.checks.length ?? 0);
    expect(shownText("details code")).toBe(site.built.rows[0]?.id);
  });

  it("shows the first rows of a long list from its first file, and more rows after a press", async () => {
    const { panel } = await open(long);
    const total = long.built.rows.length;
    expect(total).toBeGreaterThan(panel.ROWS_STEP);
    panel.showBoard();
    await vi.waitFor(() => expect(rows().length).toBe(panel.ROWS_STEP));
    expect(read).toHaveLength(1);
    (page.querySelector("aside.panel .rows button.show") as unknown as HTMLElement).click();
    await vi.waitFor(() => expect(rows().length).toBe(Math.min(total, 2 * panel.ROWS_STEP)));
    expect(read).toHaveLength(2);
  });

  it("tells a refused read, and the press reads again", async () => {
    const { panel } = await open(site);
    refuse = true;
    panel.showBoard();
    await vi.waitFor(() => expect(shownText(".empty")).toContain("did not get the targets"));
    refuse = false;
    (page.querySelector("aside.panel .rows button.show") as unknown as HTMLElement).click();
    await vi.waitFor(() => expect(rows().length).toBe(site.built.rows.length));
  });
});

describe("the view of a record", () => {
  it("reads one file and shows the record of the link", async () => {
    const { records } = await open(site);
    const id = site.canon.ofKind.get("area")?.[0]?.id ?? "";
    location.hash = `#${id}`;
    await records.showLinked(id);
    expect(shownText(".record-id code")).toBe(id);
    expect(read).toHaveLength(1);
    expect(location.hash).toBe(`#${id}`);
  });

  it("shows the same record and the same list at the same link from each store of the site", async () => {
    const id = site.canon.ofKind.get("package")?.[0]?.id ?? "";
    const views: string[] = [];
    for (const store of ["compact", "plain"] as const) {
      page.body.replaceChildren();
      read = [];
      const { panel, records } = await open(site, store);
      location.hash = `#${id}`;
      await records.showLinked(id);
      const record = page.querySelector("aside.panel")?.textContent ?? "";
      expect(record).toContain(id);
      panel.showBoard();
      await vi.waitFor(() => expect(rows().length).toBe(site.built.rows.length));
      expect(read.every((path) => path.endsWith(store === "compact" ? ".json.gz" : ".json")), store).toBe(true);
      views.push(`${record}\n${rows()[0]?.textContent ?? ""}`);
    }
    expect(views[0]).toBe(views[1]);
  });

  it("tells the visitor of an old browser that a new load does not help", async () => {
    const { panel, records } = await open(site);
    vi.stubGlobal("DecompressionStream", undefined);
    const id = site.canon.ofKind.get("package")?.[0]?.id ?? "";
    location.hash = `#${id}`;
    await records.showLinked(id);
    expect(page.querySelector("aside.panel")?.textContent).toContain("This browser cannot open the files of the map.");
    panel.showBoard();
    await vi.waitFor(() => expect(shownText(".empty")).toContain("This browser cannot open the files of the map."));
  });

  it("shows the last link when the read of an older link ends later", async () => {
    const { records } = await open(site);
    const [first = "", second = ""] = (site.canon.ofKind.get("repository") ?? []).map((record) => record.id);
    await Promise.all([records.showLinked(first), records.showLinked(second)]);
    expect(shownText(".record-id code")).toBe(second);
  });

  it("shows nothing when the visitor opens the list before the read ends", async () => {
    const { panel, records } = await open(site);
    const id = site.canon.ofKind.get("area")?.[0]?.id ?? "";
    location.hash = `#${id}`;
    const shown = records.showLinked(id);
    panel.showBoard();
    await shown;
    expect(shownText("h2")).toBe("All open targets");
  });

  it("tells an unknown id apart from a refused read", async () => {
    const { records } = await open(site);
    await records.showLinked("target.no-such-id");
    expect(shownText("h2")).toBe("No record");
    refuse = true;
    const again = await open(site);
    page.body.replaceChildren();
    await again.records.showLinked("target.no-such-id");
    expect(shownText("h2")).toBe("No answer");
  });
});

describe("the page of a large site gives the same answers as the model (roadmap C115)", () => {
  /** The id of the record with the longest group of relations. */
  const longest = [...rung.canon.byId.keys()].reduce((most, id) => ((rung.canon.incoming.get(id)?.length ?? 0) > (rung.canon.incoming.get(most)?.length ?? 0) ? id : most));

  it("in the search: the count of each box and the first rows are those of a search over all rows", async () => {
    const { panel } = await open(rung);
    panel.showBoard();
    await vi.waitFor(() => expect(rows().length).toBe(panel.ROWS_STEP));
    const all = rung.built.rows.map(rowOf);
    const { boxes, stacks, loose } = rung.built;
    const groups = [...Object.entries(stacks).map(([id, stack]) => [boxes.find((box) => box.id === id)?.label ?? id, stack] as const), ["No box on the map", loose] as const];
    for (const words of ["", "test", "FUNCTION move", rung.built.rows.at(-1)?.id ?? "", "no-such-word"]) {
      const found = all.filter((row) => hasWords(rowText(row), words));
      search(words);
      await vi.waitFor(() => expect(rows().map((row) => row.querySelector("button.copy")?.getAttribute("data-id")), words).toEqual(found.slice(0, panel.ROWS_STEP).map((row) => row.id)));
      const counts = groups.map(([label, stack]) => [label, stack.filter(({ at }) => hasWords(rowText(all[at] ?? { id: "", title: "", home: "" }), words)).length] as const).filter(([, count]) => count > 0);
      const shown = headers();
      expect(shown, words).toEqual(counts.map(([label, count]) => `${label} (${String(count)})`).slice(0, shown.length));
    }
  });

  it("in the view of a home and of an area: the count of its open targets", async () => {
    const { records } = await open(rung);
    for (const kind of ["repository", "area"]) {
      const box = rung.built.boxes.find((other) => other.kind === kind && itemsUnder(rung.built, other, labelOf).length > 0);
      if (box === undefined) throw new Error(`The rung has no ${kind} with an open target.`);
      await records.showLinked(box.id);
      expect(shownText("button.show")).toBe(`Show its ${countWords(itemsUnder(rung.built, box, labelOf).length)}`);
    }
  });

  it("in the relations of a record: each count at once, and each relation after the presses", async () => {
    const { records } = await open(rung);
    const groups = groupsOf(detailOf(rung.canon, longest)?.relations ?? []);
    await records.showLinked(longest);
    expect(read).toHaveLength(1);
    expect([...page.querySelectorAll("aside.panel .body h3")].map((header) => header.textContent)).toEqual(groups.map(([words, list]) => `${words} (${String(list.length)})`));
    const links = (): string[] => [...page.querySelectorAll("aside.panel .relations a")].map((link) => decodeURIComponent((link.getAttribute("href") ?? "").slice(1)));
    const press = (): HTMLElement | null => page.querySelector("aside.panel .relations + button.show") as unknown as HTMLElement | null;
    expect(links().length).toBeLessThan(groups.reduce((sum, [, list]) => sum + list.length, 0));
    // A refused read tells the visitor, and the next press reads the same file again
    refuse = true;
    press()?.click();
    await vi.waitFor(() => expect(press()?.textContent).toContain("did not get the relations"));
    refuse = false;
    while (press() !== null) {
      const before = links().length;
      press()?.click();
      await vi.waitFor(() => expect(links().length).toBeGreaterThan(before));
    }
    expect(links()).toEqual(groups.flatMap(([, list]) => list.map((relation) => relation.id)));
  });

  it("in the 3D map: the scene of the build, also after a refused read", async () => {
    await open(rung);
    const { readScene } = await import("./site-data.ts");
    refuse = true;
    await expect(readScene()).rejects.toThrow("status 503");
    refuse = false;
    const { rows: _, ...scene } = rung.built;
    expect(await readScene()).toEqual(scene);
  });

  it("keeps the still and reports the error when the page does not get the boxes", async () => {
    await open(rung);
    const reported = vi.fn();
    const startGlobe = vi.fn();
    vi.stubGlobal("reportError", reported);
    vi.doMock("./live-globe.ts", () => ({ startGlobe, sceneThemeOf: () => ({}) }));
    vi.doMock("./title-bar.ts", () => ({ startTube: () => undefined }));
    vi.doMock("virtual:canon-sky", () => ({ sky: {} }));
    page.body.innerHTML = '<main class="kernel"><div class="map"><div class="still"></div></div></main>';
    refuse = true;
    const { startScene } = await import("./home-scene.ts");
    expect(await startScene()).toBe(false);
    expect(page.body.getAttribute("data-mode")).toBe("still");
    expect(startGlobe).not.toHaveBeenCalled();
    expect(String(reported.mock.calls[0]?.[0])).toContain("status 503");
    for (const name of ["./live-globe.ts", "./title-bar.ts", "virtual:canon-sky"]) vi.doUnmock(name);
  });
});
