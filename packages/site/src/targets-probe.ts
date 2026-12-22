/**
 * The probe of the list of the open targets (roadmap C103, C104). The site check starts it on the home page at the address
 * `?targets`, at each width: 360, 400 and 1280 px. It replaces the clipboard of the page, so it can see the copied text.
 *
 * - The address opens the panel with the list of all open targets, one row for each, and each row has the press Copy.
 * - Each box has a header with the count of its rows.
 * - The press Copy copies the instruction for an agent with the id of the target of its row.
 * - A press on the summary of a row opens the details of the target.
 * - The search field keeps the rows with its words, and tells when no target has them.
 * - The press Copy is a target of at least 24 by 24 px (WCAG 2.2), and the placeholder fits in its field.
 * - The key Esc closes the list, and then the address has no `?targets`.
 * - The old targets page forwards to the list. It sends a link with a record id to the record on the one page.
 * - The old 3D map page forwards to the one page, which has the same live map.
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

const panel = (): HTMLElement | undefined => {
  const element = $("aside.panel");
  return element instanceof HTMLElement && !element.hidden ? element : undefined;
};
const rows = (): Element[] => $$("aside.panel .row");
await until(() => rows().length > 0, 8_000);
const total = rows().length;
check("the address ?targets opens the list of the open targets, one row for each", total >= 10, `${total} rows`);
check("the list has the title All open targets", panel()?.querySelector("h2")?.textContent === "All open targets", panel()?.querySelector("h2")?.textContent);
check("each row has the press Copy", rows().every((row) => row.querySelector("button.copy") !== null), `${total} rows`);
const area = panel()?.getBoundingClientRect();
check("the list is on the screen", area !== undefined && area.left >= 0 && area.top >= 0 && area.right <= innerWidth && area.bottom <= innerHeight, area && `${area.left.toFixed(0)} ${area.top.toFixed(0)} ${area.right.toFixed(0)} ${area.bottom.toFixed(0)} in ${innerWidth} by ${innerHeight}`);
const items = $$("aside.panel .rows > li");
const groups = items.filter((item) => item.classList.contains("group"));
const counted = groups.reduce((sum, item) => sum + Number(/\((\d+)\)$/.exec(item.textContent ?? "")?.[1]), 0);
check("each box has a header, and the counts of the headers add up to the rows", items[0]?.classList.contains("group") === true && counted === total, `${groups.length} headers with ${counted} targets`);
const note = $("aside.panel .note");
check("the count of the targets that wait comes after the last row", note === null || items.at(-1) === note, note?.textContent ?? "no target waits");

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
  check("a press on the summary opens the details of the target", Boolean(open));
  const work = await until(() => first?.querySelectorAll(".work li").length ?? 0, 8_000);
  check("the open row reads the checks of its target from the file of the record", work > 0, first?.querySelector(".work")?.textContent);
  await click(summary);
}

const find = $("aside.panel input[type=search]");
if (find instanceof HTMLInputElement) {
  const id = first?.querySelector("button.copy")?.getAttribute("data-id") ?? "";
  const search = (words: string): void => {
    find.value = words;
    find.dispatchEvent(new Event("input", { bubbles: true }));
  };
  search(id);
  check("a search for the id of a target keeps its row", rows().length >= 1 && rows().length < total && rows()[0]?.querySelector("button.copy")?.getAttribute("data-id") === id, `${rows().length} rows`);
  search("no-such-word-in-any-target");
  check("a search with no result tells it", rows().length === 0 && ($("aside.panel .empty")?.textContent ?? "") !== "", $("aside.panel .rows")?.textContent);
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
} else check("the list of all open targets has a search field", false, "no search field");

check("the page has no side scroll", document.documentElement.scrollWidth <= innerWidth, `${document.documentElement.scrollWidth} px of ${innerWidth} px`);

document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
const closed = await until(() => panel() === undefined, 2_000);
check("the key Esc closes the list", closed === true, $("aside.panel")?.outerHTML.slice(0, 80));
check("a closed list leaves no ?targets in the address", !new URLSearchParams(location.search).has("targets"), location.href);

/**
 * The old targets page forwards. A hidden frame opens it, and the probe reads the address where the frame arrives. Then
 * it removes the frame, so the page of the frame does not start its own work.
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
const record = button?.dataset["id"] ?? "";
const list = await arrival("targets/", `${home}?targets`);
check("the old targets page forwards to the list", list === `${home}?targets`, list);
const linked = await arrival(`targets/#${record}`, `${home}#${record}`);
check("the old targets page sends a link with a record id to the record on the one page", record !== "" && linked === `${home}#${record}`, linked);
const map = await arrival("map/", home);
check("the old 3D map page forwards to the one page", map === home, map);

export {};
