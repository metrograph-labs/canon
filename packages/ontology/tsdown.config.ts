import { defineConfig } from "tsdown";

// The build of the package for npm: ES modules and their declarations in build/. The workspace uses the source.
export default defineConfig({
  // The entries targets, live and count have no API of Node.js, so a page in a browser can import the target query, the
  // live numbers and the count of the targets.
  entry: ["src/index.ts", "src/targets.ts", "src/live.ts", "src/count.ts"],
  outDir: "build",
  format: "esm",
  platform: "node",
  target: "node22",
  // A declaration map points at src/, and the package does not contain src/. Thus the build makes no declaration maps.
  dts: { sourcemap: false },
  sourcemap: true,
});
