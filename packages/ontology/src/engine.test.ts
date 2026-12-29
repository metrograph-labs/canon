// The tests of the add-on of the ontology engine (roadmap C18). The load keeps each value, and ajv and the engine give
// the same verdict on each value of the test. Roadmap C56 removed the last differences, so no difference is pinned.
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { instantNanos, instantText } from "@mark1russell7/algebra/clock";
import { envelopeSchema, SCOPES, spineRegistry } from "@mark1russell7/ontology";
import { staleGenerated } from "@mark1russell7/ontology/node";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { checkGrammar, timesInOrder } from "./check.ts";
import { findRoot } from "./cli.ts";
import { ENGINE_FOLDER, ENGINE_FORMATS, ENGINE_GENERATE_OPTIONS, ENGINE_KEYWORDS, EngineGrammarError, engineAddOn, engineRegistry, loadIntoEngine } from "./engine.ts";
import { isKindIn } from "./grammar.ts";
import { readOntology } from "./load.ts";
import { RATE_MOST, trialLimits } from "./trial-limits.ts";
import { trialRecord } from "./trials.ts";
import type { EdgeRecord, EntityRecord, Envelope, Grammar, JsonSchema, Problem } from "./types.ts";

const root = findRoot(import.meta.dirname) ?? ".";
const ontology = readOntology(root);
const { grammar } = ontology;
const registry = engineRegistry(grammar);
const grammarProblems: Problem[] = [];
const validators = checkGrammar(ontology, grammarProblems);
const records = ontology.records.map(({ record }) => record);
const kinds = new Map(records.map((record) => [record.id, record.kind]));

type Path = readonly (string | number)[];

const isObject = (value: unknown): value is Readonly<Record<string, unknown>> => typeof value === "object" && value !== null && !Array.isArray(value);

/** This function gives each node of a JSON value with its path, the root first. */
function nodesOf(value: unknown, path: Path = []): (readonly [Path, unknown])[] {
  const children = Array.isArray(value)
    ? value.map((item: unknown, index) => nodesOf(item, [...path, index]))
    : isObject(value)
      ? Object.entries(value).map(([key, item]) => nodesOf(item, [...path, key]))
      : [];
  return [[path, value], ...children.flat()];
}

/** The mark of a change that removes a node. */
const REMOVE = Symbol("remove");

/** This function gives a copy of the value `value` with the node at the path `path` replaced by `next`, or removed. */
function changedAt(value: unknown, path: Path, next: unknown): unknown {
  const [head, ...rest] = path;
  if (head === undefined) return next;
  if (Array.isArray(value)) {
    const items: unknown[] = [...value];
    if (rest.length === 0 && next === REMOVE) return items.filter((_, index) => index !== head);
    items[Number(head)] = changedAt(items[Number(head)], rest, next);
    return items;
  }
  const fields = isObject(value) ? value : {};
  if (rest.length === 0 && next === REMOVE) return Object.fromEntries(Object.entries(fields).filter(([name]) => name !== head));
  return { ...fields, [head]: changedAt(fields[String(head)], rest, next) };
}

/** The shape of a node: its path with `*` for each array index, and the type of its value. */
const shapeOf = ([path, value]: readonly [Path, unknown]): string =>
  `${path.map((part) => (typeof part === "number" ? "*" : part)).join("/")}:${Array.isArray(value) ? "array" : value === null ? "null" : typeof value}`;

/** This function picks the items of a list that bring a new shape of a node, so each shape comes once or more. */
function coveringSet<T>(items: readonly T[], part: (item: T) => unknown): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const shapes = nodesOf(part(item)).map(shapeOf);
    const fresh = shapes.some((shape) => !seen.has(shape));
    for (const shape of shapes) seen.add(shape);
    return fresh;
  });
}

/** Each string of the keywords `enum` and `const` in the grammar: a change to one of them can start a requirement. */
const GRAMMAR_STRINGS: readonly string[] = [
  ...new Set(
    nodesOf(grammar)
      .filter(([path]) => path.at(-1) === "const" || path.at(-2) === "enum")
      .map(([, value]) => value)
      .filter((value): value is string => typeof value === "string"),
  ),
].sort();

/** The values that replace a node: one value of each type of JSON, the empty values, a time and an address. */
const REPLACEMENTS: readonly unknown[] = [null, true, false, 0, -1, 0.5, 2, "", "x", [], {}, "2026-01-01T00:00:00Z", "https://example.org/a"];

/** This function gives the changes of a node: each replacement, and changes that keep most of the value. */
function changesOf(value: unknown): (readonly [string, unknown])[] {
  const changes: (readonly [string, unknown])[] = REPLACEMENTS.map((next) => [`= ${JSON.stringify(next)}`, next]);
  if (typeof value === "string") {
    changes.push(
      ["upper case", value.toUpperCase()],
      ["lower case", value.toLowerCase()],
      ["T to a space", value.replace("T", " ")],
      ["a space before", ` ${value}`],
      ["a space inside", `${value.slice(0, 1)} ${value.slice(1)}`],
      ["two times", `${value}${value}`],
      ...GRAMMAR_STRINGS.map((next): readonly [string, unknown] => [`= ${next}`, next]),
    );
  }
  if (typeof value === "number") changes.push(["+ 1", value + 1], ["- 1", value - 1], ["half", value / 2], ["negative", -value]);
  if (Array.isArray(value) && value.length > 0) changes.push(["a duplicate item", [...value, value[0]]], ["the first item", [value[0]]]);
  if (isObject(value)) changes.push(["an unknown key", { ...value, zz_unknown: 1 }]);
  return changes;
}

/** A changed value with the text of its change. */
interface Change {
  readonly label: string;
  readonly value: unknown;
}

/**
 * This function gives each change of a value: for each shape of a node, each change of the node, and the removal of the
 * node. Each name of `added` that the value does not have is also set to each replacement and each string of the grammar.
 */
function changedValues(value: unknown, added: readonly string[] = []): Change[] {
  const changes: Change[] = [];
  const done = new Set<string>();
  for (const node of nodesOf(value)) {
    const shape = shapeOf(node);
    if (done.has(shape)) continue;
    done.add(shape);
    const [path, item] = node;
    const at = path.length === 0 ? "the value" : path.join("/");
    if (path.length > 0) changes.push({ label: `${at} removed`, value: changedAt(value, path, REMOVE) });
    for (const [label, next] of changesOf(item)) changes.push({ label: `${at} ${label}`, value: changedAt(value, path, next) });
  }
  const fields = isObject(value) ? value : {};
  for (const name of added.filter((field) => !(field in fields))) {
    for (const next of [...REPLACEMENTS, ...GRAMMAR_STRINGS]) changes.push({ label: `${name} = ${JSON.stringify(next)}`, value: { ...fields, [name]: next } });
  }
  return changes;
}

/** The verdicts of the two readers on one value, and the value that the engine gives back when it accepts the value. */
interface Verdicts {
  readonly canon: boolean;
  readonly engine: boolean;
  readonly parsed?: unknown;
}

/** One case of a differential: the text of the case, the verdicts, and the value that the engine must give back. */
interface Case {
  readonly text: string;
  readonly verdicts: Verdicts;
  readonly expected: unknown;
}

/** The result of a differential: the count of the cases, each disagreement, and each value that the engine changes. */
interface Differential {
  readonly cases: number;
  readonly disagreements: readonly string[];
  readonly changed: readonly string[];
}

/** This function compares the verdicts of the two readers on each case. */
function differential(cases: readonly Case[]): Differential {
  const disagreements = cases
    .filter(({ verdicts }) => verdicts.canon !== verdicts.engine)
    .map(({ text, verdicts }) => `${text}: canon ${String(verdicts.canon)}, engine ${String(verdicts.engine)}`);
  const changed = cases.filter(({ verdicts, expected }) => verdicts.canon && verdicts.engine && !isDeepStrictEqual(verdicts.parsed, expected)).map(({ text }) => text);
  return { cases: cases.length, disagreements, changed };
}

/** This function gives the verdicts of the two readers on the attributes `attrs` of a record of the kind `kind`. */
function attrsVerdicts(kind: string, attrs: unknown): Verdicts {
  const canon = validators.kinds.get(kind)?.(attrs) === true;
  const parsed = registry.effectiveSchema(kind).safeParse(attrs);
  return parsed.success ? { canon, engine: true, parsed: parsed.data } : { canon, engine: false };
}

/**
 * This function gives a record with fewer items in each list of its attributes: each shape of an item comes one time or
 * more. A fact set has hundreds of rows of one shape, and a changed row of the same shape gives no new case.
 */
function shortLists(record: EntityRecord): EntityRecord {
  const attrs = Object.entries(record.attrs).map(([name, value]) => [name, Array.isArray(value) ? coveringSet(value, (item) => item) : value] as const);
  return { ...record, attrs: Object.fromEntries(attrs) };
}

/** This function gives the covering records of the kind `kind`: each shape of an attribute comes in one of them. */
function coveringRecords(kind: string): EntityRecord[] {
  return coveringSet(
    records.filter((record) => record.kind === kind),
    (record) => record.attrs,
  ).map(shortLists);
}

/**
 * This function gives each change of the attributes of the record `record`. A change is a changed attribute of the
 * record, or an added name of the shape of its kind. The function gives no verdict, so a count is fast.
 */
function attrsChanges(record: EntityRecord): Change[] {
  const added = [...Object.keys(registry.effectiveShape(record.kind)), "zz_unknown"];
  return changedValues(record.attrs, added).map((change) => ({ label: `${record.id} ${change.label}`, value: change.value }));
}

/** This function gives the canon verdict on an envelope: the record schema, then the order of its times. */
const canonEnvelope = (record: EntityRecord, envelope: unknown): boolean =>
  validators.record({ ...record, envelope }) && (!isObject(envelope) || timesInOrder(envelope as Envelope));

/** This function gives the verdicts of the two readers on the envelope `envelope` of the record `record`. */
function envelopeVerdicts(record: EntityRecord, envelope: unknown): Verdicts {
  const canon = canonEnvelope(record, envelope);
  try {
    const entity = registry.validateEntity({ id: record.id, kind: record.kind, attrs: { ...record.attrs }, envelope });
    return { canon, engine: true, parsed: entity.envelope };
  } catch {
    return { canon, engine: false };
  }
}

/** This function gives the verdicts of the two readers on the edge `edge` of the record `record`. */
function edgeVerdicts(record: EntityRecord, edge: EdgeRecord): Verdicts {
  const validate = validators.qualifiers.get(edge.type);
  // The test gives each value to the two readers as it is: a field with the value null is not a missing field
  const qualifiers: unknown = "qualifiers" in edge ? edge.qualifiers : {};
  const fits = validate === undefined ? isObject(qualifiers) && Object.keys(qualifiers).length === 0 : validate(qualifiers);
  const canon = validators.record({ ...record, edges: [edge] }) && fits && (!isObject(edge.envelope) || timesInOrder(edge.envelope));
  try {
    const raw = { from: record.id, type: edge.type, to: edge.to, qualifiers, ...("envelope" in edge ? { envelope: edge.envelope } : {}) };
    const parsed = registry.validateEdge(raw, (id) => kinds.get(id));
    return { canon, engine: true, parsed: { qualifiers: parsed.qualifiers, envelope: parsed.envelope } };
  } catch {
    return { canon, engine: false };
  }
}

/** An envelope with each field, so each field gets the changes of the differential. */
const FULL_ENVELOPE: Envelope = {
  valid_from: "2026-01-01T00:00:00Z",
  valid_to: "2026-02-01T00:00:00.5+01:00",
  observed_at: "2026-01-01T00:00:00Z",
  recorded_at: "2026-01-01T00:00:00Z",
  source_ids: ["source.a"],
  derived: false,
  confidence: 0.5,
  attribution: "A person",
  scope: "public",
  superseded_by: "area.b",
};

/** The names of the fields of an envelope in the record schema of canon. */
const ENVELOPE_FIELDS: readonly string[] = Object.keys((nodesOf(ontology.recordSchema).find(([path]) => path.join("/") === "$defs/envelope/properties")?.[1] ?? {}) as object);

/** This function gives a grammar with one more kind `probe`, whose attributes have the schema `attributes`. */
const withProbe = (attributes: JsonSchema, parent: string | null = null): Grammar => ({
  ...grammar,
  kinds: [...grammar.kinds, { name: "probe", parent, mode: "information", description: "A kind of a test.", facets: [], attributes }],
});

/** This function gives the text of the error of the add-on on the grammar `probe`, or `none`. */
function refusalOf(probe: Grammar): string {
  try {
    engineAddOn(probe);
    return "none";
  } catch (error) {
    return error instanceof EngineGrammarError ? error.problems.join("\n") : `not an EngineGrammarError: ${String(error)}`;
  }
}

/** This function gives each keyword of the schemas of the grammar: the attributes, the qualifiers, the facets and `$defs`. */
function keywordsOf(schema: unknown, found = new Set<string>()): Set<string> {
  if (!isObject(schema)) return found;
  for (const [keyword, value] of Object.entries(schema)) {
    found.add(keyword);
    if (keyword === "properties" && isObject(value)) for (const part of Object.values(value)) keywordsOf(part, found);
    else if ((keyword === "oneOf" || keyword === "anyOf") && Array.isArray(value)) for (const part of value) keywordsOf(part, found);
    else if (keyword === "items" || keyword === "if" || keyword === "then") keywordsOf(value, found);
  }
  return found;
}

describe("the load of canon into the ontology engine", () => {
  it("compiles the grammar with no problem", () => {
    expect(grammarProblems).toEqual([]);
  });

  it("keeps each value of each record and each relation", () => {
    const load = loadIntoEngine(registry, ontology.records);
    expect(load.problems).toEqual([]);
    expect(load.entities).toHaveLength(records.length);
    expect(load.edges).toHaveLength(records.reduce((sum, record) => sum + (record.edges?.length ?? 0), 0));
    expect(load.entities.filter((entity, index) => !isDeepStrictEqual(entity.attrs, records[index]?.attrs))).toEqual([]);
  });

  it("gives a problem for a value that the engine changes, and for a record that it refuses", () => {
    const trimmed = spineRegistry({
      kinds: [{ name: "note", parent: "entity", mode: "information", description: "A note.", attributes: { text: z.string().trim() }, defaultScope: "public" }],
      relations: [],
    });
    const load = loadIntoEngine(trimmed, [
      { path: "ontology/note/a.json", record: { id: "note.a", kind: "note", attrs: { text: " a " } } },
      { path: "ontology/other/a.json", record: { id: "other.a", kind: "other", attrs: {} } },
    ]);
    expect(load.problems).toHaveLength(2);
    expect(load.problems[0]).toBe("ontology/note/a.json: the engine changes the attributes text.");
    expect(load.problems[1]).toMatch(/^ontology\/other\/a\.json: .*unknown kind other/);
    expect(load.problems.filter((problem) => problem.includes("\n"))).toEqual([]);
  });

  it("writes the same files as a new generation to schema/engine", async () => {
    expect(await staleGenerated(registry, join(root, ENGINE_FOLDER), ENGINE_GENERATE_OPTIONS)).toEqual([]);
  });
});

describe("the differential of ajv and the engine", () => {
  // Each covering record has its own test, so the CPU time of a test does not grow with the count of the kinds or the records.
  // One test for the kind repository used 462 ms of CPU in CI: times the slow-computer factor 11, more than its timeout of 5 s.
  for (const record of grammar.kinds.flatMap(({ name }) => coveringRecords(name))) {
    it(`gives the same verdict on each change of the attributes of the ${record.kind} ${record.id}`, () => {
      const result = differential(attrsChanges(record).map(({ label, value }) => ({ text: label, verdicts: attrsVerdicts(record.kind, value), expected: value })));
      expect(result.cases).toBeGreaterThan(0);
      expect(result).toEqual({ cases: result.cases, disagreements: [], changed: [] });
    });
  }

  it("has a covering record for each kind with a record", () => {
    const covered = new Set(grammar.kinds.flatMap(({ name }) => coveringRecords(name)).map(({ kind }) => kind));
    expect([...covered].sort()).toEqual([...new Set(records.map(({ kind }) => kind))].sort());
  });

  it("changes the attributes of the kinds in more than 10,000 cases", () => {
    expect(grammar.kinds.flatMap(({ name }) => coveringRecords(name)).reduce((count, record) => count + attrsChanges(record).length, 0)).toBeGreaterThan(10_000);
  });

  it("gives the same verdict on each change of the qualifiers and the envelope of each relation", () => {
    const edges = records.flatMap((record) => (record.edges ?? []).map((edge) => ({ record, edge })));
    const covering = coveringSet(edges, ({ edge }) => ({ type: edge.type, qualifiers: edge.qualifiers ?? {}, envelope: edge.envelope ?? {} }));
    const qualifierNames = (type: string): string[] => Object.keys((grammar.relations.find((relation) => relation.name === type)?.qualifiers?.["properties"] ?? {}) as object);
    const cases = covering.flatMap(({ record, edge }) => [
      ...changedValues(edge.qualifiers ?? {}, [...qualifierNames(edge.type), "zz_unknown"]).map((change) => ({
        text: `${record.id} ${edge.type} ${edge.to} qualifiers ${change.label}`,
        verdicts: edgeVerdicts(record, { ...edge, qualifiers: change.value as Record<string, unknown> }),
        expected: { qualifiers: change.value, envelope: edge.envelope ?? {} },
      })),
      ...changedValues(edge.envelope ?? FULL_ENVELOPE, ENVELOPE_FIELDS).map((change) => ({
        text: `${record.id} ${edge.type} ${edge.to} envelope ${change.label}`,
        verdicts: edgeVerdicts(record, { ...edge, envelope: change.value as Envelope }),
        expected: { qualifiers: edge.qualifiers ?? {}, envelope: change.value },
      })),
    ]);
    const result = differential(cases);
    expect(result.cases).toBeGreaterThan(1_000);
    expect(result).toEqual({ cases: result.cases, disagreements: [], changed: [] });
  });

  it("gives the same verdict on each change of the envelope of a record", () => {
    const covering = coveringSet(records, (record) => record.envelope ?? {});
    const bases = [...covering, { ...records[0], envelope: FULL_ENVELOPE } as EntityRecord];
    const cases = bases.flatMap((record) =>
      changedValues(record.envelope ?? {}, ENVELOPE_FIELDS).map((change) => ({
        text: `${record.id} envelope ${change.label}`,
        verdicts: envelopeVerdicts(record, change.value),
        // The engine adds the default scope of the kind to an envelope with no scope
        expected: isObject(change.value) && change.value["scope"] === undefined ? { ...change.value, scope: "public" } : change.value,
      })),
    );
    const result = differential(cases);
    expect(result.cases).toBeGreaterThan(1_000);
    expect(result).toEqual({ cases: result.cases, disagreements: [], changed: [] });
  });

  it("gives the same verdict on each change of an id", () => {
    const [record] = records;
    if (record === undefined) throw new Error("The ontology has no record.");
    const names = ["a", "a-b", "a.b", "0a", "-a", "a-", "A", "a_b", "a b", "", ".", "a.", ".a", "a..b", "é", "a.b.c-d", "rel"];
    const cases = names.map((name) => {
      const id = `${record.kind}.${name}`;
      const canon = validators.record({ ...record, id });
      try {
        registry.validateEntity({ id, kind: record.kind, attrs: { ...record.attrs }, envelope: record.envelope ?? {} });
        return { text: id, verdicts: { canon, engine: true, parsed: id }, expected: id };
      } catch {
        return { text: id, verdicts: { canon, engine: false }, expected: id };
      }
    });
    expect(differential(cases).disagreements).toEqual([]);
  });
});

describe("the formats of the grammar", () => {
  const dates = [
    ["2026-01-01T00:00:00Z", true],
    ["2026-01-01T00:00:00.5Z", true],
    ["2026-01-01T00:00:00.123456789Z", true],
    ["2026-01-01T00:00:00+02:00", true],
    ["2026-01-01T00:00:00-00:00", true],
    ["2028-02-29T00:00:00Z", true],
    ["2026-01-01T00:00:00.1234567890Z", false],
    ["2026-01-01T00:00Z", false],
    ["2026-01-01T00:00:00+0200", false],
    ["2026-13-01T00:00:00Z", false],
    ["2026-02-29T00:00:00Z", false],
    ["2026-04-31T00:00:00Z", false],
    ["2026-01-01T24:00:00Z", false],
    ["2026-12-31T23:59:60Z", false],
    ["2026-01-01T00:00:00+24:00", false],
    ["2026-01-01t00:00:00z", false],
    ["2026-01-01 00:00:00Z", false],
    ["2026-01-01T00:00:00", false],
  ] as const;
  const urls = [
    ["https://example.org", true],
    ["http://a", true],
    ["https://a/b?c=d#e", true],
    ["https://a:8080/x", true],
    ["https://a/%20", true],
    ["https://[::1]/", true],
    ["https://user@a/", true],
    ["https://a?b?c", true],
    ["https://a/%zz", false],
    ["https://a/%", false],
    ["https://a/<b>", false],
    ["https://a/b\"c", false],
    ["https://a/{b}", false],
    ["https://a/b|c", false],
    ["https://a/b\\c", false],
    ["https://a/b^c", false],
    ["https://a/`b`", false],
    ["https://a/#b#c", false],
    ["https://a/[b]", false],
    ["https://", false],
    ["https://a b", false],
    ["HTTPS://a", false],
    ["ftp://a", false],
    ["https://例え.jp/", false],
  ] as const;
  const repository = records.find((record) => isObject(record.attrs["test_gates"]) && "read_at" in record.attrs["test_gates"]);
  const source = records.find((record) => record.kind === "source" && typeof record.attrs["url"] === "string");

  it("gives the same verdict in the two readers on each time of an attribute", () => {
    if (repository === undefined) throw new Error("No repository has test gates.");
    const verdicts = dates.map(([value]) => [value, attrsVerdicts("repository", changedAt(repository.attrs, ["test_gates", "read_at"], value))] as const);
    expect(verdicts.map(([value, { canon }]) => [value, canon])).toEqual(dates);
    expect(verdicts.filter(([, { canon, engine }]) => canon !== engine)).toEqual([]);
  });

  it("gives the same verdict in the two readers on each address", () => {
    if (source === undefined) throw new Error("No source has an address.");
    const verdicts = urls.map(([value]) => [value, attrsVerdicts("source", { ...source.attrs, url: value })] as const);
    expect(verdicts.map(([value, { canon }]) => [value, canon])).toEqual(urls);
    expect(verdicts.filter(([, { canon, engine }]) => canon !== engine)).toEqual([]);
  });

  it("gives the same verdict in the two readers on each time of an envelope", () => {
    const [record] = records;
    if (record === undefined) throw new Error("The ontology has no record.");
    const differences = dates.filter(([value]) => canonEnvelope(record, { valid_from: value }) !== envelopeSchema.safeParse({ valid_from: value }).success).map(([value]) => value);
    expect(differences).toEqual([]);
  });

  it("gives the same verdict in the two readers on the count of the samples of a trial", () => {
    const samples = (count: number): unknown => Array.from({ length: count }, (_, index) => ({ target: `target.kind.someone.entries.x${String(index)}`, home: "acme/rigor", drawn: "2026-12-01", commit: "b".repeat(40), outcome: "pending" }));
    const record = trialRecord({ kind: "target-kind.someone.entries", programHash: "a".repeat(64), started: "2026-12-01", state: "trial", reason: "A test.", samples: [] });
    const verdicts = [0, trialLimits().most, RATE_MOST + 1].map((count) => attrsVerdicts("trial", { ...record.attrs, samples: samples(count) }));
    expect(verdicts.map(({ canon, engine }) => [canon, engine])).toEqual([[true, true], [true, true], [false, false]]);
  });

  it("uses each keyword and each format that the add-on keeps", () => {
    const schemas = [...grammar.kinds.map((kind) => kind.attributes), ...grammar.facets.map((facet) => facet.attributes), ...grammar.relations.flatMap((relation) => relation.qualifiers ?? []), ...Object.values(grammar.$defs)];
    const found = new Set<string>();
    for (const schema of schemas) keywordsOf(schema, found);
    const formats = new Set(nodesOf(grammar).filter(([path, value]) => path.at(-1) === "format" && typeof value === "string").map(([, value]) => value));
    expect([...found].filter((keyword) => keyword !== "if" && keyword !== "then").sort()).toEqual([...ENGINE_KEYWORDS].sort());
    expect([...formats].sort()).toEqual([...ENGINE_FORMATS].sort());
  });
});

describe("the rules that the engine keeps", () => {
  it("refuses each attribute that a kind gets from the root of the spine", () => {
    const source = records.find((record) => record.kind === "source");
    if (source === undefined) throw new Error("No source.");
    for (const name of ["name", "notes"]) expect(attrsVerdicts("source", { ...source.attrs, [name]: "x" })).toEqual({ canon: false, engine: false });
  });

  it("refuses each scope but public in the two readers, on a record and on an edge", () => {
    const [record] = records;
    if (record === undefined) throw new Error("The ontology has no record.");
    const verdicts = SCOPES.map((scope) => [scope, envelopeVerdicts(record, { scope })] as const);
    expect(verdicts.filter(([, { canon, engine }]) => canon !== engine)).toEqual([]);
    expect(verdicts.filter(([, { canon }]) => canon).map(([scope]) => scope)).toEqual(["public"]);
    const withEdge = records.find((candidate) => (candidate.edges ?? []).length > 0);
    const [edge] = withEdge?.edges ?? [];
    if (withEdge === undefined || edge === undefined) throw new Error("The ontology has no edge.");
    for (const scope of SCOPES) {
      // The test gives each scope of the engine to an edge, also the scopes that the type of canon refuses
      const envelope = { scope } as unknown as Envelope;
      expect(edgeVerdicts(withEdge, { ...edge, envelope })).toMatchObject({ canon: scope === "public", engine: scope === "public" });
    }
  });

  it("takes only ids of records as source ids in the two readers", () => {
    const [record] = records;
    if (record === undefined) throw new Error("The ontology has no record.");
    expect(envelopeVerdicts(record, { source_ids: ["x"] })).toEqual({ canon: false, engine: false });
    expect(envelopeVerdicts(record, { source_ids: ["source.a"] })).toMatchObject({ canon: true, engine: true });
  });

  // The probe of the class of a time order that is not the order of instants: an order of texts, or of milliseconds.
  // The engine repository has the same property.
  it("orders each pair of times of an envelope as their instants in the two readers", () => {
    const [record] = records;
    if (record === undefined) throw new Error("The ontology has no record.");
    const SECOND = 1_000_000_000n;
    const offsets = [-14 * 60, -9 * 60 - 30, -60, 0, 60, 5 * 60 + 45, 12 * 60 + 45, 14 * 60];
    // At the start of a year, a step of one nanosecond goes back over a second, a day and a year.
    // In the middle of a millisecond, a small step stays in the same millisecond
    const starts = [instantNanos("2026-01-01T00:00:00Z") ?? 0n, instantNanos("2026-07-01T12:00:00.123456789Z") ?? 0n];
    const steps = [-3600n * SECOND, -1_000_000n, -50_000n, -1n, 0n, 1n, 50_000n, 1_000_000n, 3600n * SECOND];
    const wrong: string[] = [];
    for (const from of starts) {
      for (const step of steps) {
        for (const fromOffset of offsets) {
          for (const toOffset of offsets) {
            const envelope = { valid_from: instantText(from, fromOffset), valid_to: instantText(from + step, toOffset), observed_at: instantText(from + step, fromOffset) };
            const { canon, engine } = envelopeVerdicts(record, envelope);
            if (canon !== step >= 0n || engine !== step >= 0n) wrong.push(`${String(envelope.valid_from)} to ${String(envelope.valid_to)}: canon ${String(canon)}, engine ${String(engine)}`);
          }
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it("allows the same ends of each relation", () => {
    const differences: string[] = [];
    for (const relation of grammar.relations) {
      const qualifiers = records.flatMap((record) => record.edges ?? []).find((edge) => edge.type === relation.name)?.qualifiers ?? {};
      for (const from of grammar.kinds) {
        for (const to of grammar.kinds) {
          const canon = relation.abstract !== true && isKindIn(grammar, from.name, relation.from) && isKindIn(grammar, to.name, relation.to);
          let engine = true;
          try {
            registry.validateEdge({ from: `${from.name}.a`, type: relation.name, to: `${to.name}.b`, qualifiers: { ...qualifiers } }, (id) => id.split(".")[0]);
          } catch {
            engine = false;
          }
          if (canon !== engine) differences.push(`${relation.name} ${from.name} ${to.name}: canon ${String(canon)}, engine ${String(engine)}`);
        }
      }
    }
    expect(differences).toEqual([]);
  });

  it("refuses each rule that it cannot keep", () => {
    expect(refusalOf(grammar)).toBe("none");
    const closed = (properties: Readonly<Record<string, JsonSchema>>, extra: JsonSchema = {}): JsonSchema => ({ type: "object", additionalProperties: false, properties, ...extra });
    expect(refusalOf(withProbe(closed({ a: { type: "string", maxLength: 3 } })))).toMatch(/maxLength/);
    expect(refusalOf(withProbe(closed({ a: { type: "string", format: "email" } })))).toMatch(/email/);
    expect(refusalOf(withProbe(closed({ a: { type: "string", format: "uri" } })))).toMatch(/format uri/);
    expect(refusalOf(withProbe(closed({ a: { type: "object" } })))).toMatch(/additionalProperties/);
    expect(refusalOf(withProbe(closed({ a: { type: "string" }, b: { type: "string" } }, { dependentRequired: { a: ["b"] } })))).toMatch(/dependentRequired/);
    expect(refusalOf(withProbe(closed({ a: { type: "string" } }, { anyOf: [{ required: ["a"] }] })))).toMatch(/oneOf or anyOf/);
    expect(refusalOf(withProbe(closed({ a: { enum: ["x", "y"] }, b: { type: "string" } }, { if: { properties: { a: { enum: ["x", "y"] } }, required: ["a"] }, then: { required: ["b"] } })))).not.toBe("none");
    expect(refusalOf(withProbe(closed({ a: { type: "string" } }), "function"))).toMatch(/requirements of the parents/);
    const about = grammar.relations.map((relation) => (relation.name === "about" ? { ...relation, qualifiers: closed({ a: { type: "string" } }) } : relation));
    expect(refusalOf({ ...grammar, relations: about })).not.toBe("none");
  });
});
