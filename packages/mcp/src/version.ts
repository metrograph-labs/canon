import { readFileSync } from "node:fs";

// The source (src/) and the build (build/) are each one folder below the root of the package, so the path of
// package.json is the same for the two. Thus a release of Changesets changes the version in one place only.
const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { readonly version: string };

/** This is the version of the package, from its `package.json`. */
export const VERSION: string = manifest.version;

/** This is the name of the MCP server, as the MCP client sees it. */
export const SERVER_NAME = "canon";
