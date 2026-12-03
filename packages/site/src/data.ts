/**
 * The records of the ontology in the page. Vite reads each file of the folder `ontology/` at the build, so the page
 * needs no request for its data. A test reads the same files with Node.js (`page.test.ts`).
 */
import type { EntityRecord } from "@mark1russell7/canon-ontology/targets";
import { canonOf, type Canon } from "./model.ts";

const files = import.meta.glob<EntityRecord>("../../../ontology/**/*.json", { eager: true, import: "default" });

/** The records of the ontology, with their indexes. */
export const canon: Canon = canonOf(Object.values(files));
