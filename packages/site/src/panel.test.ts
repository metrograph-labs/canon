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
import { type Canon, canonOf } from "./model.ts";
import { type BuiltScene, buildScene } from "./scene.ts";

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
const long = siteOf(2);

/** The paths that the page read, in order. */
let read: string[] = [];

/** With this value, each read of a file gives the status 503. */
let refuse = false;

const { document: page, window, Event: PageEvent } = parseHTML("<html><body></body></html>");

/** This function starts the panel with the data of `site`, as a new page does. */
async function open(site: Site): Promise<{ readonly panel: typeof import("./scene-panel.ts"); readonly records: typeof import("./record-panel.ts") }> {
  vi.resetModules();
  vi.doMock("virtual:canon-map", () => ({ scene: site.data.scene }));
  vi.doMock("virtual:canon-summary", () => ({ summary: site.data.summary }));
  vi.stubGlobal("fetch", (url: string) => {
    const path = url.replace(/^\//, "");
    read.push(path);
    const text = refuse ? undefined : site.data.files.get(path);
    return Promise.resolve(text === undefined ? new Response("", { status: 503 }) : new Response(text));
  });
  return { panel: await import("./scene-panel.ts"), records: await import("./record-panel.ts") };
}

const rows = (): Element[] => [...page.querySelectorAll("aside.panel .row")];
const textOf = (selector: string): string => page.querySelector(`aside.panel ${selector}`)?.textContent ?? "";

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
    await vi.waitFor(() => expect(rows()).toHaveLength(site.built.rows.length));
    expect(read.every((path) => path.startsWith("data/rows/"))).toBe(true);
    expect(page.querySelector("aside.panel .rows")?.lastElementChild?.getAttribute("class")).toBe("note");
    const before = read.length;
    const id = site.built.rows.at(-1)?.id ?? "";
    search(id);
    expect(rows().map((row) => row.querySelector("button.copy")?.getAttribute("data-id"))).toContain(id);
    expect(rows().length).toBeLessThan(site.built.rows.length);
    search("no-such-word-in-any-target");
    expect(textOf(".empty")).toBe("No target has these words.");
    search("");
    expect(rows()).toHaveLength(site.built.rows.length);
    expect(read).toHaveLength(before);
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
    await vi.waitFor(() => expect(textOf(".work")).toContain("did not get the text"));
    refuse = false;
    toggle(false);
    toggle(true);
    const target = site.built.rows[0]?.attrs;
    await vi.waitFor(() => expect(textOf(".work")).toContain(target?.acceptance.text ?? "?"));
    expect(page.querySelectorAll("aside.panel .work li")).toHaveLength(target?.acceptance.checks.length ?? 0);
    expect(textOf("details code")).toBe(site.built.rows[0]?.id);
  });

  it("shows the first rows of a long list from its first file, and more rows after a press", async () => {
    const { panel } = await open(long);
    const total = long.built.rows.length;
    expect(total).toBeGreaterThan(panel.ROWS_STEP);
    panel.showBoard();
    await vi.waitFor(() => expect(rows()).toHaveLength(panel.ROWS_STEP));
    expect(read).toHaveLength(1);
    (page.querySelector("aside.panel .rows button.show") as unknown as HTMLElement).click();
    await vi.waitFor(() => expect(rows()).toHaveLength(Math.min(total, 2 * panel.ROWS_STEP)));
    expect(read).toHaveLength(2);
  });

  it("tells a refused read, and the press reads again", async () => {
    const { panel } = await open(site);
    refuse = true;
    panel.showBoard();
    await vi.waitFor(() => expect(textOf(".empty")).toContain("did not get the targets"));
    refuse = false;
    (page.querySelector("aside.panel .rows button.show") as unknown as HTMLElement).click();
    await vi.waitFor(() => expect(rows()).toHaveLength(site.built.rows.length));
  });
});

describe("the view of a record", () => {
  it("reads one file and shows the record of the link", async () => {
    const { records } = await open(site);
    const id = site.canon.ofKind.get("area")?.[0]?.id ?? "";
    location.hash = `#${id}`;
    await records.showLinked(id);
    expect(textOf(".record-id code")).toBe(id);
    expect(read).toHaveLength(1);
    expect(location.hash).toBe(`#${id}`);
  });

  it("shows the last link when the read of an older link ends later", async () => {
    const { records } = await open(site);
    const [first = "", second = ""] = (site.canon.ofKind.get("repository") ?? []).map((record) => record.id);
    await Promise.all([records.showLinked(first), records.showLinked(second)]);
    expect(textOf(".record-id code")).toBe(second);
  });

  it("shows nothing when the visitor opens the list before the read ends", async () => {
    const { panel, records } = await open(site);
    const id = site.canon.ofKind.get("area")?.[0]?.id ?? "";
    location.hash = `#${id}`;
    const shown = records.showLinked(id);
    panel.showBoard();
    await shown;
    expect(textOf("h2")).toBe("All open targets");
  });

  it("tells an unknown id apart from a refused read", async () => {
    const { records } = await open(site);
    await records.showLinked("target.no-such-id");
    expect(textOf("h2")).toBe("No record");
    refuse = true;
    const again = await open(site);
    page.body.replaceChildren();
    await again.records.showLinked("target.no-such-id");
    expect(textOf("h2")).toBe("No answer");
  });
});
