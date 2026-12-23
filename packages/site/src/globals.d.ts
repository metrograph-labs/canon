/** The commit of the build, from `vite.config.ts`: its full id and its time as ISO 8601. A build with no git has null. */
declare const __MAP_COMMIT__: { readonly sha: string; readonly at: string } | null;

/**
 * The data of the scene of the 3D map, from the build (`vite.config.ts`): the boxes of the flat map and the count of each
 * stack of open targets. Its type is `SceneData` of `stack.ts`. The module `page-scene.ts` gives it that type.
 */
declare module "virtual:canon-map" {
  export const scene: unknown;
}

/**
 * The counts of the records, from the build (`vite.config.ts`, roadmap C122). Its type is `SiteSummary` of
 * `site-files.ts`. The module `site-data.ts` gives it that type.
 */
declare module "virtual:canon-summary" {
  export const summary: unknown;
}

/**
 * The sky of the globe, from the build (`vite.config.ts`, roadmap C113): the cups of the closed targets of each home and
 * the tails of the comets of the runs. Its type is `Sky` of `globe-data.ts`. The page gives it that type.
 */
declare module "virtual:canon-sky" {
  export const sky: unknown;
}
