// The shape of an ontology (roadmap C115): the count of the records, of the relations and of the statements of each kind.
// The file `packages/gates/data/ontology-shape.json` has the shape of the real records on one day. A rung is a seeded
// copy, so its shape is the shape of its base with more records. `shapeProblems` compares the two.
import { type Ontology, recordText } from "@mark1russell7/canon-ontology";
import { isRepeated } from "./rungs.ts";

/** The shape of the records of one kind. */
export interface KindShape {
  /** The count of the records. */
  readonly records: number;
  /** The count of the attributes of all records. Each attribute is one claim about its record. */
  readonly attrs: number;
  /** The count of the relations that start at the records, by the name of the relation. Each relation is one claim. */
  readonly relations: Readonly<Record<string, number>>;
  /** The count of the records that name their sources. */
  readonly sourced: number;
  /** The size of the files of the records, in bytes. */
  readonly bytes: number;
}

/** The shape of an ontology: the shape of each kind, by the name of the kind. */
export type OntologyShape = Readonly<Record<string, KindShape>>;

/** This function adds `count` to the value of `key`. */
function add(counts: Map<string, number>, key: string, count = 1): void {
  counts.set(key, (counts.get(key) ?? 0) + count);
}

/** This function gives an object of a map, with its keys in the order of their code units. */
function sorted<T>(map: ReadonlyMap<string, T>): Readonly<Record<string, T>> {
  return Object.fromEntries([...map].sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** This function measures the shape of an ontology. */
export function shapeOf(ontology: Pick<Ontology, "records">): OntologyShape {
  const kinds = new Map<string, { records: number; attrs: number; relations: Map<string, number>; sourced: number; bytes: number }>();
  for (const { record } of ontology.records) {
    const kind = kinds.get(record.kind) ?? { records: 0, attrs: 0, relations: new Map<string, number>(), sourced: 0, bytes: 0 };
    kinds.set(record.kind, kind);
    kind.records += 1;
    kind.attrs += Object.keys(record.attrs).length;
    for (const edge of record.edges ?? []) add(kind.relations, edge.type);
    if ((record.envelope?.source_ids ?? []).length > 0) kind.sourced += 1;
    kind.bytes += Buffer.byteLength(recordText(record));
  }
  return sorted(new Map([...kinds].map(([name, kind]) => [name, { ...kind, relations: sorted(kind.relations) }])));
}

/** The largest difference between the size of a copied record and the size of its base, as a part of the size. A copy has other words and a longer id. */
export const MOST_OFF_SHAPE = 0.15;

/**
 * This function compares a rung with its base. A rung of `copies` copies has `copies` times each repeated record. It has
 * the same count of attributes for each record, and each relation that a copy keeps. `keyedTo` names the relations that
 * only the real record keeps. The function gives one line for each difference, and an empty list for the same shape.
 */
export function shapeProblems(base: Pick<Ontology, "records">, rung: Pick<Ontology, "records">, copies: number, keyedTo: ReadonlySet<string> = new Set()): readonly string[] {
  const problems: string[] = [];
  const repeated = (ontology: Pick<Ontology, "records">): OntologyShape => shapeOf({ records: ontology.records.filter(({ record }) => isRepeated(record)) });
  const [from, to] = [repeated(base), repeated(rung)];
  for (const kind of new Set([...Object.keys(from), ...Object.keys(to)])) {
    const [a, b] = [from[kind], to[kind]];
    if (a === undefined || b === undefined) {
      problems.push(`${kind}: only one of the two has records of this kind.`);
      continue;
    }
    for (const name of ["records", "attrs", "sourced"] as const) {
      if (b[name] !== a[name] * copies) problems.push(`${kind}: the rung has ${String(b[name])} ${name}, and ${String(copies)} copies have ${String(a[name] * copies)}.`);
    }
    for (const relation of new Set([...Object.keys(a.relations), ...Object.keys(b.relations)])) {
      const [one, all] = [a.relations[relation] ?? 0, b.relations[relation] ?? 0];
      if (all !== one * copies && !(keyedTo.has(relation) && all >= one)) problems.push(`${kind}: the rung has ${String(all)} relations ${relation}, and ${String(copies)} copies have ${String(one * copies)}.`);
    }
    if (Math.abs(b.bytes / (a.bytes * copies) - 1) > MOST_OFF_SHAPE) problems.push(`${kind}: a record of the rung has ${String(Math.round(b.bytes / b.records))} bytes, and a record of the base has ${String(Math.round(a.bytes / a.records))}.`);
  }
  return problems;
}
