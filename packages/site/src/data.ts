/**
 * The records of the ontology in the page. Vite reads each file of the folder `ontology/` at the build, so the page
 * needs no request for its data. A test reads the same files with Node.js (`page.test.ts`). A target of a target kind
 * has no file, so the build derives it (`scripts/kind-data.ts`, roadmap C110).
 */
import type { EntityRecord } from "@mark1russell7/canon-ontology/targets";
import { kinds, targets } from "virtual:canon-kinds";
import { canonOf, type Canon } from "./model.ts";
import type { PointKind } from "./points.ts";

const files = import.meta.glob<EntityRecord>("../../../ontology/**/*.json", { eager: true, import: "default" });

/** The records of the ontology and the targets of the target kinds, with their indexes. */
export const canon: Canon = canonOf([...Object.values(files), ...targets]);

/** The target kinds that give points: the build derives their targets. */
export const pointKinds: readonly PointKind[] = kinds;
