import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { siteRuns } from "@canon/gates";
import { readOntology } from "@mark1russell7/canon-ontology";
import { defineConfig, type Plugin } from "vite";
import { RUNS_FILE } from "./src/runs-file.ts";
import { buildScene } from "./src/scene.ts";
import type { Scene } from "./src/stack.ts";
import { drawStill, STILL_TALL, STILL_WIDE } from "./src/still.ts";

// The Pages workflow sets SITE_BASE to "/canon". A local build uses the root.
const site = process.env["SITE_BASE"];

/**
 * This function gives the commit of the build: its full id and its time. The page shows the age of the map from it
 * (roadmap C23). A build with no git gives null.
 */
function mapCommit(): { sha: string; at: string } | null {
  try {
    const [sha, at] = execFileSync("git", ["log", "-1", "--format=%H %cI"], { encoding: "utf8" }).trim().split(" ");
    return sha && at ? { sha, at } : null;
  } catch {
    return null;
  }
}

/**
 * This plugin writes the file of the contribution runs into the build (roadmap C19). The build reads the runs from
 * GitHub with `GITHUB_TOKEN`. With no token, or when GitHub refuses the read, the file has no runs and a note.
 */
function runsFile(): Plugin {
  return {
    name: "canon-runs",
    apply: "build",
    async generateBundle() {
      const read = await siteRuns(process.env);
      if (read.note !== undefined) this.warn(read.note);
      this.emitFile({ type: "asset", fileName: RUNS_FILE, source: JSON.stringify(read) });
    },
  };
}

/** The module of the scene of the 3D map. The page imports it, so the scene is in the code of the page. */
const MAP_MODULE = "virtual:canon-map";

/**
 * This plugin gives the scene of the 3D map to the map page, and writes its two stills into the build (roadmap C69). It
 * reads the ontology of the repository and lays out the flat map one time. Thus the map page loads no layout code.
 */
function mapScene(): Plugin {
  let scene: Scene | undefined;
  const sceneOf = (): Scene => {
    scene ??= buildScene(readOntology(fileURLToPath(new URL("../..", import.meta.url))).records.map((loaded) => loaded.record));
    return scene;
  };
  return {
    name: "canon-map",
    resolveId: (id) => (id === MAP_MODULE ? `\0${MAP_MODULE}` : undefined),
    load: (id) => (id === `\0${MAP_MODULE}` ? `export const scene = ${JSON.stringify(sceneOf())};` : undefined),
    generateBundle() {
      for (const [fileName, camera] of [["map/still.svg", STILL_WIDE], ["map/still-tall.svg", STILL_TALL]] as const) {
        this.emitFile({ type: "asset", fileName, source: drawStill(sceneOf(), camera.yaw, camera.pitch).svg });
      }
    },
  };
}

export default defineConfig({
  base: site ? `${site.replace(/\/$/, "")}/` : "/",
  build: {
    target: "es2022",
    // Three pages: the kernel at the root, the 3D map that its map mark opens, and the targets page with the flat map,
    // the board and the runs (roadmap C69).
    rolldownOptions: {
      input: {
        index: fileURLToPath(new URL("index.html", import.meta.url)),
        map: fileURLToPath(new URL("map/index.html", import.meta.url)),
        targets: fileURLToPath(new URL("targets/index.html", import.meta.url)),
      },
    },
  },
  define: { __MAP_COMMIT__: JSON.stringify(mapCommit()) },
  plugins: [runsFile(), mapScene()],
});
