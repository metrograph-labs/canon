/**
 * The probe of the views of the strip of the panel (roadmap C104). The site check starts it on the home page at the
 * address `?numbers`, at each width: 360, 400 and 1280 px. It replaces the clipboard of the page, so it can see the copied
 * text.
 *
 * - The address opens the panel with the numbers, and the strip marks the open view.
 * - Each press of the strip opens its view: the points, the runs and the instructions for an agent.
 * - Each view is on the screen, the address names it, and the page has no side scroll. An open run does not change this.
 * - The press Copy of the agent view copies the instruction for an agent.
 * - The link of the agent view to the list of the open targets opens the list in the panel.
 * - The press of the theme sets the next theme. Three presses give the first theme again.
 * - The key Esc closes the panel, and then the address names no view.
 * - The old page About forwards to the views of the one page.
 *
 * The probe cannot import a module, so it holds its own copy of the prompt. A test of `page.test.ts` keeps the two equal.
 */
declare const check: (name: string, ok: boolean, detail?: unknown) => void;
declare const $: (selector: string) => Element | null;
declare const $$: (selector: string) => Element[];
declare const click: (element: Element) => Promise<void>;
declare const until: <T>(fn: () => T, ms?: number) => Promise<T>;

const PROMPT = "Read https://github.com/metrograph-labs/canon/blob/main/AGENTS.md and close one claimable target.";

const panel = (): HTMLElement | undefined => {
  const element = $("aside.panel");
  return element instanceof HTMLElement && !element.hidden ? element : undefined;
};
const title = (): string => $("aside.panel h2")?.textContent ?? "";
const current = (): string => $("aside.panel .views [aria-current='true']")?.getAttribute("data-view") ?? "";
const named = (): string => [...new URLSearchParams(location.search).keys()].join();

/** This function checks that the panel is on the screen and that the page has no side scroll. */
const fits = (name: string): void => {
  const area = panel()?.getBoundingClientRect();
  check(`the view ${name} is on the screen`, area !== undefined && area.left >= 0 && area.top >= 0 && area.right <= innerWidth && area.bottom <= innerHeight, area && `${area.left.toFixed(0)} ${area.top.toFixed(0)} ${area.right.toFixed(0)} ${area.bottom.toFixed(0)} in ${innerWidth} by ${innerHeight}`);
  check(`the page has no side scroll with the view ${name}`, document.documentElement.scrollWidth <= innerWidth, `${document.documentElement.scrollWidth} px of ${innerWidth} px`);
};

await until(() => $("aside.panel .view-numbers"), 10_000);
check("the address ?numbers opens the panel with the numbers", panel() !== undefined && $("aside.panel .view-numbers") !== null, title());
check("the strip marks the open view", current() === "numbers", current());
const counts = $$("aside.panel .view-numbers .counts li").length;
check("the numbers give the size of the map", counts === 5, `${counts} counts`);
fits("numbers");

for (const name of ["points", "runs", "agent"]) {
  const button = $(`aside.panel .views button[data-view='${name}']`);
  if (button === null) {
    check(`the strip has the press ${name}`, false);
    continue;
  }
  await click(button);
  const shown = await until(() => current() === name && $(`aside.panel .body .view-${name}`) !== null, 8_000);
  check(`the press ${name} of the strip opens its view`, Boolean(shown), `${current()}: ${title()}`);
  check(`the address names the view ${name}`, named() === name, location.search);
  if (name === "runs") {
    const status = (): string => $("aside.panel .view-runs > .note")?.textContent ?? "";
    await until(() => $$("aside.panel .view-runs .run").length > 0 || status().startsWith("The page did not"), 10_000);
    const rows = $$("aside.panel .view-runs .run");
    check("the view of the runs lists the runs", rows.length > 0, status());
    const summary = rows[0]?.querySelector("summary");
    if (summary) {
      await click(summary);
      const opened = await until(() => rows[0]?.querySelector(".waterfall") ?? undefined, 2_000);
      check("a press on a run opens its waterfall", opened !== undefined);
    }
  }
  fits(name);
}

const copy = $("aside.panel .view-agent .command button.copy");
if (copy) {
  const copied: string[] = [];
  const clipboard = navigator.clipboard;
  Object.defineProperty(clipboard, "writeText", { configurable: true, value: (text: string) => Promise.resolve(void copied.push(text)) });
  await click(copy);
  await until(() => copied.length > 0, 2_000);
  check("the press Copy of the agent view copies the instruction for an agent", copied[0] === PROMPT, copied[0]);
  Reflect.deleteProperty(clipboard, "writeText");
} else check("the agent view has the press Copy", false);

const list = $("aside.panel .view-agent a[data-view='targets']");
if (list) {
  await click(list);
  const board = await until(() => current() === "targets" && title() === "All open targets", 4_000);
  check("the link of the agent view opens the list of the open targets in the panel", Boolean(board), title());
  check("the address names the list", named() === "targets", location.search);
} else check("the agent view links to the list of the open targets", false);
/** The list loads the records of its first rows after its title, so the probe waits for the first row. */
const record = (await until(() => document.querySelector<HTMLButtonElement>("aside.panel .row button.copy")?.dataset["id"], 8_000)) ?? "";
check("the list shows its first row", record !== "", record);

const theme = $("aside.panel .views button.theme");
if (theme) {
  const root = document.documentElement;
  const first = root.dataset["theme"];
  const words = theme.textContent;
  await click(theme);
  check("the press of the theme sets the next theme", root.dataset["theme"] !== first && theme.textContent !== words, `${first ?? "auto"} to ${root.dataset["theme"] ?? "auto"}`);
  await click(theme);
  await click(theme);
  check("three presses of the theme give the first theme again", root.dataset["theme"] === first, root.dataset["theme"] ?? "auto");
} else check("the strip has the press of the theme", false);

document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
const closed = await until(() => panel() === undefined, 2_000);
check("the key Esc closes the panel", closed === true);
check("a closed panel leaves no view in the address", named() === "", location.search);

/**
 * The old page About forwards. A hidden frame opens it, and the probe reads the address where the frame arrives. Then it
 * removes the frame, so the page of the frame does not start its own work.
 */
const home = new URL("./", location.href).href;
const arrival = async (path: string, expected: string): Promise<string> => {
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.src = `${home}${path}`;
  document.body.append(frame);
  const read = (): string => {
    try {
      return frame.contentWindow?.location.href ?? "";
    } catch {
      return "";
    }
  };
  await until(() => read() === expected, 8_000);
  const at = read();
  frame.remove();
  return at;
};
for (const [path, expected] of [
  ["about/", "?numbers"],
  ["about/#agent-title", "?agent"],
  ["about/#run-1", "?runs"],
  [`about/#${record}`, `#${record}`],
] as const) {
  const at = await arrival(path, `${home}${expected}`);
  check(`the old page About sends ${path} to ${expected}`, at === `${home}${expected}`, at);
}

export {};
