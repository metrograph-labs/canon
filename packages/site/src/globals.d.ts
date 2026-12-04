/** The commit of the build, from `vite.config.ts`: its full id and its time as ISO 8601. A build with no git has null. */
declare const __MAP_COMMIT__: { readonly sha: string; readonly at: string } | null;

/**
 * The scene of the 3D map, from the build (`vite.config.ts`): the boxes of the flat map and the stacks of open targets.
 * Its type is `Scene` of `stack.ts`. The page gives it that type.
 */
declare module "virtual:canon-map" {
  export const scene: unknown;
}
