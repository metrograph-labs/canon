// The shape of an ontology (roadmap C115): the records, the relations, the statements and the lengths of the texts of each
// kind, and the same for the targets of each rule. The file `packages/gates/data/ontology-shape.json` has the shape of the
// real records on one day. A rung is a seeded copy, so its shape is the shape of its base with more records.
// `shapeProblems` compares the two.
import { type EntityRecord, type Ontology, recordText, type TargetRecord } from "@mark1russell7/canon-ontology";
import { quantile } from "@mark1russell7/rigor-statistics";
import { isRepeated, proseOf } from "./rungs.ts";

/** The lengths of the prose of some records, in characters. A copy has other words, so its prose must keep these lengths. */
export interface ProseShape {
  /** The count of the texts of prose. */
  readonly texts: number;
  /** The characters of all of them. */
  readonly characters: number;
  /** The length that one half of the texts do not pass. */
  readonly median: number;
  /** The length that 90% of the texts do not pass. */
  readonly p90: number;
}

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
  /** The lengths of the prose of the records. */
  readonly prose: ProseShape;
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

/** This function gives the shape of some lengths of prose. */
function proseShape(lengths: readonly number[]): ProseShape {
  if (lengths.length === 0) return { texts: 0, characters: 0, median: 0, p90: 0 };
  return { texts: lengths.length, characters: lengths.reduce((sum, length) => sum + length, 0), median: Math.round(quantile(lengths, 0.5)), p90: Math.round(quantile(lengths, 0.9)) };
}

/** This function measures the shape of each group of the records. The function `groupOf` gives the group of a record. */
function shapesBy(records: Iterable<EntityRecord>, groupOf: (record: EntityRecord) => string): OntologyShape {
  const kinds = new Map<string, { records: number; attrs: number; relations: Map<string, number>; sourced: number; bytes: number; lengths: number[] }>();
  for (const record of records) {
    const group = groupOf(record);
    const kind = kinds.get(group) ?? { records: 0, attrs: 0, relations: new Map<string, number>(), sourced: 0, bytes: 0, lengths: [] };
    kinds.set(group, kind);
    kind.records += 1;
    kind.attrs += Object.keys(record.attrs).length;
    for (const edge of record.edges ?? []) add(kind.relations, edge.type);
    if ((record.envelope?.source_ids ?? []).length > 0) kind.sourced += 1;
    kind.bytes += Buffer.byteLength(recordText(record));
    for (const text of proseOf([record])) kind.lengths.push(text.length);
  }
  return sorted(new Map([...kinds].map(([name, { lengths, relations, ...kind }]) => [name, { ...kind, relations: sorted(relations), prose: proseShape(lengths) }])));
}

/** This function measures the shape of an ontology. */
export function shapeOf(ontology: Pick<Ontology, "records">): OntologyShape {
  return shapesBy(ontology.records.map(({ record }) => record), (record) => record.kind);
}

/**
 * This function measures the shape of the targets of an ontology, for each rule. The rule is the kind that gives the
 * target, or else its gap. The attributes and the relations of a target are its claims, so the shape has the count of
 * the claims of each target.
 */
export function targetShapeOf(targets: readonly TargetRecord[]): OntologyShape {
  return shapesBy(targets, (target) => {
    const { target_kind: kind, gap } = target.attrs as { readonly target_kind?: unknown; readonly gap?: unknown };
    return String(kind ?? gap);
  });
}

/** The largest difference between the size of a copied record and the size of its base, as a part of the size. A copy has other words and a longer id. */
export const MOST_OFF_SHAPE = 0.15;

/**
 * This function compares a rung with its base. A rung of `copies` copies has `copies` times each repeated record. It has
 * the same count of attributes for each record, and each relation that a copy keeps. Its prose has the same lengths.
 * `keyedTo` names the relations that only the real record keeps. The function gives one line for each difference, and an empty list for the same shape.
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
    if (a.prose.texts > 0 && Math.abs(b.prose.characters / (a.prose.characters * copies) - 1) > MOST_OFF_SHAPE) {
      problems.push(`${kind}: the prose of the rung has ${String(b.prose.characters)} characters, and ${String(copies)} copies have ${String(a.prose.characters * copies)}.`);
    }
    for (const name of ["median", "p90"] as const) {
      if (a.prose.texts > 0 && Math.abs(b.prose[name] / a.prose[name] - 1) > MOST_OFF_SHAPE) problems.push(`${kind}: the ${name} length of the prose of the rung is ${String(b.prose[name])}, and the base has ${String(a.prose[name])}.`);
    }
  }
  return problems;
}

/**
 * This function compares the targets of a rung with the targets of its base, for each rule that has targets in the two.
 * A target of the rung has the claims and the size of a real target: the average of each is at most `MOST_OFF_SHAPE` away.
 * The function gives one line for each difference.
 */
export function targetProblems(base: readonly TargetRecord[], rung: readonly TargetRecord[]): readonly string[] {
  const [from, to] = [targetShapeOf(base), targetShapeOf(rung)];
  const claims = (shape: KindShape): number => shape.attrs + Object.values(shape.relations).reduce((sum, count) => sum + count, 0);
  const measures: readonly (readonly [string, (shape: KindShape) => number])[] = [["claims", claims], ["bytes", (shape) => shape.bytes]];
  return Object.entries(from).flatMap(([rule, a]) => {
    const b = to[rule];
    if (b === undefined) return [`${rule}: the base has ${String(a.records)} targets of this rule, and the rung has none.`];
    return measures.flatMap(([name, of]) => {
      const [one, other] = [of(a) / a.records, of(b) / b.records];
      return Math.abs(other / one - 1) > MOST_OFF_SHAPE ? [`${rule}: a target of the rung has ${other.toFixed(1)} ${name}, and a target of the base has ${one.toFixed(1)}.`] : [];
    });
  });
}
