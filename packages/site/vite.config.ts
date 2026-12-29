import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { lastGoodRunsAt, pagesUrlOf, type RunsRead, RUNS_REPOSITORY, siteRuns } from "@canon/gates";
import { buildTargetIndex, closedTargetsOf, type Ontology, readOntology } from "@mark1russell7/canon-ontology";
import type { GlobeStill } from "@mark1russell7/visuals/globe-still";
import { defineConfig, type Plugin } from "vite";
import { type KindData, kindDataOf, siteRecordsOf } from "./scripts/kind-data.ts";
import { type SiteData, siteDataOf } from "./scripts/site-data.ts";
import { countedTargets } from "./scripts/points-data.ts";
import { storedFile, storeOf } from "./scripts/site-store.ts";
import { skyOf } from "./scripts/sky-data.ts";
import { EMPTY_SKY } from "./src/globe-data.ts";
import { type Canon, canonOf } from "./src/model.ts";
import { RUNS_FILE } from "./src/runs-file.ts";
import { type BuiltScene, buildScene } from "./src/scene.ts";
import { storedPath, TARGETS_FOLDER } from "./src/site-files.ts";
import { STILL_THEMES, stillCss, stillFile, stillOf } from "./src/still.ts";

// The Pages workflow sets SITE_BASE to "/canon". A local build uses the root.
const site = process.env["SITE_BASE"];

/** The store of the records and the rows (docs/STORAGE.md). */
const store = storeOf(process.env);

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

/** The one read of the runs of a build. The file of the runs and the comets of the globe use it (roadmap C113). */
let runsRead: Promise<RunsRead> | undefined;

/** This function gives the read of the runs, and reads the runs only the first time. A read under the floor gives the last good read. */
function runsOnce(): Promise<RunsRead> {
  // Under the floor of the GraphQL budget, the build keeps the runs that the last deploy of the site serves.
  runsRead ??= siteRuns(process.env, Date.now, lastGoodRunsAt(pagesUrlOf(RUNS_REPOSITORY, RUNS_FILE)));
  return runsRead;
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
      const read = await runsOnce();
      if (read.note !== undefined) this.warn(read.note);
      this.emitFile({ type: "asset", fileName: RUNS_FILE, source: JSON.stringify(read) });
    },
  };
}

/** The module of the scene of the 3D map. The page imports it, so the scene is in the code of the page. */
const MAP_MODULE = "virtual:canon-map";

/** The module of the counts of the records (roadmap C122). `site-data.ts` imports it. */
const SUMMARY_MODULE = "virtual:canon-summary";

/** The module of the sky of the globe: the cups of the closed targets and the comets of the runs (roadmap C113). */
const SKY_MODULE = "virtual:canon-sky";

/** The ids of the virtual modules of the plugin `mapScene`. */
const MODULES: ReadonlySet<string> = new Set([MAP_MODULE, SUMMARY_MODULE, SKY_MODULE]);

/**
 * This plugin gives the scene of the 3D map to the home page, and writes the four stills of its globe into the build (roadmap C69, C124). It
 * reads the ontology of the repository and lays out the flat map one time. Thus the page loads no layout code.
 *
 * The kernel page shows the still under the word (roadmap C102). The plugin puts the CSS of the still into
 * the kernel page: the picture and the aspect ratio for each width and each theme. The dev server serves the stills.
 *
 * The plugin also derives the targets of each target kind (roadmap C110). A target of a kind has no file in the ontology.
 *
 * The records and the rows of the targets go into data files, which a page reads on demand (roadmap C122). The store of
 * the build packs these files with gzip (`site-store.ts`). The module
 * `virtual:canon-summary` has only their counts. The build also writes the target index for a reader with no clone.
 *
 * The module `virtual:canon-sky` gives the sky of the globe (roadmap C113). A build reads its runs from GitHub. The dev
 * server and the tests read nothing from GitHub, so their sky is empty.
 */
function mapScene(): Plugin {
  let ontology: Ontology | undefined;
  let kinds: KindData | undefined;
  let model: Canon | undefined;
  let scene: BuiltScene | undefined;
  let data: SiteData | undefined;
  let stills: Map<string, GlobeStill> | undefined;
  let base = "/";
  let build = false;
  const ontologyOf = (): Ontology => {
    ontology ??= readOntology(fileURLToPath(new URL("../..", import.meta.url)));
    return ontology;
  };
  const kindsOf = (): KindData => {
    kinds ??= kindDataOf(ontologyOf());
    return kinds;
  };
  const modelOf = (): Canon => {
    model ??= canonOf(siteRecordsOf(ontologyOf(), kindsOf()));
    return model;
  };
  const sceneOf = (): BuiltScene => {
    scene ??= buildScene(modelOf());
    return scene;
  };
  const dataOf = (): SiteData => {
    data ??= siteDataOf(modelOf(), sceneOf(), kindsOf().kinds, store);
    return data;
  };
  // The four stills by the names of their files: wide and tall, light and dark.
  const stillsOf = (): Map<string, GlobeStill> => {
    stills ??= new Map(
      [false, true].flatMap((tall) => STILL_THEMES.map((theme) => [stillFile(tall, theme), stillOf(sceneOf(), tall, theme)] as const)),
    );
    return stills;
  };
  const viewBoxOf = (tall: boolean): readonly number[] => stillsOf().get(stillFile(tall, "light"))?.viewBox ?? [];
  return {
    name: "canon-map",
    configResolved(config) {
      base = config.base;
      build = config.command === "build";
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const [, path = "", end] = /\/(data\/[\w/.-]+\.json)(\.gz)?$/.exec(request.url ?? "") ?? [];
        const file = dataOf().files.get(path);
        if (file !== undefined && storedPath(path, store) === `${path}${end ?? ""}`) {
          response.setHeader("Content-Type", end === undefined ? "application/json" : "application/gzip");
          response.end(storedFile(path, file, store).source);
          return;
        }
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
    resolveId: (id) => (MODULES.has(id) ? `\0${id}` : undefined),
    async load(id) {
      if (id === `\0${MAP_MODULE}`) return `export const scene = ${JSON.stringify(dataOf().scene)};`;
      if (id === `\0${SKY_MODULE}`) {
        const closed = countedTargets(closedTargetsOf(ontologyOf().records.map((loaded) => loaded.record)), kindsOf().kinds);
        const sky = build ? skyOf({ closed, scene: sceneOf(), runs: await runsOnce() }) : EMPTY_SKY;
        return `export const sky = ${JSON.stringify(sky)};`;
      }
      return id === `\0${SUMMARY_MODULE}` ? `export const summary = ${JSON.stringify(dataOf().summary)};` : undefined;
    },
    transformIndexHtml(_html, context) {
      // Only the kernel shows the still. In the dev server, the path of the kernel can also be `/`.
      if (context.path !== "/index.html" && context.path !== "/") return undefined;
      return [{ tag: "style", children: stillCss(base, viewBoxOf(false), viewBoxOf(true)), injectTo: "head" }];
    },
    generateBundle() {
      for (const [name, still] of stillsOf()) this.emitFile({ type: "asset", fileName: `map/${name}`, source: still.svg });
      for (const [path, text] of dataOf().files) this.emitFile({ type: "asset", ...storedFile(path, text, store) });
      for (const [name, source] of buildTargetIndex(ontologyOf())) this.emitFile({ type: "asset", fileName: `${TARGETS_FOLDER}/${name}`, source });
    },
  };
}

export default defineConfig({
  base: site ? `${site.replace(/\/$/, "")}/` : "/",
  build: {
    target: "es2022",
    // Four pages: the one page at the root, and the old pages of the 3D map, of the open targets and About. The old
    // pages forward to the one page (roadmap C104).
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
