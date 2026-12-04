/**
 * The probe of the targets page (roadmap C103). The site check starts it on the page `/targets/` at each width: 360, 400
 * and 1280 px. It replaces the clipboard of the page, so it can see the copied text.
 *
 * - The page lists the claimable targets, one row for each, and each row has the press Copy.
 * - The press Copy copies the instruction for an agent with the id of the target of its row.
 * - A press on the title of a row opens the details of the target.
 * - The search field keeps the rows with its words, and tells when no target has them.
 * - The press Copy is a target of at least 24 by 24 px (WCAG 2.2), and the placeholder fits in its field.
 *
 * The probe cannot import a module, so it holds its own copy of the start of the instruction. A test of `page.test.ts`
 * keeps it equal to the agent page of `model.ts`.
 */
declare const check: (name: string, ok: boolean, detail?: unknown) => void;
declare const $: (selector: string) => Element | null;
declare const $$: (selector: string) => Element[];
declare const click: (element: Element) => Promise<void>;
declare const until: <T>(fn: () => T, ms?: number) => Promise<T>;

const PROMPT_START = "Read https://github.com/metrograph-labs/canon/blob/main/AGENTS.md and close the target ";

const rows = (): Element[] => $$("#targets .row");
await until(() => rows().length > 0, 5_000);
const total = rows().length;
check("the page lists the targets, one row for each", total >= 10, `${total} rows`);
check("each row has the press Copy", rows().every((row) => row.querySelector("button.copy") !== null), `${total} rows`);

const first = rows()[0];
const button = first?.querySelector<HTMLButtonElement>("button.copy");
const box = button?.getBoundingClientRect();
check("the press Copy is at least 24 by 24 px", box !== undefined && box.width >= 24 && box.height >= 24, box && `${box.width.toFixed(1)} by ${box.height.toFixed(1)} px`);

if (button) {
  const copied: string[] = [];
  const clipboard = navigator.clipboard;
  Object.defineProperty(clipboard, "writeText", { configurable: true, value: (text: string) => Promise.resolve(void copied.push(text)) });
  await click(button);
  await until(() => copied.length > 0, 2_000);
  const id = button.dataset["id"] ?? "";
  check("the press Copy copies the instruction with the id of its target", copied[0] === `${PROMPT_START}${id}.`, copied[0]);
  Reflect.deleteProperty(clipboard, "writeText");
}

const summary = first?.querySelector("summary");
if (summary) {
  await click(summary);
  const open = await until(() => first?.querySelector("details")?.open === true, 2_000);
  check("a press on the title opens the details of the target", Boolean(open));
  await click(summary);
}

const find = $("#find");
if (find instanceof HTMLInputElement) {
  const id = first?.querySelector("button.copy")?.getAttribute("data-id") ?? "";
  const search = (words: string): void => {
    find.value = words;
    find.dispatchEvent(new Event("input", { bubbles: true }));
  };
  search(id);
  check("a search for the id of a target keeps its row", rows().length >= 1 && rows().length < total && rows()[0]?.querySelector("button.copy")?.getAttribute("data-id") === id, `${rows().length} rows`);
  search("no-such-word-in-any-target");
  check("a search with no result tells it", rows().length === 0 && ($("#targets .empty")?.textContent ?? "") !== "", $("#targets")?.textContent);
  search("");
  check("an empty search shows each row again", rows().length === total, `${rows().length} of ${total} rows`);

  const ruler = document.createElement("canvas").getContext("2d");
  if (ruler) {
    const style = getComputedStyle(find);
    ruler.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const room = find.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight);
    const text = ruler.measureText(find.placeholder).width;
    check("the placeholder fits in its field", text <= room, `${text.toFixed(0)} px of text in ${room.toFixed(0)} px`);
  }
}

check("the page has no side scroll", document.documentElement.scrollWidth <= innerWidth, `${document.documentElement.scrollWidth} px of ${innerWidth} px`);

export {};
