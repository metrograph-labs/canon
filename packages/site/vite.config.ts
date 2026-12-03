import { execFileSync } from "node:child_process";
import { defineConfig } from "vite";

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

export default defineConfig({
  base: site ? `${site.replace(/\/$/, "")}/` : "/",
  build: { target: "es2022" },
  define: { __MAP_COMMIT__: JSON.stringify(mapCommit()) },
});
