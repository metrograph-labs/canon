import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { siteRuns } from "@canon/gates";
import { readOntology } from "@mark1russell7/canon-ontology";
import { defineConfig, type Plugin } from "vite";
import { RUNS_FILE } from "./src/runs-file.ts";
import { buildScene } from "./src/scene.ts";
import type { Scene } from "./src/stack.ts";
import { drawStill, type Still, STILL_TALL, STILL_THEMES, STILL_WIDE, stillCss, stillFile } from "./src/still.ts";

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
 * This plugin gives the scene of the 3D map to the home page, and writes its four stills into the build (roadmap C69). It
 * reads the ontology of the repository and lays out the flat map one time. Thus the page loads no layout code.
 *
 * The kernel page shows the still under the word (roadmap C102). The plugin puts the CSS of the still into
 * the kernel page: the picture and the aspect ratio for each width and each theme. The dev server serves the stills.
 */
function mapScene(): Plugin {
  let scene: Scene | undefined;
  let stills: Map<string, Still> | undefined;
  let base = "/";
  const sceneOf = (): Scene => {
    scene ??= buildScene(readOntology(fileURLToPath(new URL("../..", import.meta.url))).records.map((loaded) => loaded.record));
    return scene;
  };
  // The four stills by the names of their files: wide and tall, light and dark.
  const stillsOf = (): Map<string, Still> => {
    stills ??= new Map(
      [false, true].flatMap((tall) => {
        const camera = tall ? STILL_TALL : STILL_WIDE;
        return STILL_THEMES.map((theme) => [stillFile(tall, theme), drawStill(sceneOf(), camera.yaw, camera.pitch, theme)] as const);
      }),
    );
    return stills;
  };
  const viewBoxOf = (tall: boolean): readonly number[] => stillsOf().get(stillFile(tall, "light"))?.viewBox ?? [];
  return {
    name: "canon-map",
    configResolved(config) {
      base = config.base;
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const name = /\/map\/(still[\w-]*\.svg)$/.exec(request.url ?? "")?.[1];
        const still = name === undefined ? undefined : stillsOf().get(name);
        if (still === undefined) {
          next();
          return;
        }
        response.setHeader("Content-Type", "image/svg+xml");
        response.end(still.svg);
      });
    },
    resolveId: (id) => (id === MAP_MODULE ? `\0${MAP_MODULE}` : undefined),
    load: (id) => (id === `\0${MAP_MODULE}` ? `export const scene = ${JSON.stringify(sceneOf())};` : undefined),
    transformIndexHtml(_html, context) {
      // Only the kernel shows the still. In the dev server, the path of the kernel can also be `/`.
      if (context.path !== "/index.html" && context.path !== "/") return undefined;
      return [{ tag: "style", children: stillCss(base, viewBoxOf(false), viewBoxOf(true)), injectTo: "head" }];
    },
    generateBundle() {
      for (const [name, still] of stillsOf()) this.emitFile({ type: "asset", fileName: `map/${name}`, source: still.svg });
    },
  };
}

export default defineConfig({
  base: site ? `${site.replace(/\/$/, "")}/` : "/",
  build: {
    target: "es2022",
    // Four pages: the one page at the root, and the page About with the map of homes, the numbers, the points and the
    // runs. The old pages of the 3D map and of the open targets forward to the one page (roadmap C104).
    rolldownOptions: {
      input: {
        index: fileURLToPath(new URL("index.html", import.meta.url)),
        map: fileURLToPath(new URL("map/index.html", import.meta.url)),
        targets: fileURLToPath(new URL("targets/index.html", import.meta.url)),
        about: fileURLToPath(new URL("about/index.html", import.meta.url)),
      },
    },
  },
  define: { __MAP_COMMIT__: JSON.stringify(mapCommit()) },
  plugins: [runsFile(), mapScene()],
});
