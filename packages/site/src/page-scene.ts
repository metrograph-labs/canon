/**
 * The scene of the page: the data of the build with the place of each open target. The panel, the view of a record and
 * the live map all use this one scene.
 */
import { scene as built } from "virtual:canon-map";
import { type Scene, type SceneData, sceneOfData } from "./stack.ts";

/** The data of the scene. The plugin of `vite.config.ts` makes it with `siteDataOf`, so it has the type `SceneData`. */
const data = built as SceneData;

/** The scene of the build. */
export const scene: Scene = sceneOfData(data);

/** The name of the folder of the rows of the open targets. */
export const ROWS_FOLDER: string = data.rows;
