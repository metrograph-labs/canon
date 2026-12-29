/**
 * The store of the files that a page reads on demand (roadmap C115). The build packs each file here, one at a time. The
 * switch is the variable `SITE_STORE`: `compact` is the default, and `plain` gives the JSON files with no gzip.
 * `docs/STORAGE.md` compares the stores, and gives the reason of the default.
 */
import { gzipSync } from "node:zlib";
import { type SiteStore, storedPath } from "../src/site-files.ts";

/** This function gives the store of a build from its variables. It throws for a store that the page cannot read. */
export function storeOf(env: Readonly<Record<string, string | undefined>>): SiteStore {
  const name = env["SITE_STORE"] ?? "";
  if (name === "" || name === "compact") return "compact";
  if (name === "plain") return "plain";
  throw new Error(`SITE_STORE is compact or plain, not ${name}.`);
}

/** This function gives the path and the bytes of a data file in the store. The same text gives the same bytes. */
export function storedFile(path: string, text: string, store: SiteStore): { readonly fileName: string; readonly source: string | Uint8Array } {
  const fileName = storedPath(path, store);
  return { fileName, source: fileName === path ? text : gzipSync(text) };
}
