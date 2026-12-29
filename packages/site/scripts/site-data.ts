/**
 * The data files of the site at the build (roadmap C122). The function `siteDataOf` gives the text of each file by its
 * path, the data of the scene and the summary. The plugin of `vite.config.ts` writes the files, and the dev server serves
 * them. `src/site-files.ts` has the paths and the formats. Only the build and the tests import this module.
 */
import { closedTargetsOf, countTargets, formalKeyOf, importPoliciesOf, isLive, pathOfId } from "@mark1russell7/canon-ontology";
import { sha256Hex } from "@mark1russell7/rigor-generators";
import { type Canon, detailOf, rowOf, workOf } from "../src/model.ts";
import type { PointKind } from "../src/points.ts";
import type { BuiltScene } from "../src/scene.ts";
import { POINTS_FILE, type RecordEntry, type RecordFile, recordFileCount, recordPath, rowPath, ROWS_PER_FILE, type SiteStore, type SiteSummary, SPACES_FILE } from "../src/site-files.ts";
import { dataOfScene, type SceneData } from "../src/stack.ts";
import { pointsOf } from "./points-data.ts";

/** The data of the site: the data of the scene and the summary for the scripts, and the files that a page reads on demand. */
export interface SiteData {
  readonly scene: SceneData;
  readonly summary: SiteSummary;
  /** The text of each file, by its path on the site. */
  readonly files: ReadonlyMap<string, string>;
}

/** This function gives the record files: each record in the file of its id, and each Lean key in the file of the key. */
function recordFilesOf(canon: Canon): { readonly count: number; readonly files: Map<string, string> } {
  const count = recordFileCount(canon.byId.size);
  const buckets = new Map<string, { records: Record<string, RecordEntry>; aliases: Record<string, string> }>();
  const bucketOf = (key: string): { records: Record<string, RecordEntry>; aliases: Record<string, string> } => {
    const path = recordPath(key, count);
    const bucket = buckets.get(path) ?? { records: {}, aliases: {} };
    buckets.set(path, bucket);
    return bucket;
  };
  const works = new Map(canon.targets.map((target) => [target.id, target]));
  for (const [id, record] of canon.byId) {
    const detail = detailOf(canon, id);
    if (detail === undefined) continue;
    const target = works.get(id);
    bucketOf(id).records[id] = target === undefined ? { detail } : { detail, work: workOf(canon, target) };
    const key = record.kind === "problem" && isLive(record) ? formalKeyOf(record) : undefined;
    if (key !== undefined) bucketOf(key).aliases[key] ??= id;
  }
  // A page can ask for a bucket with no record. An empty file gives the answer "no record", and not a failed read.
  const files = new Map<string, string>();
  const empty: RecordFile = { records: {}, aliases: {} };
  const folder = recordPath("", count).replace(/[^/]*$/, "");
  for (let n = 0; n < count; n += 1) {
    const path = `${folder}${String(n)}.json`;
    files.set(path, JSON.stringify(buckets.get(path) ?? empty));
  }
  return { count, files };
}

/** This function gives the accounts of the repositories of the map, in order and one time each. */
function ownersOf(canon: Canon): string[] {
  return [...new Set((canon.ofKind.get("repository") ?? []).flatMap((record) => (typeof record.attrs["owner"] === "string" ? [record.attrs["owner"]] : [])))].sort();
}

/**
 * This function gives the data of the site from the model, its scene and the target kinds that give points. The files have
 * their JSON and their plain paths. The function `storedFile` of `site-store.ts` packs them for the store `store`.
 */
export function siteDataOf(canon: Canon, built: BuiltScene, kinds: readonly PointKind[], store: SiteStore = "compact"): SiteData {
  const { count, files } = recordFilesOf(canon);
  const rows = built.rows.map(rowOf);
  const folder = sha256Hex(JSON.stringify(rows)).slice(0, 12);
  for (let at = 0; at < rows.length; at += ROWS_PER_FILE) files.set(rowPath(folder, at), JSON.stringify(rows.slice(at, at + ROWS_PER_FILE)));
  const points = pointsOf(closedTargetsOf([...canon.byId.values()]), kinds, ownersOf(canon));
  files.set(POINTS_FILE, JSON.stringify(points));
  const loaded = [...canon.byId.values()].map((record) => ({ path: pathOfId(record.id), record }));
  files.set(SPACES_FILE, JSON.stringify(importPoliciesOf({ records: loaded })));
  const { total, claimable } = countTargets(canon.targets);
  const counts = Object.fromEntries([...canon.ofKind].map(([kind, records]) => [kind, records.length]));
  return { scene: dataOfScene(built, folder), summary: { recordFiles: count, store, counts, targets: { total, claimable }, closed: points.closed }, files };
}
