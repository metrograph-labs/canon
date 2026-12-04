import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { siteRuns } from "@canon/gates";
import { defineConfig, type Plugin } from "vite";
import { RUNS_FILE } from "./src/runs-file.ts";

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

export default defineConfig({
  base: site ? `${site.replace(/\/$/, "")}/` : "/",
  build: {
    target: "es2022",
    // Two pages: the kernel at the root and the targets page with the map, the board and the runs (roadmap C69).
    rolldownOptions: {
      input: {
        index: fileURLToPath(new URL("index.html", import.meta.url)),
        targets: fileURLToPath(new URL("targets/index.html", import.meta.url)),
      },
    },
  },
  define: { __MAP_COMMIT__: JSON.stringify(mapCommit()) },
  plugins: [runsFile()],
});
