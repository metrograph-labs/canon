/**
 * The probe of the kernel page (roadmap C69). The site check starts it on the page `/` at each width. It replaces the
 * clipboard of the page, so it can see the copied text, and then it makes the clipboard refuse.
 *
 * - The word canon is a button with a name, and it takes the keyboard focus.
 * - A press copies the prompt, shows the word copied, keeps the width of the button and tells a screen reader.
 * - A second press in the result time copies again and keeps the word copied. Then the button shows the word canon again.
 * - When the clipboard refuses, the page shows the prompt under the word and selects it.
 * - The link to the 3D map is a map mark with the name map, and a target of at least 24 by 24 px (WCAG 2.2).
 * - The kernel loads no 3D code: its files other than the page have less than 24 kB in all. The 3D code has more than 140 kB with gzip.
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

const link = $("a.more");
check("the map mark has the name map", link?.getAttribute("aria-label") === "map", link?.getAttribute("aria-label"));
const box = link?.getBoundingClientRect();
check("the link to the 3D map is at least 24 by 24 px", box !== undefined && box.width >= 24 && box.height >= 24, box && `${box.width.toFixed(1)} by ${box.height.toFixed(1)} px`);

// The press loads the 3D code, not the kernel. The size of a file is its size on the wire, so the limit holds with or with no gzip.
const files = performance.getEntriesByType("resource").filter((entry): entry is PerformanceResourceTiming => entry instanceof PerformanceResourceTiming);
const bytes = files.reduce((sum, file) => sum + file.encodedBodySize, 0);
check("the kernel loads less than 24 kB of files, so no 3D code", bytes < 24_000, `${bytes} bytes in ${files.length} files`);

export {};
