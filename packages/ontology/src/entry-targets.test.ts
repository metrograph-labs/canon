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

describe("the entry ./targets", () => {
  it("imports no module of Node.js, so a page in a browser can import the target query", () => {
    const modules = [...importsOf("./targets.ts")];
    expect(modules).toContain("./targets.ts");
    expect(modules).toContain("./problems.ts");
    expect(modules.filter((name) => name.startsWith("node:") || name === "./load.ts" || name === "./cli.ts")).toEqual([]);
  });

  it("is in the exports of the workspace and of the package on npm", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
      exports: Record<string, unknown>;
      publishConfig: { exports: Record<string, { default: string }> };
    };
    expect(pkg.exports["./targets"]).toBe("./src/targets.ts");
    expect(pkg.publishConfig.exports["./targets"]?.default).toBe("./build/targets.mjs");
  });
});

describe("the entry ./live", () => {
  it("imports no module of Node.js, so a page in a browser can read the live numbers", () => {
    const modules = [...importsOf("./live.ts")];
    expect(modules).toContain("./board.ts");
    expect(modules.filter((name) => name.startsWith("node:") || name === "./load.ts" || name === "./cli.ts" || name === "./github.ts")).toEqual([]);
  });

  it("is in the exports of the workspace, of the package on npm and of the build", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
      exports: Record<string, unknown>;
      publishConfig: { exports: Record<string, { default: string }> };
    };
    expect(pkg.exports["./live"]).toBe("./src/live.ts");
    expect(pkg.publishConfig.exports["./live"]?.default).toBe("./build/live.mjs");
    expect(readFileSync(new URL("../tsdown.config.ts", import.meta.url), "utf8")).toContain('"src/live.ts"');
  });
});
