import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const targets = readFileSync(new URL("../targets/index.html", import.meta.url), "utf8");
const PROMPT = "Read https://github.com/metrograph-labs/canon/blob/main/AGENTS.md and close one claimable target.";

/**
 * The limits of the first screen of the home page (roadmap C69). The test asks for these counts exactly. A change that
 * removes a word, a control or a link also lowers its limit here. Thus each version is on record, and no version grows.
 */
const KERNEL = { words: 4, controls: 1, links: 1 } as const;

/**
 * This function gives the counts of the words, the controls and the links that the body of a page shows. It removes the
 * comments, the scripts and the styles, so only the text that a visitor sees counts. The input is a source file of the
 * site of less than 4 KiB, so a string is enough.
 */
function screenCounts(html: string): { words: number; controls: number; links: number } {
  const body = /<body[^>]*>([\s\S]*)<\/body>/.exec(html)?.[1] ?? "";
  const shown = body.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style|template)\b[\s\S]*?<\/\1>/g, "");
  const text = shown.replace(/<[^>]*>/g, " ").replace(/&[a-z]+;|&#\d+;/g, " ");
  return {
    words: text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length,
    controls: (shown.match(/<(button|input|select|textarea)\b/g) ?? []).length,
    links: (shown.match(/<a\b/g) ?? []).length,
  };
}

describe("the home page", () => {
  it("is the kernel: its first screen has the words, controls and links of the last version, and no more", () => {
    expect(screenCounts(home)).toEqual(KERNEL);
  });

  it("copies the instruction for an agent with its one button", () => {
    expect(home).toContain("<title>canon</title>");
    expect(home).toContain(`<button id="copy-prompt" type="button" data-prompt="${PROMPT}"`);
    const script = readFileSync(new URL("./kernel.ts", import.meta.url), "utf8");
    expect(script).toContain('byId<HTMLButtonElement>("copy-prompt")');
    expect(script).toContain('dataset["prompt"]');
  });

  it("opens the targets page with its one link", () => {
    expect(home).toContain('href="./targets/"');
  });

  it("has an icon link, so the browser does not ask for /favicon.ico", () => {
    expect(home).toMatch(/<link rel="icon" href="[^"]+">/);
  });
});

describe("the counts of a page", () => {
  it("count only the text, the controls and the links that a visitor sees", () => {
    const page = '<body><!-- a note --><h1>a b</h1><button>c</button><input><a href="x">d &amp; e</a><script>f g h</script></body>';
    expect(screenCounts(page)).toEqual({ words: 5, controls: 2, links: 1 });
  });
});

describe("the targets page", () => {
  it("gives the start command and the instruction for an agent", () => {
    expect(targets).toContain("<title>canon targets</title>");
    expect(targets).toContain("git clone https://github.com/metrograph-labs/canon &amp;&amp; cd canon");
    expect(targets).toContain(PROMPT);
  });

  it("has the map, the target board and its filters, with the ids that index.ts reads", () => {
    const script = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
    const ids = [...script.matchAll(/byId(?:<[^>]+>)?\("([\w-]+)"\)/g)].map((match) => match[1]);
    expect(ids.length).toBeGreaterThan(10);
    for (const id of new Set(ids)) expect(targets, id).toContain(`id="${id}"`);
  });

  it("has an icon link, so the browser does not ask for /favicon.ico", () => {
    expect(targets).toMatch(/<link rel="icon" href="[^"]+">/);
  });

  it("links to the home page, the pages of site-pages and the repository", () => {
    expect(targets).toContain('<a class="brand" href="../">canon</a>');
    expect(targets).toContain('href="../releases/"');
    expect(targets).toContain('href="../status/"');
    expect(targets).toContain('href="https://github.com/metrograph-labs/canon"');
  });
});
