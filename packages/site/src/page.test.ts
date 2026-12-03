import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync(new URL("../index.html", import.meta.url), "utf8");

describe("the home page", () => {
  it("names the package and gives the start command and the instruction for an agent", () => {
    expect(page).toContain("<title>canon</title>");
    expect(page).toContain("git clone https://github.com/metrograph-labs/canon &amp;&amp; cd canon");
    expect(page).toContain("Read https://github.com/metrograph-labs/canon/blob/main/AGENTS.md and close one claimable target.");
  });

  it("has the map, the target board and its filters, with the ids that index.ts reads", () => {
    const script = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
    const ids = [...script.matchAll(/byId(?:<[^>]+>)?\("([\w-]+)"\)/g)].map((match) => match[1]);
    expect(ids.length).toBeGreaterThan(10);
    for (const id of new Set(ids)) expect(page, id).toContain(`id="${id}"`);
  });

  it("has an icon link, so the browser does not ask for /favicon.ico", () => {
    expect(page).toMatch(/<link rel="icon" href="[^"]+">/);
  });

  it("links to the pages of site-pages and to the repository", () => {
    expect(page).toContain('href="./releases/"');
    expect(page).toContain('href="./status/"');
    expect(page).toContain('href="https://github.com/metrograph-labs/canon"');
  });
});
