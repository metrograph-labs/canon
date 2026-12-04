/**
 * The targets of the target kinds in the site (roadmap C110). A target of a kind has no file in the ontology. Thus the
 * build derives the targets of each kind with `kindTargetsOf`, as the target query does. The module `virtual:canon-kinds`
 * of `vite.config.ts` gives them to the page. This module reads the root entry of the ontology, which uses Node.js.
 * Thus it is in the folder `scripts/`, not in the source of the page. Only the build and the tests import it.
 */
import { type EntityRecord, kindStatesOf, kindTargetPrefix, kindTargetsOf, type Ontology, type TargetRecord } from "@mark1russell7/canon-ontology";
import { textOf } from "@mark1russell7/optional/read";
import type { PointKind } from "../src/points.ts";

/** The data of the target kinds for the page: the targets of each kind, and the kinds that give points. */
export interface KindData {
  readonly targets: readonly TargetRecord[];
  readonly kinds: readonly PointKind[];
}

/**
 * This function derives the targets of each target kind, and the kinds that give points. A kind gives points when the
 * site derives its targets: it is live or in trial, its program is valid, and it names its proposer.
 */
export function kindDataOf(ontology: Ontology): KindData {
  const records = ontology.records.map((loaded) => loaded.record);
  const byId = new Map(records.map((record) => [record.id, record]));
  const { targets, failures } = kindTargetsOf(ontology);
  const broken = new Set(failures.filter((failure) => failure.subject === undefined).map((failure) => failure.kind));
  const kinds = [...kindStatesOf(records)].flatMap(([id, state]): PointKind[] => {
    const proposer = textOf(byId.get(id)?.attrs, "proposer");
    return state === "refused" || broken.has(id) || proposer === undefined ? [] : [{ prefix: kindTargetPrefix(id), proposer }];
  });
  return { targets, kinds };
}

/** This function gives the records of the site: each record of the ontology, and the targets of the target kinds. */
export function siteRecordsOf(ontology: Ontology, kinds: KindData = kindDataOf(ontology)): EntityRecord[] {
  return [...ontology.records.map((loaded) => loaded.record), ...kinds.targets];
}
