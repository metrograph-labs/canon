/**
 * The probe of the 3D map page (roadmap C69). The site check starts it on the page `/map/` at each width.
 *
 * - The page shows the live map, or the still when the browser has no WebGL 2.
 * - The live map is a canvas with a name for a screen reader. It has the keyboard focus when the page opens.
 * - The keys `F` and `T` show the flat view and the 3D view, and press their buttons.
 * - The key `N` selects the tallest stack, and the panel tells its box and its count. `Esc` closes the panel.
 * - A second `Esc` follows the link back to the kernel. The probe stops that navigation, so the page stays.
 * - The page has a link to the targets page, and it marks the time of the first frame of the map.
 */
declare const check: (name: string, ok: boolean, detail?: unknown) => void;
declare const $: (selector: string) => Element | null;
declare const until: <T>(fn: () => T, ms?: number) => Promise<T>;

/** This function sends a key to an element, as a press of the keyboard does. */
function press(target: EventTarget, key: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
}

const mode = await until(() => {
  const now = document.body.dataset["mode"];
  return now === "live" || now === "still" ? now : undefined;
}, 20_000);
check("the page shows the live map or its still", mode !== undefined, document.body.dataset["mode"]);

const back = $("#back");
check("the link back goes to the kernel", back instanceof HTMLAnchorElement && new URL(back.href).pathname === new URL("../", location.href).pathname, back?.getAttribute("href"));
check("the page links to the list of the open targets", $('a[href="../?targets"]') !== null);
let followed = 0;
back?.addEventListener("click", (event) => {
  event.preventDefault();
  followed += 1;
});

if (mode === "live") {
  const canvas = $("#stage canvas");
  check("the live map is a canvas with a name", canvas instanceof HTMLCanvasElement && (canvas.getAttribute("aria-label") ?? "").startsWith("The map of homes"), canvas?.getAttribute("aria-label"));
  check("the canvas has the role application", canvas?.getAttribute("role") === "application", canvas?.getAttribute("role"));
  if (canvas instanceof HTMLCanvasElement) {
    check("the map has the keyboard focus when the page opens", document.activeElement === canvas, document.activeElement?.tagName);
    canvas.focus();
    press(canvas, "f");
    check("the key F presses the button Flat", $('[data-view="flat"]')?.getAttribute("aria-pressed") === "true");
    press(canvas, "t");
    check("the key T presses the button 3D", $('[data-view="tilt"]')?.getAttribute("aria-pressed") === "true");
    press(canvas, "n");
    const info = $("#info");
    const kind = $("#info-kind")?.textContent ?? "";
    check("the key N shows a stack in the panel", info instanceof HTMLElement && !info.hidden && /open target/.test(kind), kind);
    press(canvas, "Escape");
    check("Esc closes the panel", info instanceof HTMLElement && info.hidden === true);
    check("Esc with an open panel stays on the page", followed === 0, followed);
  }
} else if (mode === "still") {
  const still = $("#still");
  const shown = await until(() => still instanceof HTMLImageElement && still.complete && still.naturalWidth > 0, 10_000);
  check("the still shows the map", Boolean(shown), still?.getAttribute("src"));
  check("the still has a text for a screen reader", (still?.getAttribute("alt") ?? "") !== "");
}

press(document.body, "Escape");
check("Esc goes back to the kernel", followed === 1, followed);

// The site check has no throttle, so this time is not the time on a phone. The workflow `timing.yml` measures that time.
const mark = await until(() => performance.getEntriesByName(mode === "live" ? "canon-3d-live" : "canon-3d-still")[0], 10_000);
check("the page marks the time of the map", mark !== undefined, mark === undefined ? undefined : `${Math.round(mark.startTime)} ms`);

export {};
