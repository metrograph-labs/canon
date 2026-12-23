import type { LiveNumbers } from "@mark1russell7/canon-ontology/live";
import { describe, expect, it } from "vitest";
import { boardWords, commitUrl, mapAgeWords, READ_AGAIN_MS, readsAgain, searchUrl, stateWords, type StoredRead, storedOf, tilesOf } from "./live.ts";

const NOW = Date.UTC(2026, 11, 3, 18, 0, 0);
const MINUTE = 60_000;

const NUMBERS: LiveNumbers = {
  board: { open: 20, claimed: 2, done: 3, claimers: ["ann"] },
  outside: { open: 1, merged: 4, closed: 2, authors: ["ann", "bea"], inside: ["mark1russell7"], bots: ["renovate[bot]"] },
  agents: ["ann", "bea"],
  complete: true,
};

const STORED: StoredRead = { at: NOW - 5 * MINUTE, numbers: NUMBERS };

describe("tilesOf", () => {
  it("gives the five numbers, each with the page of GitHub that gives it, and the count of the ledger", () => {
    const tiles = tilesOf(NUMBERS, 1_234, "o/r");
    expect(tiles.map((tile) => [tile.key, tile.value, tile.label])).toEqual([
      ["open", "20", "open targets"],
      ["claimed", "2", "claimed"],
      ["done", "1,234", "done"],
      ["outside", "7", "pull requests from outside"],
      ["agents", "2", "agents"],
    ]);
    expect(tiles[3]?.detail).toBe("4 merged, 1 open, 2 closed");
    const query = (index: number): string => new URL(tiles[index]?.url ?? "").searchParams.get("q") ?? "";
    expect(query(0)).toBe("is:issue label:target is:open no:assignee");
    expect(query(1)).toBe("is:issue label:target is:open assignee:*");
    expect(tiles[2]?.url).toBe("https://github.com/o/r/tree/main/ontology/closed");
    expect(query(3)).toBe("is:pr -author:mark1russell7 -author:app/renovate");
    expect(query(4)).toBe("is:pr author:ann author:bea");
    expect(tiles[0]?.url.startsWith("https://github.com/o/r/issues?q=")).toBe(true);
  });

  it("marks each count of a list that is not complete as a lower bound", () => {
    const tiles = tilesOf({ ...NUMBERS, board: { ...NUMBERS.board, open: 1000 }, complete: false }, 3);
    expect(tiles[0]?.value).toBe("1,000+");
    // The ledger is a complete count, also when the list of the board is not
    expect(tiles.filter((tile) => !tile.value.endsWith("+")).map((tile) => tile.key)).toEqual(["done"]);
  });

  it("shows a dash and not a zero while the map has no ledger", () => {
    expect(tilesOf(NUMBERS, 0, "o/r")[2]).toMatchObject({ value: "–", url: "https://github.com/o/r" });
  });

  it("names one agent in the singular, and links no agent to the board", () => {
    expect(tilesOf({ ...NUMBERS, agents: ["ann"] }, 3)[4]?.label).toBe("agent");
    expect(tilesOf({ ...NUMBERS, outside: { ...NUMBERS.outside, open: 0, merged: 1, closed: 0 } }, 3)[3]?.label).toBe("pull request from outside");
    expect(new URL(tilesOf({ ...NUMBERS, agents: [] }, 3)[4]?.url ?? "").searchParams.get("q")).toBe("is:issue label:target");
  });
});

describe("boardWords", () => {
  it("tells how many claimable targets of the map are on the board, and why the board has fewer", () => {
    expect(boardWords(NUMBERS, 158)).toBe("22 of the 158 claimable targets of the map are on the board now. A closed target makes room for the next one.");
    const one = { ...NUMBERS, board: { ...NUMBERS.board, open: 1, claimed: 0 } };
    expect(boardWords(one, 1)).toMatch(/^1 of the 1 claimable targets of the map is on the board now\./);
  });

  it("gives no count of the board before the first read", () => {
    expect(boardWords(undefined, 158)).toBe("The board shows a part of the 158 claimable targets of the map. A closed target makes room for the next one.");
  });
});

describe("searchUrl", () => {
  it("encodes the words of the search", () => {
    expect(searchUrl("issues", ["a:b", "c d"], "o/r")).toBe("https://github.com/o/r/issues?q=a%3Ab%20c%20d");
  });
});

describe("storedOf", () => {
  it("reads the text that the page stores", () => {
    expect(storedOf(JSON.stringify(STORED))).toEqual(STORED);
  });

  it("refuses a text that is not a stored read", () => {
    const broken = (change: (copy: Record<string, any>) => void): string => {
      const copy = JSON.parse(JSON.stringify(STORED)) as Record<string, any>;
      change(copy);
      return JSON.stringify(copy);
    };
    for (const text of [
      null,
      undefined,
      "",
      "{",
      "[]",
      broken((copy) => delete copy["at"]),
      broken((copy) => (copy["at"] = "today")),
      broken((copy) => (copy["numbers"].board.open = -1)),
      broken((copy) => (copy["numbers"].board.done = 1.5)),
      broken((copy) => (copy["numbers"].outside.bots = [7])),
      broken((copy) => delete copy["numbers"].agents),
      broken((copy) => (copy["numbers"].complete = "yes")),
    ]) {
      expect(storedOf(text), String(text)).toBeUndefined();
    }
  });
});

describe("stateWords", () => {
  it("gives the age of the numbers in each state", () => {
    expect(stateWords({ kind: "read", stored: STORED }, NOW)).toBe("Read from GitHub 5 min ago.");
    expect(stateWords({ kind: "reading" }, NOW)).toBe("Reading GitHub.");
    expect(stateWords({ kind: "reading", stored: STORED }, NOW)).toBe("Read from GitHub 5 min ago. Reading again.");
    expect(stateWords({ kind: "refused" }, NOW)).toBe("GitHub did not answer the read. The board is on GitHub.");
    expect(stateWords({ kind: "refused", stored: STORED }, NOW)).toBe("GitHub did not answer the read. These numbers are from 5 min ago.");
    expect(stateWords({ kind: "read", stored: { at: NOW - 5 * MINUTE } }, NOW)).toBe("Read from GitHub 5 min ago.");
  });

  it("tells the end of the limit of GitHub, and only when the end is later than now", () => {
    expect(stateWords({ kind: "refused", stored: STORED, until: NOW + 30 * MINUTE }, NOW)).toMatch(/^GitHub limits the reads of this browser until \d\d:\d\d\. These numbers are from 5 min ago\.$/);
    expect(stateWords({ kind: "refused", until: NOW - MINUTE }, NOW)).toBe("GitHub did not answer the read. The board is on GitHub.");
  });
});

describe("readsAgain", () => {
  it("reads with no stored read, and with a stored read of READ_AGAIN_MS or more", () => {
    expect(readsAgain({}, NOW)).toBe(true);
    expect(readsAgain({ stored: STORED }, NOW)).toBe(false);
    expect(readsAgain({ stored: { ...STORED, at: NOW - READ_AGAIN_MS } }, NOW)).toBe(true);
  });

  it("does not read before the end of the limit, or soon after the last try", () => {
    expect(readsAgain({ until: NOW + 1 }, NOW)).toBe(false);
    expect(readsAgain({ until: NOW }, NOW)).toBe(true);
    expect(readsAgain({ lastTry: NOW - READ_AGAIN_MS + 1 }, NOW)).toBe(false);
    expect(readsAgain({ lastTry: NOW - READ_AGAIN_MS }, NOW)).toBe(true);
  });
});

describe("mapAgeWords", () => {
  it("gives the commit of the map and its age", () => {
    const commit = { sha: "3c1f8bd0123456789", at: new Date(NOW - 3 * 3_600_000).toISOString() };
    expect(mapAgeWords(commit, NOW)).toBe("The map is from commit 3c1f8bd of 3 h ago.");
    expect(mapAgeWords({ ...commit, at: "not a time" }, NOW)).toBe("The map is from commit 3c1f8bd.");
    expect(mapAgeWords(null, NOW)).toBe("The map is from a local build.");
    expect(commitUrl(commit, "o/r")).toBe("https://github.com/o/r/commit/3c1f8bd0123456789");
  });
});
