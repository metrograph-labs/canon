import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** This function gives the modules that `file` imports, and each module that they import, with the bare names of packages. */
function importsOf(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  const text = readFileSync(new URL(file, import.meta.url), "utf8");
  for (const match of text.matchAll(/^import\s[^;]*?from\s+"([^"]+)"/gm)) {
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
