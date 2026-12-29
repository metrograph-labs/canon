/**
 * The synthetic sites of the tests (roadmap C115): the site of a rung of the ontology in memory, and the reads that put
 * its split files together again. Only the tests import this module.
 */
import { fileURLToPath } from "node:url";
import { rungOntology, rungParts } from "@canon/gates";
import { type EntityRecord, type Ontology, readOntology, targetsOf } from "@mark1russell7/canon-ontology";
import { type KindData, kindDataOf } from "./kind-data.ts";
import { type SiteData, siteDataOf } from "./site-data.ts";
import { type Canon, canonOf, type Detail, type Relation } from "../src/model.ts";
import { type BuiltScene, buildScene } from "../src/scene.ts";
import { type BoxFile, boxPath, BOXES_PER_FILE, type RecordEntry, type RelationFile, relationPath, RELATIONS_PER_FILE } from "../src/site-files.ts";
import { packageCount, type Scene, sceneOfData, withPackages } from "../src/stack.ts";

/** The data of one site: its records, its model, its scene and its files. */
export interface TestSite {
  readonly records: readonly EntityRecord[];
  readonly kinds: KindData;
  readonly canon: Canon;
  readonly built: BuiltScene;
  readonly data: SiteData;
}

/** The seed of the copies. The workflow `rungs.yml` has the same seed. */
const SEED = "rungs-1";

let whole: Ontology | undefined;

/** This function gives the site of the rung of `goal` targets: the real records, and seeded copies of them. */
export function rungSite(goal: number): TestSite {
  whole ??= readOntology(fileURLToPath(new URL("../../../", import.meta.url)), { derivedTargets: false });
  const ontology = rungOntology(rungParts(whole, goal, SEED), SEED);
  const kinds = kindDataOf(ontology);
  const records = [...ontology.records.map((loaded) => loaded.record).filter((record) => record.kind !== "target"), ...targetsOf(ontology)];
  const canon = canonOf(records);
  const built = buildScene(canon);
  return { records, kinds, canon, built, data: siteDataOf(canon, built, kinds.kinds) };
}

/** This function parses the files of a list with `count` values, and gives the list. */
function joined<T>(files: SiteData["files"], count: number, size: number, pathOf: (at: number) => string): T[] {
  return Array.from({ length: Math.ceil(count / size) }, (_, part) => JSON.parse(files.get(pathOf(part * size)) ?? "[]") as T[]).flat();
}

/** This function gives the scene of the 3D map as the page puts it together: the scripts, and the files of the packages. */
export function sceneOfSite({ scene, files }: SiteData): Scene {
  const packages = joined<BoxFile[number]>(files, packageCount(scene), BOXES_PER_FILE, (at) => boxPath(scene.packages, at));
  return withPackages(sceneOfData(scene), scene, packages);
}

/** This function gives the details of a record with all its relations: the relations of its file, then those of its long groups. */
export function wholeDetail(files: SiteData["files"], { detail, more = {} }: RecordEntry): Detail {
  const rest = Object.values(more).flatMap(({ count, folder }) => joined<RelationFile[number]>(files, count, RELATIONS_PER_FILE, (at) => relationPath(folder, at)));
  return { ...detail, relations: [...detail.relations, ...rest] };
}

/** This function gives the relations of a record in the groups that its view shows, in order. */
export function groupsOf(relations: readonly Relation[]): [string, Relation[]][] {
  return [...Map.groupBy(relations, (relation) => relation.words)];
}
