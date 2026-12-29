// The queries over the grammar: the kinds, their ancestors and the relation kinds.
import type { Edge, EntityRecord, Envelope, Grammar, KindDef, Ontology, RelationKindDef } from "./types.ts";

/** This function gives the kind with the name `name`, or undefined. */
export function kindOf(grammar: Grammar, name: string): KindDef | undefined {
  return grammar.kinds.find((kind) => kind.name === name);
}

/** This function gives the relation kind with the name `name`, or undefined. */
export function relationOf(grammar: Grammar, name: string): RelationKindDef | undefined {
  return grammar.relations.find((relation) => relation.name === name);
}

/**
 * This function gives the kind `name` and each ancestor kind, the nearest first. A loop of parents ends the list at the
 * first kind that comes again. A kind that the grammar does not have gives an empty list.
 */
export function lineageOf(grammar: Grammar, name: string): readonly string[] {
  const lineage: string[] = [];
  let kind = kindOf(grammar, name);
  while (kind !== undefined && !lineage.includes(kind.name)) {
    lineage.push(kind.name);
    kind = kind.parent === null ? undefined : kindOf(grammar, kind.parent);
  }
  return lineage;
}

/** This function tells if a record of the kind `name` is also a record of one of the kinds `allowed`. */
export function isKindIn(grammar: Grammar, name: string, allowed: readonly string[]): boolean {
  return lineageOf(grammar, name).some((kind) => allowed.includes(kind));
}

/** The qualifiers and the envelope of each relation that has none. Most relations have none, so they share one object. */
const NO_FIELDS: Readonly<Record<string, never>> = Object.freeze({});

/** This function gives each relation of the ontology with its two ends, in the order of the record files. */
export function edgesOf(ontology: Pick<Ontology, "records">): readonly Edge[] {
  return ontology.records.flatMap(({ record }) =>
    (record.edges ?? []).map((edge) => ({
      from: record.id,
      type: edge.type,
      to: edge.to,
      qualifiers: edge.qualifiers ?? NO_FIELDS,
      envelope: edge.envelope ?? NO_FIELDS,
    })),
  );
}

/** This function tells if a record is a target that the target query wrote. Each other target file is of a person. */
export function isDerivedTarget(record: EntityRecord): boolean {
  return record.kind === "target" && record.envelope?.derived === true;
}

/** This function tells if a relation or a record is live: no other record supersedes it, and nobody retired it. */
export function isLive(item: { readonly envelope?: Envelope | undefined }): boolean {
  return item.envelope?.superseded_by === undefined && item.envelope?.retired_from === undefined;
}
