/**
 * The view of the live numbers (roadmap C23). It shows the stored read at once, and it reads GitHub in the browser when
 * the stored read is old. Each group of numbers shows its age. A refused read writes no console error: the numbers of
 * the stored read stay, with their age. The pure parts are in `live.ts`.
 */
import { liveNumbersOf, type LiveNumbers, readLive } from "@mark1russell7/canon-ontology/live";
import { h } from "@mark1russell7/site-pages/chrome";
import { boardWords, commitUrl, type LiveState, type MapCommit, mapAgeWords, readsAgain, STORE_KEY, stateWords, type StoredRead, storedOf, type Tile, tilesOf } from "./live.ts";

/** The longest time of one read of GitHub, in milliseconds. */
const READ_LIMIT_MS = 20_000;

/** The time between two updates of the ages, in milliseconds. */
const TICK_MS = 30_000;

/** The numbers of a page with no read yet. Each tile shows a dash in place of its number. */
const NO_NUMBERS: LiveNumbers = {
  board: { open: 0, claimed: 0, done: 0, claimers: [] },
  outside: { open: 0, merged: 0, closed: 0, authors: [], inside: [], bots: [] },
  agents: [],
  complete: true,
};

/** This error tells that GitHub refused a read. It has the end of the limit of GitHub, when GitHub gives it. */
class RefusedRead extends Error {
  override readonly name = "RefusedRead";
  readonly until: number | undefined;
  constructor(until: number | undefined) {
    super("GitHub refused the read.");
    this.until = until;
  }
}

/** This function reads one URL of the REST API of GitHub, and gives its parsed body. */
async function getJson(url: string, signal: AbortSignal): Promise<unknown> {
  const answer = await fetch(url, { headers: { accept: "application/vnd.github+json" }, signal });
  if (!answer.ok) {
    const reset = Number(answer.headers.get("x-ratelimit-reset"));
    const limited = answer.headers.get("x-ratelimit-remaining") === "0" && Number.isFinite(reset) && reset > 0;
    throw new RefusedRead(limited ? reset * 1000 : undefined);
  }
  return answer.json();
}

/** This function gives the stored read, or undefined. A browser that refuses the storage gives undefined. */
function load(): StoredRead | undefined {
  try {
    return storedOf(localStorage.getItem(STORE_KEY));
  } catch {
    return undefined;
  }
}

/** This function stores a read. A browser that refuses the storage keeps the read only on the page. */
function save(read: StoredRead): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(read));
  } catch {
    // The page shows the read. The next visit reads GitHub again.
  }
}

/** This function gives the element of a tile. The tile is a link to the search of GitHub that gives its number. */
function tileElement(tile: Tile): HTMLElement {
  return h(
    "li",
    { class: `tile tile-${tile.key}` },
    h("a", { href: tile.url, rel: "noopener" }, h("strong", {}, tile.value), h("span", { class: "tile-label" }, tile.label), h("span", { class: "tile-detail" }, tile.detail)),
  );
}

/** The elements of the live numbers. */
export interface LiveElements {
  readonly tiles: HTMLElement;
  readonly status: HTMLElement;
  readonly again: HTMLButtonElement;
  readonly mapAge: HTMLElement;
  /** The line that tells how many claimable targets of the map are on the board. */
  readonly board: HTMLElement;
}

/**
 * This function shows the live numbers and the age of the map, and keeps them current. It reads GitHub again when the
 * page shows after it was hidden and the read is old, and when the reader clicks the button.
 */
export function mountLive(elements: LiveElements, commit: MapCommit | null, claimable: number): void {
  let state: LiveState = { kind: "reading", stored: load() };
  let lastTry: number | undefined;
  let until: number | undefined;
  let reading = false;

  const show = (): void => {
    const now = Date.now();
    const tiles = state.stored ? tilesOf(state.stored.numbers) : tilesOf(NO_NUMBERS).map((tile) => ({ ...tile, value: "–" }));
    elements.tiles.replaceChildren(...tiles.map(tileElement));
    elements.tiles.setAttribute("aria-busy", String(reading));
    elements.status.textContent = stateWords(state, now);
    elements.again.disabled = reading;
    elements.board.textContent = boardWords(state.stored?.numbers, claimable);
    const words = mapAgeWords(commit, now);
    elements.mapAge.replaceChildren(commit ? h("a", { href: commitUrl(commit), rel: "noopener" }, words) : words);
  };

  const read = async (): Promise<void> => {
    if (reading) return;
    reading = true;
    lastTry = Date.now();
    state = { kind: "reading", stored: state.stored };
    show();
    const controller = new AbortController();
    const stop = setTimeout(() => controller.abort(), READ_LIMIT_MS);
    try {
      const get = (url: string): Promise<unknown> => getJson(url, controller.signal);
      const [issues, pulls] = await Promise.all([readLive("issues", get), readLive("pulls", get)]);
      const stored: StoredRead = { at: Date.now(), numbers: liveNumbersOf(issues, pulls) };
      save(stored);
      until = undefined;
      state = { kind: "read", stored };
    } catch (error) {
      until = error instanceof RefusedRead ? error.until : undefined;
      state = { kind: "refused", stored: state.stored, until };
    } finally {
      clearTimeout(stop);
      reading = false;
      show();
    }
  };

  const readWhenOld = (): void => {
    if (document.visibilityState === "visible" && readsAgain({ stored: state.stored, lastTry, until }, Date.now())) void read();
  };

  elements.again.addEventListener("click", () => void read());
  document.addEventListener("visibilitychange", readWhenOld);
  setInterval(() => {
    show();
    readWhenOld();
  }, TICK_MS);
  if (state.stored) state = { kind: "read", stored: state.stored };
  show();
  readWhenOld();
}
