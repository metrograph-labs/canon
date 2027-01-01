/**
 * The probe of the kernel page (roadmap C69). The site check starts it on the page `/` at each width. It replaces the
 * clipboard of the page, so it can see the copied text, and then it makes the clipboard refuse.
 *
 * - The word canon is a button with a name, and it takes the keyboard focus.
 * - A press copies the prompt, shows the word copied, keeps the width of the button and tells a screen reader.
 * - A second press in the result time copies again and keeps the word copied. Then the button shows the word canon again.
 * - When the clipboard refuses, the page shows the prompt under the word and selects it.
 * - The one link is the still of the map (roadmap C102), with the name targets. It is on the first screen.
 * - The still has the theme of the page and the shape of the screen, also when the visitor chose a theme. The page loads
 *   that still first, and no still of the other theme.
 * - The first screen loads no 3D code: the code files before the idle import have less than 24 kB in all. The 3D code has more
 *   than 140 kB with gzip. The code files of the idle import have less than 760 kB before gzip (roadmap C92).
 * - The first screen and the idle import each have a limit of their bytes with gzip (roadmap C80, C92).
 * - When the page is idle, the live map comes in over the still, in the box of the still (roadmap C104). The keys N and P
 *   open the panel of a stack, also with no focus. Its press Copy copies the prompt for one target, and Esc closes the
 *   panel. The keys F, T and O show the flat map, the globe and the orrery (roadmap C113, C123). With no WebGL 2, the still stays.
 * - With the live globe, the word is a tube over the button, hidden from a screen reader. The key down on the word opens
 *   the next view of the panel, and the key up closes the panel again.
 * - A press on the still opens the list of all open targets on the page, with no new page.
 * - A link with the id of a record shows the record in the panel. A press on a relation shows the other record, the back
 *   press shows the record before, and Esc closes the view.
 *
 * The probe sets a monospace font on the button: there the labels canon, copied and no copy have 5, 6 and 7 letters. So a
 * button that takes the width of its label fails in each font, not only in the fonts of one system.
 *
 * The probe cannot import a module, so it holds its own copy of the prompt. A test of `page.test.ts` keeps the two equal.
 */
declare const check: (name: string, ok: boolean, detail?: unknown) => void;
declare const $: (selector: string) => Element | null;
declare const click: (element: Element) => Promise<void>;
declare const until: <T>(fn: () => T, ms?: number) => Promise<T>;

const PROMPT = "Read https://github.com/metrograph-labs/canon/blob/main/AGENTS.md and close one claimable target.";

const button = $("#copy-prompt");
check("the word canon is a button", button instanceof HTMLButtonElement && button.textContent === "canon", button?.outerHTML.slice(0, 80));
if (button instanceof HTMLButtonElement) {
  check("the button has a name for a screen reader", (button.getAttribute("aria-label") ?? "").startsWith("canon"), button.getAttribute("aria-label"));
  button.focus();
  check("the button takes the keyboard focus", document.activeElement === button);

  button.style.fontFamily = "monospace";
  const width = button.getBoundingClientRect().width;
  const status = $("#copy-status");
  const copied: string[] = [];
  const clipboard = navigator.clipboard;
  Object.defineProperty(clipboard, "writeText", { configurable: true, value: (text: string) => Promise.resolve(void copied.push(text)) });

  await click(button);
  await until(() => button.textContent === "copied", 2_000);
  check("a press copies the prompt", copied[0] === PROMPT, copied[0]);
  check("the button shows the word copied", button.textContent === "copied", button.textContent);
  check("the button keeps its width", Math.abs(button.getBoundingClientRect().width - width) < 1, `${width.toFixed(1)} px before`);
  check("the status region tells the result", (status?.textContent ?? "") !== "", status?.textContent);

  await click(button);
  await until(() => copied.length === 2, 2_000);
  check("a second press in the result time copies again", copied.length === 2 && copied[1] === PROMPT, `${copied.length} copies`);
  check("the button keeps the word copied after the second press", button.textContent === "copied", button.textContent);
  const back = await until(() => button.textContent === "canon" && (status?.textContent ?? "") === "", 3_500);
  check("the button shows the word canon again after the result", Boolean(back), button.textContent);

  const execCommand = document.execCommand.bind(document);
  Object.defineProperty(clipboard, "writeText", { configurable: true, value: () => Promise.reject(new DOMException("The probe refuses.", "NotAllowedError")) });
  document.execCommand = () => false;
  await click(button);
  const shown = await until(() => document.getElementById("prompt-text"), 2_000);
  check("a refused copy shows the prompt", shown?.textContent === PROMPT, shown?.textContent);
  check("the button keeps its width after a refused copy", Math.abs(button.getBoundingClientRect().width - width) < 1, `${width.toFixed(1)} px before`);
  check("a refused copy selects the prompt", getSelection()?.toString() === PROMPT, getSelection()?.toString());
  check("the shown prompt fits the screen", shown !== null && shown.getBoundingClientRect().right <= innerWidth, shown?.getBoundingClientRect().right);
  document.execCommand = execCommand;
  Reflect.deleteProperty(clipboard, "writeText");
  button.style.fontFamily = "";
}

const link = $("a.still");
check("the still has the name targets", link?.getAttribute("aria-label") === "targets", link?.getAttribute("aria-label"));
const box = link?.getBoundingClientRect();
check("the still is at least 24 by 24 px", box !== undefined && box.width >= 24 && box.height >= 24, box && `${box.width.toFixed(1)} by ${box.height.toFixed(1)} px`);
check("the still is on the first screen", box !== undefined && box.bottom <= innerHeight && box.right <= innerWidth, box && `bottom ${box.bottom.toFixed(0)} of ${innerHeight} px`);

/** The file of the still that the CSS of the page gives, for example `still-tall-dark.svg`. */
const stillName = (): string => (link ? /\/(still[\w-]*\.svg)"?\)$/.exec(getComputedStyle(link).backgroundImage)?.[1] ?? "none" : "none");
const root = document.documentElement;
const systemDark = matchMedia("(prefers-color-scheme: dark)").matches;
const dark = root.dataset["theme"] === "dark" || (root.dataset["theme"] !== "light" && systemDark);
const tall = matchMedia("(max-width: 40rem)").matches;
const expected = `${tall ? "still-tall" : "still"}-${dark ? "dark" : "light"}.svg`;
check("the still has the theme and the shape of the page", stillName() === expected, `${stillName()}, expected ${expected}`);

// The kernel loads the still of its theme and its width first. The rule of the theme loads no still of the other theme.
// The site check takes a screenshot of the full page before the probe, and the screenshot can change the width of the
// view for a short time. Then the browser also loads the still of the other width, so the probe does not count them.
const resources = (): PerformanceResourceTiming[] => performance.getEntriesByType("resource").filter((entry): entry is PerformanceResourceTiming => entry instanceof PerformanceResourceTiming);
await until(() => resources().some((file) => file.name.endsWith(".svg")), 5_000);
const stills = resources()
  .filter((file) => /\/still[\w-]*\.svg$/.test(file.name))
  .sort((a, b) => a.startTime - b.startTime);
const names = stills.map((file) => file.name.split("/").pop() ?? "");
const loads = stills.map((file) => `${file.name.split("/").pop() ?? ""} at ${file.startTime.toFixed(0)} ms`).join(", ") || "no still";
check("the kernel loads the still of its theme and its width first", names[0] === expected, loads);
const theme = dark ? "dark" : "light";
check("the kernel loads no still of the other theme, and no still two times", names.every((name) => name.endsWith(`-${theme}.svg`)) && new Set(names).size === names.length, loads);

// The idle import loads the 3D code, not the first screen. The mark canon-3d-import is the start of the import, so a file
// that starts before it is a file of the first screen. The still is a picture, so it does not count as code. The size of a
// file is its size on the wire, so the limit holds with or with no gzip.
await until(() => document.body.dataset["mode"], 20_000);
const importAt = performance.getEntriesByName("canon-3d-import")[0]?.startTime ?? Number.POSITIVE_INFINITY;
const sizeOf = (files: readonly PerformanceResourceTiming[]): number => files.reduce((sum, file) => sum + file.encodedBodySize, 0);
const code = resources().filter((file) => !file.name.endsWith(".svg") && file.startTime < importAt);
const bytes = sizeOf(code);
// The files of the first screen for the limit with gzip. A still of the other width comes only from the screenshot, so it does not count.
const firstFiles = resources()
  .filter((file) => file.startTime < importAt && (!/\/still[\w-]*\.svg$/.test(file.name) || file.name.endsWith(`/${expected}`)))
  .map((file) => file.name);
check("the code of the first screen is less than 24 kB, so no 3D code", bytes < 24_000, `${bytes} bytes in ${code.length} files`);

// A visitor who chose the other theme with the press of the panel gets the still of that theme, not the still of the system.
const before = root.dataset["theme"];
root.dataset["theme"] = dark ? "light" : "dark";
const flipped = `${tall ? "still-tall" : "still"}-${dark ? "light" : "dark"}.svg`;
check("the still follows the theme that the visitor chose", stillName() === flipped, `${stillName()}, expected ${flipped}`);
if (before === undefined) delete root.dataset["theme"];
else root.dataset["theme"] = before;

// The live scene (roadmap C104). When the page is idle, the kernel imports the 3D code, and the live map comes in over the
// still. A browser with no WebGL 2 keeps the still.
const mode = document.body.dataset["mode"];
check("the page starts the live scene, or keeps the still with no WebGL 2", mode === "live" || mode === "still", mode ?? "no mode in 20 s");
const scene = resources().filter((file) => !file.name.endsWith(".svg") && file.startTime >= importAt);
check("the idle import loads the 3D code", importAt < Number.POSITIVE_INFINITY && sizeOf(scene) > 100_000, `${sizeOf(scene)} bytes in ${scene.length} files after the import`);

// The limit of the idle import is on the size of the code before gzip, so it holds with or with no gzip. The code had 719 kB
// on 2026-12-24. The data files of the map grow with the ontology, so they do not count.
const sceneCode = scene.filter((file) => /\.(?:js|css)$/.test(new URL(file.name).pathname)).reduce((sum, file) => sum + file.decodedBodySize, 0);
check("the code of the idle import is less than 760 kB before gzip", sceneCode < 760_000, `${sceneCode} bytes`);

// The limits of the bytes with gzip (roadmap C80, C92). The server of the check sends each file with no gzip, so the probe
// compresses each file as GitHub Pages does. The first screen is the page, its code and its still. The page has the CSS of the
// scroll cue, which the Pages build adds. On 2027-01-01, the first screen had 19086 bytes with the tall still and 22277 bytes
// with the wide still. Each limit is this value plus 5%. The idle import is its code and its data. Its limit is the worst of 9
// runs of December 2026 plus 5%, and it had 190879 bytes on 2027-01-01. A file that the server does not give has no size, so it
// is above each limit. Each check also has a lowest value, so a measure that reads nothing fails.
const gzipSize = async (addresses: readonly string[]): Promise<number> => {
  const sizes = await Promise.all(
    addresses.map(async (address) => {
      const { ok, body } = await fetch(address);
      if (!ok || body === null) return Number.POSITIVE_INFINITY;
      return (await new Response(body.pipeThrough(new CompressionStream("gzip"))).arrayBuffer()).byteLength;
    }),
  );
  return sizes.reduce((sum, size) => sum + size, 0);
};
const firstLimit = tall ? 20_041 : 23_391;
const firstBytes = await gzipSize([location.pathname, ...firstFiles]);
check(`the first screen is ${firstLimit} bytes or less with gzip`, firstBytes > 10_000 && firstBytes <= firstLimit, `${firstBytes} bytes in ${firstFiles.length + 1} files`);
const sceneBytes = await gzipSize(scene.map((file) => file.name));
check("the idle import is 217107 bytes or less with gzip", sceneBytes > 100_000 && sceneBytes <= 217_107, `${sceneBytes} bytes in ${scene.length} files`);

const canvas = $(".kernel .map .live canvas");
if (mode === "live" && canvas instanceof HTMLCanvasElement && link) {
  const live = canvas.getBoundingClientRect();
  const still = link.getBoundingClientRect();
  const gap = Math.max(Math.abs(live.left - still.left), Math.abs(live.top - still.top), Math.abs(live.width - still.width), Math.abs(live.height - still.height));
  check("the live map has the box of the still, so nothing jumps", gap < 1, `${gap.toFixed(1)} px from the box of the still`);
  check("the live map has a name for a screen reader", (canvas.getAttribute("aria-label") ?? "").includes("map"), canvas.getAttribute("aria-label"));
  const shown = await until(() => getComputedStyle(link).visibility === "hidden", 2_000);
  check("the still goes out when the live map comes in", Boolean(shown), getComputedStyle(link).visibility);
  check("the page has no side scroll with the live map", document.documentElement.scrollWidth <= innerWidth, `${document.documentElement.scrollWidth} of ${innerWidth} px`);

  // The keys of the live map: N opens the panel of the first stack, and P opens the panel of the last stack. The probe
  // sends N with no focus, as on the arrival at the page, so a key that works only on the map fails here (roadmap C93).
  const key = (target: EventTarget, name: string): void => void target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  key(document.body, "n");
  const panel = await until(() => {
    const element = $("aside.panel");
    return element instanceof HTMLElement && !element.hidden ? element : undefined;
  }, 2_000);
  check("the key N with no focus opens the panel of a stack", panel !== undefined, panel?.outerHTML.slice(0, 80));
  check("after the key N, the map has the focus", document.activeElement === canvas, document.activeElement?.tagName);
  if (panel) {
    // The rows of the stack come from a file of the site (roadmap C122).
    await until(() => panel.querySelector(".row") !== null, 8_000);
    const rows = panel.querySelectorAll(".row");
    const copies = panel.querySelectorAll<HTMLButtonElement>(".row button.copy");
    check("the panel lists the open targets of the stack, each with the press Copy", rows.length > 0 && copies.length === rows.length, `${rows.length} rows, ${copies.length} presses`);
    check("the panel has the name of its place", (panel.querySelector("h2")?.textContent ?? "") !== "", panel.querySelector("h2")?.textContent);
    const area = panel.getBoundingClientRect();
    check("the panel is on the screen", area.left >= 0 && area.top >= 0 && area.right <= innerWidth && area.bottom <= innerHeight, `${area.left.toFixed(0)} ${area.top.toFixed(0)} ${area.right.toFixed(0)} ${area.bottom.toFixed(0)} in ${innerWidth} by ${innerHeight}`);

    const first = copies[0];
    if (first) {
      const copied: string[] = [];
      Object.defineProperty(navigator.clipboard, "writeText", { configurable: true, value: (text: string) => Promise.resolve(void copied.push(text)) });
      await click(first);
      await until(() => copied.length > 0, 2_000);
      const id = first.dataset["id"] ?? "";
      const expected = `Read https://github.com/metrograph-labs/canon/blob/main/AGENTS.md and close the target ${id}.`;
      check("the press Copy copies the prompt for its target", id !== "" && copied[0] === expected, copied[0]);
      Reflect.deleteProperty(navigator.clipboard, "writeText");
    }

    // A press on the summary of a row opens the details of its target: the work, the checks, the why and the id.
    const summary = panel.querySelector<HTMLElement>(".row summary");
    if (summary) {
      await click(summary);
      const details = summary.parentElement;
      const opened = details instanceof HTMLDetailsElement && details.open;
      // The text of the row comes from the file of the record of its target.
      await until(() => details?.querySelector(".work li") !== null, 8_000);
      const facts = opened ? [...details.querySelectorAll(".work > *")].filter((part) => (part.textContent ?? "").trim() !== "").length : 0;
      check("a press on a row opens the details of its target", opened && facts >= 3, `${facts} parts`);
      const id = details?.querySelector("code")?.textContent ?? "";
      check("the details give the id of the target of the row", id !== "" && id === details?.parentElement?.querySelector<HTMLButtonElement>("button.copy")?.dataset["id"], id);
      check("the summary gives the home of the target", (summary.querySelector(".home")?.textContent ?? "") !== "", summary.querySelector(".home")?.textContent);
    }

    const name = panel.querySelector("h2")?.textContent;
    canvas.focus();
    key(canvas, "p");
    const other = await until(() => (panel.querySelector("h2")?.textContent !== name ? panel.querySelector("h2")?.textContent : undefined), 2_000);
    check("the key P opens the panel of another stack", other !== undefined, `${name ?? ""}, then ${other ?? "the same"}`);

    key(document, "Escape");
    const closed = await until(() => panel.hidden, 2_000);
    check("the key Esc closes the panel", Boolean(closed), panel.hidden);
  }

  // The keys F, T and O show the flat map, the globe and the orrery. The box of the live map tells its view in `data-view`.
  const view = (): string | undefined => $(".kernel .map .live")?.getAttribute("data-view") ?? undefined;
  check("the live map starts as a globe", view() === "globe", view());
  canvas.focus();
  key(canvas, "f");
  check("the key F shows the flat map", view() === "flat", view());
  key(canvas, "o");
  check("the key O shows the orbits of the homes", view() === "orrery", view());
  key(canvas, "t");
  check("the key T shows the globe", view() === "globe", view());

  // The tube of the word (roadmap C113): a picture over the button. The button keeps the focus and the press.
  const tube = $(".kernel h1 .tube canvas");
  if (tube instanceof HTMLCanvasElement && button instanceof HTMLButtonElement) {
    const over = tube.getBoundingClientRect();
    const word = button.getBoundingClientRect();
    const off = Math.max(Math.abs(over.left - word.left), Math.abs(over.top - word.top), Math.abs(over.width - word.width), Math.abs(over.height - word.height));
    check("the tube lies over the word", off < 1, `${off.toFixed(1)} px from the box of the word`);
    check("the tube is hidden from a screen reader", tube.closest("[aria-hidden='true']") !== null, tube.outerHTML.slice(0, 80));
    // The refused copy above holds the word no copy for the result time. Then the button shows the word canon again.
    const canon = await until(() => button.textContent === "canon", 3_500);
    check("the word stays the button canon under the tube", Boolean(canon) && getComputedStyle(tube.parentElement ?? tube).pointerEvents === "none", button.textContent);
    button.focus();
    key(button, "ArrowDown");
    const strip = await until(() => $("aside.panel nav [aria-current='true']")?.getAttribute("data-view") ?? undefined, 2_000);
    check("the key down on the word opens the next view of the panel", strip === "targets", strip ?? "no view");
    key(button, "ArrowUp");
    const shut = await until(() => ($("aside.panel") as HTMLElement | null)?.hidden, 2_000);
    check("the key up on the word rolls back to canon and closes the panel", Boolean(shut), shut);
  } else {
    check("the live globe has the tube over the word", false, "no tube");
  }
} else if (mode === "still") {
  check("with no WebGL 2, the still stays", link !== null && getComputedStyle(link).visibility === "visible", link && getComputedStyle(link).visibility);
}

// A press on the still opens the list of all open targets on this page, with no new page. In the live mode the live map
// covers the still, so the probe sends the press to the link itself. A guard stops the link if the page does not.
if (link instanceof HTMLElement) {
  let stayed: boolean | undefined;
  const guard = (event: Event): void => {
    stayed = event.defaultPrevented;
    event.preventDefault();
  };
  addEventListener("click", guard);
  link.click();
  removeEventListener("click", guard);
  check("a press on the still stays on the page", stayed === true, stayed);
  const board = await until(() => {
    const element = $("aside.panel");
    return element instanceof HTMLElement && !element.hidden && element.querySelector("h2")?.textContent === "All open targets" ? element : undefined;
  }, 4_000);
  check("a press on the still opens the list of all open targets", board !== undefined, $("aside.panel h2")?.textContent);
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  await until(() => board?.hidden, 2_000);
}

// A link with the id of a record shows the record in the panel (roadmap C104). The probe takes the id of a target from the
// rows of the list. Each relation of the record is a link to its record, and the back press shows the record before.
const openPanel = (): HTMLElement | undefined => {
  const element = $("aside.panel");
  return element instanceof HTMLElement && !element.hidden ? element : undefined;
};
const shownId = (): string => $("aside.panel .record-id code")?.textContent ?? "";
const record = document.querySelector<HTMLButtonElement>("aside.panel .row button.copy")?.dataset["id"] ?? "";
check("the list gives the id of a target for the link of a record", record !== "", record);
if (record !== "") {
  location.hash = `#${encodeURIComponent(record)}`;
  const view = await until(() => (shownId() === record ? openPanel() : undefined), 10_000);
  check("a link with the id of a record shows the record in the panel", view !== undefined, `${shownId()}, expected ${record}`);
  if (view) {
    check("the view of a record has its title", (view.querySelector("h2")?.textContent ?? "") !== "", view.querySelector("h2")?.textContent);
    const facts = view.querySelectorAll(".facts dt").length;
    check("the view of a target has its facts and the press Copy", facts > 0 && view.querySelector(".body button.copy") !== null, `${facts} facts`);
    const area = view.getBoundingClientRect();
    check("the view of a record is on the screen", area.left >= 0 && area.top >= 0 && area.right <= innerWidth && area.bottom <= innerHeight, `${area.left.toFixed(0)} ${area.top.toFixed(0)} ${area.right.toFixed(0)} ${area.bottom.toFixed(0)} in ${innerWidth} by ${innerHeight}`);
    check("the page has no side scroll with the view of a record", document.documentElement.scrollWidth <= innerWidth, `${document.documentElement.scrollWidth} of ${innerWidth} px`);
    const relation = view.querySelector<HTMLAnchorElement>(".relations a");
    check("the view of a record links to its relations", relation !== null, view.querySelectorAll(".relations a").length);
    if (relation) {
      const other = decodeURIComponent(relation.hash.slice(1));
      await click(relation);
      const moved = await until(() => shownId() === other, 4_000);
      check("a press on a relation shows the other record", Boolean(moved), `${shownId()}, expected ${other}`);
      history.back();
      const back = await until(() => shownId() === record, 4_000);
      check("the back press of the browser shows the record before", Boolean(back), shownId());
    }
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    const closed = await until(() => openPanel() === undefined, 2_000);
    check("the key Esc closes the view of a record and removes the hash", Boolean(closed) && location.hash === "", location.hash);
  }
}

export {};
