import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * This function gives the modules that `file` imports or exports from, and each module that they import, with the bare
 * names of packages.
 */
function importsOf(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  const text = readFileSync(new URL(file, import.meta.url), "utf8");
  // A re-export loads its module too, so the search reads `export ... from` as `import ... from`
  for (const match of text.matchAll(/^(?:import|export)\s[^;]*?from\s+"([^"]+)"/gm)) {
    const name = match[1] ?? "";
    if (name.startsWith("./")) importsOf(name, seen);
    else seen.add(name);
  }
  return seen;
}

/** The entries that a page in a browser imports: the modules that each entry loads, and the modules that it must not load. */
const BROWSER_ENTRIES = [
  { entry: "targets", use: "import the target query", loads: ["./targets.ts", "./problems.ts"], never: ["./load.ts", "./cli.ts"] },
  { entry: "live", use: "read the live numbers", loads: ["./board.ts"], never: ["./load.ts", "./cli.ts", "./github.ts"] },
  { entry: "count", use: "count the targets as the command `canon count` does", loads: ["./count.ts", "./targets.ts"], never: ["./load.ts", "./cli.ts"] },
] as const;

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
  exports: Record<string, unknown>;
  publishConfig: { exports: Record<string, { default: string }> };
};
const build = readFileSync(new URL("../tsdown.config.ts", import.meta.url), "utf8");

describe.each(BROWSER_ENTRIES)("the entry ./$entry", ({ entry, use, loads, never }) => {
  it(`imports no module of Node.js, so a page in a browser can ${use}`, () => {
    const modules = [...importsOf(`./${entry}.ts`)];
    for (const name of loads) expect(modules).toContain(name);
    expect(modules.filter((name) => name.startsWith("node:") || (never as readonly string[]).includes(name))).toEqual([]);
  });

  it("is in the exports of the workspace, of the package on npm and of the build", () => {
    expect(pkg.exports[`./${entry}`]).toBe(`./src/${entry}.ts`);
    expect(pkg.publishConfig.exports[`./${entry}`]?.default).toBe(`./build/${entry}.mjs`);
    expect(build).toContain(`"src/${entry}.ts"`);
  });
});
