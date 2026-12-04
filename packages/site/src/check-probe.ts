/**
 * The probe of the page About (roadmap C33). The site check starts it on the page `/about/` at each width: 360, 400 and
 * 1280 px. The page About has the map of homes since roadmap C103.
 *
 * - The first view of the map shows at least 3 labels, and each label in the view is at least `MIN_LABEL_PX` on the screen.
 * - The button "Show all" shows more labels than the first view.
 * - Each placeholder fits in its field. A cut placeholder hides the end of its hint (roadmap C69).
 * - A link to a record shows the record, and scrolls the map into view at each width (roadmap C105). A block that comes
 *   late above the map does not push it down.
 *
 * The probe cannot import a module, so it holds its own copy of the limit. A test of `view.test.ts` keeps the two equal.
 */
declare const check: (name: string, ok: boolean, detail?: unknown) => void;
declare const $: (selector: string) => Element | null;
declare const $$: (selector: string) => Element[];
declare const click: (element: Element) => Promise<void>;
declare const until: (fn: () => unknown, ms?: number) => Promise<unknown>;

const MIN_LABEL_PX = 12;

/** This function gives the size in px on the screen of each label that the map shows in its view. */
const labelSizes = (): number[] => {
  const svg = $("#graph svg");
  if (!svg) return [];
  const frame = svg.getBoundingClientRect();
  return $$("#graph svg text").flatMap((text) => {
    const box = text.getBoundingClientRect();
    const inside = box.width > 0 && box.right > frame.left && box.left < frame.right && box.bottom > frame.top && box.top < frame.bottom;
    const ctm = (text as SVGGraphicsElement).getScreenCTM();
    const size = Number.parseFloat(getComputedStyle(text).fontSize) * (ctm ? Math.hypot(ctm.a, ctm.b) : 0);
    return inside && (text.textContent ?? "").trim() !== "" ? [size] : [];
  });
};

await until(() => labelSizes().length > 0, 10_000);
const first = labelSizes();
const smallest = first.length === 0 ? 0 : Math.min(...first);
check("the first view of the map shows at least 3 labels", first.length >= 3, `${first.length} labels`);
check(`each label of the first view is at least ${MIN_LABEL_PX} px`, smallest >= MIN_LABEL_PX - 0.25, `the smallest is ${smallest.toFixed(1)} px`);

const all = $("#fit");
check("the map has the button Show all", all !== null, "no #fit");
if (all) {
  await click(all);
  const more = await until(() => labelSizes().length > first.length, 5_000);
  check("Show all shows more labels than the first view", Boolean(more), `${labelSizes().length} labels after, ${first.length} before`);
}

/**
 * Each placeholder fits in its field at this width. A canvas measures the text in the font of the field. The space for the
 * text is the width of the field without its padding and its border.
 */
const ruler = document.createElement("canvas").getContext("2d");
const cut = $$("input[placeholder], textarea[placeholder]").flatMap((field) => {
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) || field.getClientRects().length === 0 || !ruler) return [];
  const style = getComputedStyle(field);
  ruler.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const room = field.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight);
  const text = ruler.measureText(field.placeholder).width;
  return text > room ? [`#${field.id}: ${text.toFixed(0)} px of text in ${room.toFixed(0)} px`] : [];
});
check("each placeholder fits in its field", cut.length === 0, cut.join(", ") || "all fit");

/**
 * A link to a record shows the record and scrolls the map into view (roadmap C105). The tools of canon send each record
 * link to this page, and the map is below the first screen. The probe picks two records with the search field. Then it
 * goes to the top and changes the hash to the first record, as a second link in the same tab does.
 */
const find = $("#find");
const names = $$("#records option").map((option) => (option as HTMLOptionElement).value);
const shown = (): string => $("#detail .id code")?.textContent ?? "";
const pick = (name: string): string => {
  if (find instanceof HTMLInputElement) {
    find.value = name;
    find.dispatchEvent(new Event("change"));
  }
  return shown();
};
const [linked = "", other = ""] = names.slice(0, 2).map(pick);
check("the search field selects a record", linked !== "" && other !== "" && linked !== other, `${linked} and ${other}`);
scrollTo({ top: 0, behavior: "instant" });
location.hash = `#${encodeURIComponent(linked)}`;
// The live numbers and the points come from GitHub at any time, above the map. Once they came during the scroll and
// pushed the map 160 px down. The probe adds such a block above the map when the scroll starts, so each run has the case.
const late = document.createElement("div");
late.style.height = "160px";
await until(() => scrollY > 0, 2_000);
$("section.live")?.append(late);
const mapTop = (): number => $("#graph")?.getBoundingClientRect().top ?? Number.NaN;
const atEnd = (): boolean => scrollY >= document.documentElement.scrollHeight - innerHeight - 1;
// The scroll ends with the map at the top of the window. On a page that is too short for that, it ends at the end of
// the page, with the map in the top half. A check during a smooth scroll does not count.
const settled = (): boolean => Math.abs(mapTop()) < 2 || (atEnd() && mapTop() > 0 && mapTop() < innerHeight / 2);
await until(() => shown() === linked && settled(), 4_000);
check("a link to a record shows the record", shown() === linked, `${shown()}, expected ${linked}`);
check("a link to a record scrolls the map to the top of the window, also when a block above it comes late", settled(), `the map starts at ${mapTop().toFixed(0)} of ${innerHeight} px, at the scroll ${scrollY.toFixed(0)}`);
late.remove();

export {};
