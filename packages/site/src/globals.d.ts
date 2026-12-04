/** The commit of the build, from `vite.config.ts`: its full id and its time as ISO 8601. A build with no git has null. */
declare const __MAP_COMMIT__: { readonly sha: string; readonly at: string } | null;

/**
 * The scene of the 3D map, from the build (`vite.config.ts`): the boxes of the flat map and the stacks of open targets.
 * Its type is `Scene` of `stack.ts`. The page gives it that type.
 */
declare module "virtual:canon-map" {
  export const scene: unknown;
}

/**
 * The targets of the target kinds, from the build (`vite.config.ts`, roadmap C110). A target of a kind has no file, so
 * the build derives it. Each item of `kinds` is a kind that gives points: the start of the ids of its targets, and its proposer.
 */
/**
 * The sky of the globe, from the build (`vite.config.ts`, roadmap C113): the cups of the closed targets of each home and
 * the tails of the comets of the runs. Its type is `Sky` of `globe-data.ts`. The page gives it that type.
 */
declare module "virtual:canon-sky" {
  export const sky: unknown;
}

declare module "virtual:canon-kinds" {
  import type { TargetRecord } from "@mark1russell7/canon-ontology/targets";

  export const targets: readonly TargetRecord[];
  export const kinds: readonly { readonly prefix: string; readonly proposer: string }[];
}
