// The shapes of the grammar and of the records of canon. They follow the shapes of an ontology engine with kinds,
// relation kinds, facets and an envelope of lineage, so that the engine can load the data with no loss.

/** A JSON Schema 2020-12 document. */
export type JsonSchema = Readonly<Record<string, unknown>>;

/** The mode of a kind: what sort of thing a record of the kind is. */
export type KindMode = "top" | "continuant" | "occurrent" | "abstract" | "information" | "relation";

/** A kind of record. */
export interface KindDef {
  readonly name: string;
  /** The parent kind. A record of a kind is also a record of each ancestor kind. */
  readonly parent: string | null;
  readonly mode: KindMode;
  readonly description: string;
  /** The facets of the kind, by name. */
  readonly facets: readonly string[];
  /** The JSON Schema of the attributes of a record of the kind. It can refer to the `$defs` of the grammar. */
  readonly attributes: JsonSchema;
}

/** A facet: a set of attributes that more than one kind can have. */
export interface FacetDef {
  readonly name: string;
  readonly description: string;
  readonly attributes: JsonSchema;
}

/** A kind of relation between two records. */
export interface RelationKindDef {
  readonly name: string;
  readonly parent?: string;
  readonly description: string;
  /** The kinds of the record at the start of the relation. A subkind of a kind is also correct. */
  readonly from: readonly string[];
  /** The kinds of the record at the end of the relation. */
  readonly to: readonly string[];
  /** The JSON Schema of the qualifiers. A relation kind with no schema has no qualifiers. */
  readonly qualifiers?: JsonSchema;
  readonly symmetric?: boolean;
  readonly transitive?: boolean;
  readonly abstract?: boolean;
  /**
   * The parts that make two relations one fact: `from`, `to` or the name of a qualifier. The default is the two ends. Two
   * live relations of the kind with the same key are an error. For example, the key `to` gives one home for each area.
   */
  readonly key?: readonly string[];
}

/** The grammar: each kind of record and each kind of relation. */
export interface Grammar {
  readonly version: string;
  readonly idPattern: string;
  readonly namePattern: string;
  readonly facets: readonly FacetDef[];
  readonly kinds: readonly KindDef[];
  readonly relations: readonly RelationKindDef[];
  /** The shared definitions that the attributes and the qualifiers refer to with `#/$defs/<name>`. */
  readonly $defs: Readonly<Record<string, JsonSchema>>;
}

/** The lineage and the time of a record or a relation. */
export interface Envelope {
  readonly valid_from?: string;
  readonly valid_to?: string;
  readonly observed_at?: string;
  readonly recorded_at?: string;
  /** The ids of the records of kind source that the record comes from. */
  readonly source_ids?: readonly string[];
  /** True when a program made the record from other records. */
  readonly derived?: boolean;
  readonly confidence?: number;
  readonly attribution?: string;
  /** Each record of canon is public. */
  readonly scope?: "public";
  readonly superseded_by?: string;
  readonly retired_from?: string;
}

/** A relation as a record file keeps it: in the file of the record at its start. */
export interface EdgeRecord {
  readonly type: string;
  readonly to: string;
  readonly qualifiers?: Readonly<Record<string, unknown>>;
  readonly envelope?: Envelope;
}

/** One file of the folder `ontology`: one entity, with the relations that start at it. */
export interface EntityRecord {
  readonly id: string;
  readonly kind: string;
  readonly attrs: Readonly<Record<string, unknown>>;
  readonly envelope?: Envelope;
  readonly edges?: readonly EdgeRecord[];
}

/** A relation with its two ends, as the engine keeps it. */
export interface Edge {
  readonly from: string;
  readonly type: string;
  readonly to: string;
  readonly qualifiers: Readonly<Record<string, unknown>>;
  readonly envelope: Envelope;
}

/** A record and the path of its file, relative to the root of the repository, with forward slashes. */
export interface LoadedRecord {
  readonly path: string;
  readonly record: EntityRecord;
}

/** The ontology: the grammar, the schema of a record file and each record. */
export interface Ontology {
  readonly grammar: Grammar;
  /** The JSON Schema of one record file (`schema/record.schema.json`). */
  readonly recordSchema: JsonSchema;
  readonly records: readonly LoadedRecord[];
}

/** A problem that the check finds: the file and the text of the problem. */
export interface Problem {
  readonly path: string;
  readonly message: string;
}
