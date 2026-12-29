/**
 * The scene of the page: the data of the build with the place of each open target. The panel and the view of a record
 * use this one scene. The live map also reads the boxes of the packages, which are in files (roadmap C115).
 */
import { scene as built } from "virtual:canon-map";
import { packageCount, type Scene, type SceneData, type SceneNode, sceneOfData, withPackages } from "./stack.ts";

/** The data of the scene. The plugin of `vite.config.ts` makes it with `siteDataOf`, so it has the type `SceneData`. */
const data = built as SceneData;

/** The scene of the build, with no box of a package that is in a file. */
export const scene: Scene = sceneOfData(data);

/** The name of the folder of the rows of the open targets. */
export const ROWS_FOLDER: string = data.rows;

/** The name of the folder of the boxes of the packages, and their count. */
export const PACKAGE_BOXES: { readonly folder: string; readonly count: number } = { folder: data.packages, count: packageCount(data) };

/** This function gives the full scene of the build from the boxes of the packages. */
export function fullScene(packages: readonly SceneNode[]): Scene {
  return withPackages(scene, data, packages);
}
