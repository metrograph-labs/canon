import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AGENT_PROMPT, AGENTS_PAGE } from "./model.ts";

const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const targets = readFileSync(new URL("../targets/index.html", import.meta.url), "utf8");
const about = readFileSync(new URL("../about/index.html", import.meta.url), "utf8");
const map = readFileSync(new URL("../map/index.html", import.meta.url), "utf8");
const site = JSON.parse(readFileSync(new URL("../../../.github/site.json", import.meta.url), "utf8")) as { "site-check-pages": string; "site-check-probe": string };
const PROMPT = "Read https://github.com/metrograph-labs/canon/blob/main/AGENTS.md and close one claimable target.";
/** The limits of the pass for a slow phone, and the CI runs that give the budgets. */
const limits = JSON.parse(readFileSync(new URL("../slow-phone.json", import.meta.url), "utf8")) as {
  format: string;
  measures: Record<string, { budget: number } | undefined>;
  basis: { run: string; firstPaint: number; "mark:canon-3d-live": number }[];
};
const root = JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8")) as {
  sitePages: { textLayout?: string; slowPhone?: { rounds: number; marks: string[]; frame?: { focus: string; key: string; ready: string }; limits?: string }; screenBudget: Record<string, { words: number; controls: number; links: number; labels: number; exact: boolean }> };
};

/**
 * The limits of the first screen of the home page before the 3D map loads (roadmap C69). The test asks for these counts
 * exactly. A change that removes a word, a control or a link also lowers its limit here. Thus each version is on record,
 * and no version grows. After the map loads, the site check counts the screen in a browser (roadmap C70). Its budget is
 * in the field `sitePages.screenBudget` of the root `package.json`.
 *
 * The words are the visible words only. The words of the labels (`aria-label`, `title` and `alt`) have their own limit,
 * `labels`. A screen reader and a tooltip need a label, so a label is not a visible word. But the label limit is exact
 * too, so a change cannot move visible words into a label to pass the limit of the words.
 */
const KERNEL = { words: 1, controls: 1, links: 1, labels: 15 } as const;

/**
 * The tokens of a page body: a comment, a script, a style or a template with its content, a tag, or a run of text.
 * The count reads each token one time and removes nothing, so the count is not an HTML sanitizer.
 */
const TOKEN = /<!--[\s\S]*?-->|<(script|style|template)\b[\s\S]*?<\/\1\s*>|<[^>]*>|[^<]+/g;

/** The label attributes of a tag. The words of a label are not visible, so they have their own count. */
const LABEL = /\s(?:aria-label|title|alt)="([^"]*)"/g;

/** This function gives the count of the words of a text: the parts between spaces and entities with a letter or a digit. */
function wordCount(text: string): number {
  return text.split(/\s+|&[a-z]+;|&#\d+;/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

/**
 * This function gives the counts of the words, the controls, the links and the label words of the body of a page.
 * Comments, scripts, styles and templates do not count, so only the text that a visitor sees counts. The input is a
 * source file of the site of less than 4 KiB, so a string is enough.
 */
function screenCounts(html: string): { words: number; controls: number; links: number; labels: number } {
  const body = /<body[^>]*>([\s\S]*)<\/body>/.exec(html)?.[1] ?? "";
  const counts = { words: 0, controls: 0, links: 0, labels: 0 };
  for (const [token, hidden] of body.matchAll(TOKEN)) {
    if (hidden !== undefined || token.startsWith("<!--")) continue;
    if (token.startsWith("<")) {
      if (/^<(button|input|select|textarea)\b/.test(token)) counts.controls += 1;
      if (/^<a\b/.test(token)) counts.links += 1;
      for (const [, label = ""] of token.matchAll(LABEL)) counts.labels += wordCount(label);
      continue;
    }
    counts.words += wordCount(token);
  }
  return counts;
}

/** The module names of the 3D code. The kernel imports none of them before the page is idle, so its first screen loads no 3D code. */
const THREE_D = /^(?:three(?:\/|$)|@mark1russell7\/visuals(?:\/|$)|virtual:canon-map$)/;

/** The modules of the build only: they hold each record. No module of the page imports one of them (roadmap C122). */
const BUILD_ONLY = /^\.\/(?:data|scene)\.ts$|\/scripts\/|^virtual:canon-kinds$/;

/**
 * This function gives each module name that a source file of the site imports, and each name that its local imports
 * import. A local import is a path that starts with a dot. With `dynamic` false, it does not follow `import("...")`.
 * The build removes each `import type`, so a type import adds no code and is not in the list.
 */
function importsOf(file: URL, dynamic = true, seen: Set<string> = new Set()): string[] {
  if (seen.has(file.href)) return [];
  seen.add(file.href);
  const names: string[] = [];
  for (const match of readFileSync(file, "utf8").matchAll(/(?:import|export)\s(?!type\s)[^;]*?from\s+"([^"]+)"|import\(\s*"([^"]+)"\s*\)|import\s+"([^"]+)"/g)) {
    if (!dynamic && match[2] !== undefined) continue;
    const name = match[1] ?? match[2] ?? match[3] ?? "";
    names.push(name);
    if (name.startsWith(".")) names.push(...importsOf(new URL(name, file), dynamic, seen));
  }
  return names;
}

describe("the home page", () => {
  it("is the kernel: its first screen has the words, controls and links of the last version, and no more", () => {
    expect(screenCounts(home)).toEqual(KERNEL);
  });

  it("keeps the same word after the 3D map loads, and the map takes the place of the link", () => {
    const budget = root.sitePages.screenBudget["/"];
    expect(budget?.exact).toBe(true);
    expect(budget?.words).toBe(KERNEL.words);
    expect((budget?.controls ?? 0) + (budget?.links ?? 0)).toBe(KERNEL.controls + KERNEL.links);
  });

  it("copies the instruction for an agent with its one button: the word canon", () => {
    expect(home).toContain("<title>canon</title>");
    expect(home).toMatch(/<h1><button id="copy-prompt"[^>]*>canon<\/button><\/h1>/);
    expect(home).toContain(`<button id="copy-prompt" type="button" data-prompt="${PROMPT}"`);
    const script = readFileSync(new URL("./kernel.ts", import.meta.url), "utf8");
    expect(script).toContain('byId<HTMLButtonElement>("copy-prompt")');
    expect(script).toContain('dataset["prompt"]');
  });

  it("has a status region and a probe of the press, with the same prompt as the page", () => {
    expect(home).toContain('<p id="copy-status" class="status" role="status"></p>');
    const probe = readFileSync(new URL("./kernel-probe.ts", import.meta.url), "utf8");
    expect(probe).toContain(`const PROMPT = "${PROMPT}";`);
    expect(site["site-check-probe"].split(",")[0]).toBe("packages/site/src/kernel-probe.ts");
  });

  it("is the page that the site check measures as a slow phone, up to the mark of its live scene (roadmap C92)", () => {
    // The pass for a slow phone measures the first page of the site check.
    expect(site["site-check-pages"].split(",")[0]).toBe("/");
    const phone = root.sitePages.slowPhone;
    // The pass takes the median of its rounds, so the count is odd.
    expect((phone?.rounds ?? 0) % 2).toBe(1);
    expect(phone?.marks).toEqual(["canon-3d-live"]);
    const scene = readFileSync(new URL("./home-scene.ts", import.meta.url), "utf8");
    for (const mark of phone?.marks ?? []) expect(scene).toContain(`performance.mark("${mark}")`);
  });

  it("has a gate for the times of a slow phone: two arms, one frame of the orrery and a file of limits (roadmap C92, C123)", () => {
    const phone = root.sitePages.slowPhone;
    // With a file of limits, the pass measures two arms, and each arm needs 7 rounds.
    expect(phone?.rounds).toBeGreaterThanOrEqual(7);
    // The pass presses the key of the orrery, and it waits for the name of the view on the box of the live map.
    expect(phone?.frame).toEqual({ focus: ".kernel .live canvas", key: "o", ready: ".kernel .live[data-view=orrery]" });
    const scene = readFileSync(new URL("./home-scene.ts", import.meta.url), "utf8");
    expect(scene).toContain('o: "orrery"');
    expect(scene).toContain("dataset[\"view\"]");
    expect(phone?.limits).toBe("packages/site/slow-phone.json");
    expect(limits.format).toBe("site-pages-slow-phone/1");
    expect(Object.keys(limits.measures)).toEqual(["firstPaint", "mark:canon-3d-live", "frame"]);
    expect(limits.measures["frame"]?.budget).toBe(16.7);
  });

  it("takes each budget of a slow phone from its CI runs: the worst value plus the spread (roadmap C80, C92)", () => {
    expect(limits.basis.length).toBeGreaterThanOrEqual(5);
    expect(new Set(limits.basis.map(({ run }) => run)).size).toBe(limits.basis.length);
    for (const key of ["firstPaint", "mark:canon-3d-live"] as const) {
      const values = limits.basis.map((entry) => entry[key]);
      expect(limits.measures[key]?.budget, key).toBe(2 * Math.max(...values) - Math.min(...values));
    }
  });

  it("holds the bytes of its first screen and of its idle import with gzip in the probe (roadmap C80, C92)", () => {
    const probe = readFileSync(new URL("./kernel-probe.ts", import.meta.url), "utf8");
    expect(probe).toMatch(/check\(`the first screen is \$\{firstLimit\} bytes or less with gzip`, firstBytes > 10_000 && firstBytes <= firstLimit,/);
    expect(probe).toContain("const firstLimit = tall ? 20_041 : 23_391;");
    expect(probe).toMatch(/check\("the idle import is 217107 bytes or less with gzip", sceneBytes > 100_000 && sceneBytes <= 217_107,/);
    // A file that the server does not give is above each limit, and a still of the other width does not count.
    expect(probe).toContain("if (!ok || body === null) return Number.POSITIVE_INFINITY;");
    expect(probe).toContain("file.name.endsWith(`/${expected}`)");
  });

  it("has one link: the still of the map, which opens the list of all open targets (roadmap C102, C104)", () => {
    expect(home).toContain('<div class="map"><a class="still" href="./?targets" aria-label="targets" title="targets"></a></div>');
    // The kernel opens the list on this page. A press with a modifier key keeps the link.
    const kernel = readFileSync(new URL("./kernel.ts", import.meta.url), "utf8");
    expect(kernel).toContain('document.querySelector(".kernel .still")?.addEventListener("click"');
    // The build puts the picture of the still into the page as CSS, so the page holds no picture and no size of its own.
    expect(home).not.toMatch(/<img\b|<svg\b/);
    const config = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");
    expect(config).toContain("stillCss(");
  });

  it("shows the record of a link with its id in the panel, and reads only the file of that record (roadmap C104, C122)", () => {
    expect(home).not.toContain("about/");
    const kernel = readFileSync(new URL("./kernel.ts", import.meta.url), "utf8");
    expect(kernel).toContain('void import("./record-panel.ts").then((panel) => panel.showLinked(linked));');
    expect(kernel).toContain("followHash(showRecord);");
    // No module of the page has the records of the build. The view of a record reads the file of its record.
    expect(importsOf(new URL("./kernel.ts", import.meta.url)).filter((name) => BUILD_ONLY.test(name))).toEqual([]);
    const records = importsOf(new URL("./record-panel.ts", import.meta.url));
    expect(records).toContain("./site-data.ts");
    expect([...new Set(records.filter((name) => THREE_D.test(name)))].sort()).toEqual(["@mark1russell7/visuals/slabs", "virtual:canon-map"]);
  });

  it("loads no 3D code on its first screen: the kernel imports the live scene only when the page is idle (roadmap C104)", () => {
    const names = importsOf(new URL("./kernel.ts", import.meta.url), false);
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((name) => THREE_D.test(name))).toEqual([]);
    const script = readFileSync(new URL("./kernel.ts", import.meta.url), "utf8");
    expect([...script.matchAll(/import\(\s*"([^"]+)"\s*\)/g)].map((match) => match[1])).toEqual(["./home-scene.ts", "./scene-panel.ts", "./record-panel.ts"]);
    expect(script).toContain("requestIdleCallback(startLive");
    // The address ?targets imports the panel at once. The panel has the data of the scene, but no 3D code.
    const panel = importsOf(new URL("./scene-panel.ts", import.meta.url));
    expect(panel).toContain("virtual:canon-map");
    expect(panel.filter((name) => THREE_D.test(name) && name !== "virtual:canon-map")).toEqual([]);
    expect(importsOf(new URL("./home-scene.ts", import.meta.url)).filter((name) => THREE_D.test(name)).length).toBeGreaterThan(2);
    expect([...home.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((match) => match[1])).toEqual(["./src/kernel.ts"]);
    expect(home).not.toMatch(/rel="(?:modulepreload|preload|prefetch)"/);
  });

  it("has an icon link, so the browser does not ask for /favicon.ico", () => {
    expect(home).toMatch(/<link rel="icon" href="[^"]+">/);
  });
});

describe("the counts of a page", () => {
  it("count only the text, the controls and the links that a visitor sees", () => {
    const page = '<body><!-- a note --><h1>a b</h1><button>c</button><input><a href="x">d &amp; e</a><script>f g h</script></body>';
    expect(screenCounts(page)).toEqual({ words: 5, controls: 2, links: 1, labels: 0 });
  });

  it("count the words of the labels apart from the visible words", () => {
    const page = '<body><button aria-label="copy the text" title="Copy">a</button><img alt="a map" src="m.png"><p data-x="no label">b</p></body>';
    expect(screenCounts(page)).toEqual({ words: 2, controls: 1, links: 0, labels: 6 });
  });
});

describe("the list of the open targets", () => {
  it("is the address ?targets of the one page: the kernel opens the list at once, as a view of the strip of the panel (roadmap C104)", () => {
    const kernel = readFileSync(new URL("./kernel.ts", import.meta.url), "utf8");
    const panel = readFileSync(new URL("./scene-panel.ts", import.meta.url), "utf8");
    expect(viewsOf(kernel)[0]).toBe("targets");
    expect(panel).toContain('if (name === "targets") showBoard();');
    expect(kernel).toContain("if (opened !== undefined) openView(opened);");
    expect(kernel).toContain('void import("./scene-panel.ts").then((panel) => panel.openView(name));');
  });

  it("has the old targets page as a forward: to the list, and a link with a record id to the record on the one page", () => {
    expect(targets).toContain('location.replace(location.hash.length > 1 ? "../" + location.hash : "../?targets");');
    // Vite reads the href of a link element as a file, so the page has no canonical link: `../?targets` is no file.
    expect(targets).not.toContain('rel="canonical"');
    expect(targets).toContain('<meta name="robots" content="noindex">');
    expect(targets).toContain('<a href="../?targets">The open targets of canon</a>');
    expect(targets).toMatch(/<link rel="icon" href="[^"]+">/);
    expect(targets).not.toContain("<script type=\"module\"");
  });

  it("is a page of the site check, with its probe, and the probe has the instruction of the model", () => {
    expect(site["site-check-pages"].split(",")).toContain("/?targets");
    expect(site["site-check-probe"].split(",").map((item) => item.trim())).toContain("/?targets=packages/site/src/targets-probe.ts");
    const probe = readFileSync(new URL("./targets-probe.ts", import.meta.url), "utf8");
    expect(probe).toContain(`const PROMPT_START = "Read ${AGENTS_PAGE} and close the target ";`);
  });
});

/** This function gives the names of the views of the strip in a source file. A list of pairs gives the first text of each pair. */
function viewsOf(source: string): string[] {
  const list = /const VIEWS = \[([\s\S]*?)\] as const;/.exec(source)?.[1] ?? "";
  const pairs = [...list.matchAll(/\[\s*"(\w+)",/g)].map((match) => match[1] ?? "");
  return pairs.length > 0 ? pairs : [...list.matchAll(/"(\w+)"/g)].map((match) => match[1] ?? "");
}

describe("the texts of the pages", () => {
  it("fail the site check when a text is cut or a placeholder does not fit, and no probe has a measure of its own (roadmap C76)", () => {
    expect(root.sitePages.textLayout).toBe("fail");
    for (const name of ["targets-probe", "views-probe", "kernel-probe"]) expect(readFileSync(new URL(`./${name}.ts`, import.meta.url), "utf8"), name).not.toMatch(/placeholder|measureText/);
  });
});

describe("the views of the strip of the panel", () => {
  const panel = readFileSync(new URL("./scene-panel.ts", import.meta.url), "utf8");

  it("have the same names in the panel and in the kernel, which opens the view of the address (roadmap C104)", () => {
    const kernel = readFileSync(new URL("./kernel.ts", import.meta.url), "utf8");
    expect(viewsOf(panel)).toEqual(["targets", "numbers", "points", "runs", "agent"]);
    expect(viewsOf(kernel)).toEqual(viewsOf(panel));
  });

  it("are in a module with the counts of the records and no 3D code, which the panel imports only for a view", () => {
    expect(panel).toContain('void import("./views-panel.ts").then((views) => views.showStripView(name));');
    const views = importsOf(new URL("./views-panel.ts", import.meta.url));
    expect(views).toContain("./site-data.ts");
    expect(views.filter((name) => THREE_D.test(name) && name !== "virtual:canon-map")).toEqual([]);
  });

  it("give the instruction of the word canon, and the probe of the views holds the same instruction", () => {
    expect(AGENT_PROMPT).toBe(PROMPT);
    const probe = readFileSync(new URL("./views-probe.ts", import.meta.url), "utf8");
    expect(probe).toContain(`const PROMPT = "${PROMPT}";`);
  });

  it("are a page of the site check, with the probe of the views", () => {
    expect(site["site-check-pages"].split(",")).toContain("/?numbers");
    expect(site["site-check-probe"].split(",").map((item) => item.trim())).toContain("/?numbers=packages/site/src/views-probe.ts");
  });
});

describe("the old page About", () => {
  it("forwards each section to its view of the one page, a run to the runs and a record id to the record (roadmap C104)", () => {
    expect(about).toContain('const views = { "#live-title": "?numbers", "#points-title": "?points", "#runs-title": "?runs", "#agent-title": "?agent", "#map-title": "" };');
    expect(about).toContain('location.replace("../" + view);');
    expect(about).toContain('<meta name="robots" content="noindex">');
    expect(about).toContain('<a href="../?numbers">About canon</a>');
    expect(about).toMatch(/<link rel="icon" href="[^"]+">/);
    expect(about).not.toContain("<script type=\"module\"");
  });

  it("is no page of the site check: the probe of the views opens it and checks the forward", () => {
    expect(site["site-check-pages"].split(",")).not.toContain("/about/");
    const probe = readFileSync(new URL("./views-probe.ts", import.meta.url), "utf8");
    expect(probe).toContain('["about/#agent-title", "?agent"],');
  });
});

describe("the old 3D map page", () => {
  it("forwards to the one page, which has the same live map (roadmap C104)", () => {
    expect(map).toContain('location.replace("../");');
    expect(map).toContain('<meta name="robots" content="noindex">');
    expect(map).toContain('<a href="../">The map of canon</a>');
    expect(map).toMatch(/<link rel="icon" href="[^"]+">/);
    expect(map).not.toContain('<script type="module"');
  });

  it("is no page of the site check: the probe of the list opens it and checks the forward", () => {
    expect(site["site-check-pages"].split(",")).not.toContain("/map/");
    const probe = readFileSync(new URL("./targets-probe.ts", import.meta.url), "utf8");
    expect(probe).toContain('await arrival("map/", home)');
  });
});
