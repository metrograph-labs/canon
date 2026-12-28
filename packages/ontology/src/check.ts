// The check of the ontology: the grammar, the shape of each record file, and the integrity of the graph.
import { instantNanos } from "@mark1russell7/algebra/clock";
import { arrayOf, readText, textOf } from "@mark1russell7/optional/read";
import { listOf } from "@mark1russell7/text/english";
import { Ajv2020, type ErrorObject, type ValidateFunction } from "ajv/dist/2020.js";
import formats from "ajv-formats";
import { FACT_SET_KIND, factSetProblems, factSubjectsOf, isFactSubject } from "./fact-sets.ts";
import { CLOSED_KIND, closedIdOf } from "./closed.ts";
import { edgesOf, isKindIn, isLive, kindOf, lineageOf, relationOf } from "./grammar.ts";
import { GRAMMAR_FILE, kindOfId, pathOfId } from "./ids.ts";
import { KIND_ID_PATTERN, kindProgram, NO_SUBJECT_KINDS } from "./kinds.ts";
import { formalKeyOf } from "./problems.ts";
import { canonicalScope, readScope, type Scope } from "./scope.ts";
import { spaceProblems } from "./spaces.ts";
import { checkSplits } from "./split.ts";
import { type Acceptance, ONTOLOGY_REPOSITORY, targetId, targetsOf } from "./targets.ts";
import type { Edge, EntityRecord, Envelope, Grammar, JsonSchema, Ontology, Problem } from "./types.ts";
import { workKey } from "./work.ts";

/** This function makes a validator of JSON Schema 2020-12 with the formats `uri` and `date-time`. */
function makeAjv(): Ajv2020 {
  const ajv = new Ajv2020({ allErrors: true, strict: true, strictTypes: false, logger: false });
  formats["default"](ajv);
  return ajv;
}

/** This function gives the text of each error of a validation, with the name `name` for the value. */
function errorTexts(name: string, errors: readonly ErrorObject[] | null | undefined): string[] {
  return (errors ?? []).map((error) => {
    const extra = error.keyword === "additionalProperties" ? ` (${String(error.params["additionalProperty"])})` : "";
    const allowed = error.keyword === "enum" ? `: ${JSON.stringify(error.params["allowedValues"])}` : "";
    return `${name}${error.instancePath} ${error.message ?? error.keyword}${extra}${allowed}`;
  });
}

/** The validators of the grammar: one for the attributes of each kind and one for the qualifiers of each relation kind. */
export interface Validators {
  readonly record: ValidateFunction;
  readonly kinds: ReadonlyMap<string, ValidateFunction>;
  readonly qualifiers: ReadonlyMap<string, ValidateFunction>;
}

/** This function compiles a schema of the grammar with the shared `$defs`. It gives a problem when the schema is not valid. */
function compile(ajv: Ajv2020, grammar: Grammar, schema: JsonSchema, what: string, problems: Problem[]): ValidateFunction | undefined {
  try {
    return ajv.compile({ $defs: grammar.$defs, ...schema });
  } catch (error) {
    problems.push({ path: GRAMMAR_FILE, message: `${what}: ${error instanceof Error ? error.message : String(error)}` });
    return undefined;
  }
}

/** The result of the check of one grammar: its validators and its problems. */
interface CompiledGrammar {
  readonly validators: Validators;
  readonly problems: readonly Problem[];
}

/** The compiled grammars, by the grammar and then by the record schema. An entry goes when its grammar goes. */
const compiledGrammars = new WeakMap<Grammar, WeakMap<JsonSchema, CompiledGrammar>>();

/**
 * This function checks the grammar itself, and compiles its validators. The compile is the largest part of a check. So
 * two calls with the same grammar object and the same schema object share one compile.
 */
export function checkGrammar(ontology: Ontology, problems: Problem[]): Validators {
  const { grammar, recordSchema } = ontology;
  let bySchema = compiledGrammars.get(grammar);
  if (bySchema === undefined) {
    bySchema = new WeakMap();
    compiledGrammars.set(grammar, bySchema);
  }
  let compiled = bySchema.get(recordSchema);
  if (compiled === undefined) {
    const found: Problem[] = [];
    compiled = { validators: compileGrammar(ontology, found), problems: found };
    bySchema.set(recordSchema, compiled);
  }
  problems.push(...compiled.problems);
  return compiled.validators;
}

/** This function checks the grammar itself, and compiles its validators, with no store. */
function compileGrammar(ontology: Ontology, problems: Problem[]): Validators {
  const { grammar } = ontology;
  const ajv = makeAjv();
  const name = new RegExp(grammar.namePattern);
  const kinds = new Map<string, ValidateFunction>();
  const qualifiers = new Map<string, ValidateFunction>();
  const fail = (message: string): void => {
    problems.push({ path: GRAMMAR_FILE, message });
  };
  const seen = new Set<string>();
  for (const kind of grammar.kinds) {
    if (seen.has(kind.name)) fail(`The kind ${kind.name} comes more than one time.`);
    seen.add(kind.name);
    if (!name.test(kind.name)) fail(`The kind name ${kind.name} does not agree with the name pattern.`);
    if (kind.parent !== null && kindOf(grammar, kind.parent) === undefined) fail(`The parent ${kind.parent} of the kind ${kind.name} is not a kind.`);
    if (kind.parent !== null && lineageOf(grammar, kind.name).length <= lineageOf(grammar, kind.parent).length) fail(`The parents of the kind ${kind.name} make a loop.`);
    const validate = compile(ajv, grammar, kind.attributes, `the attributes of the kind ${kind.name}`, problems);
    if (validate !== undefined) kinds.set(kind.name, validate);
  }
  for (const relation of grammar.relations) {
    if (seen.has(relation.name)) fail(`The name ${relation.name} is a kind and a relation kind, or two relation kinds.`);
    seen.add(relation.name);
    if (!name.test(relation.name)) fail(`The relation name ${relation.name} does not agree with the name pattern.`);
    for (const end of [...relation.from, ...relation.to]) {
      if (kindOf(grammar, end) === undefined) fail(`The relation ${relation.name} names ${end}, which is not a kind.`);
    }
    if (relation.parent !== undefined && relationOf(grammar, relation.parent) === undefined) fail(`The parent ${relation.parent} of the relation ${relation.name} is not a relation kind.`);
    const fields = Object.keys((relation.qualifiers?.["properties"] as Record<string, unknown> | undefined) ?? {});
    for (const part of relation.key ?? []) {
      if (part !== "from" && part !== "to" && !fields.includes(part)) fail(`The key of the relation ${relation.name} names ${part}, which is not an end or a qualifier.`);
    }
    if (relation.qualifiers !== undefined) {
      const validate = compile(ajv, grammar, relation.qualifiers, `the qualifiers of the relation ${relation.name}`, problems);
      if (validate !== undefined) qualifiers.set(relation.name, validate);
    }
  }
  return { record: ajv.compile(ontology.recordSchema), kinds, qualifiers };
}

/** This function checks that each id of an envelope names a record, and that each source id names a record of kind source. */
function checkEnvelope(envelope: Envelope | undefined, what: string, path: string, kinds: ReadonlyMap<string, string>, grammar: Grammar, problems: Problem[]): void {
  if (envelope === undefined) return;
  for (const source of envelope.source_ids ?? []) {
    const kind = kinds.get(source);
    if (kind === undefined) problems.push({ path, message: `${what}: the source ${source} is not a record.` });
    else if (!isKindIn(grammar, kind, ["source"])) problems.push({ path, message: `${what}: the source ${source} is a ${kind}, not a source.` });
  }
  for (const field of ["superseded_by", "retired_from"] as const) {
    const id = envelope[field];
    if (id !== undefined && !kinds.has(id)) problems.push({ path, message: `${what}: ${field} names ${id}, which is not a record.` });
  }
  if (!timesInOrder(envelope)) problems.push({ path, message: `${what}: valid_from ${String(envelope.valid_from)} is after valid_to ${String(envelope.valid_to)}.` });
}

/**
 * This function tells if the `valid_from` of an envelope is not after its `valid_to`. The comparison uses the instants
 * in nanoseconds, so two times with different offsets or in one millisecond compare correctly. The record schema refuses
 * a time that is not valid.
 */
export function timesInOrder(envelope: Envelope): boolean {
  const from = instantNanos(envelope.valid_from ?? "");
  const to = instantNanos(envelope.valid_to ?? "");
  return from === undefined || to === undefined || from <= to;
}

/**
 * This function gives a problem when the command of a result and its scope do not agree, or `undefined`. The command is
 * the check, or the run and its input when the result has no check. Without this rule, a scope can have more values than
 * its check examines, and an open range goes with no computation.
 *
 * - The command names each end of a finite scope as a whole number.
 * - A scope with no last value is a cover by classes. Its command names no number above the first value and the modulus.
 *   Such a number is usually the last value of a computation.
 */
function scopeCommandProblem(record: EntityRecord, scope: Scope): string | undefined {
  const check = arrayOf(record.attrs, "check", readText) ?? [];
  const command = JSON.stringify(check.length > 0 ? check : [record.attrs["run"], record.attrs["input"]]);
  if (scope.to === undefined) {
    const least = scope.from > BigInt(scope.modulus) ? scope.from : BigInt(scope.modulus);
    const larger = (command.match(/(?<![\w.])[0-9]+(?![\w.])/gu) ?? []).find((text) => BigInt(text) > least);
    return larger === undefined ? undefined : `The scope of the result has no last value, but its check names ${larger}. Give the last value that the check examines as the field to of the scope.`;
  }
  // A hyphen can be a minus sign, or it can stand between the two ends, for example in 3-2000
  const numbers = new Set([...(command.match(/[0-9]+/gu) ?? []), ...(command.match(/-[0-9]+/gu) ?? [])]);
  const missing = [String(scope.from), String(scope.to)].filter((end) => !numbers.has(end));
  return missing.length === 0 ? undefined : `The check of the result does not name ${listOf(missing)}, an end of its scope. So nothing shows that the check examines the full range.`;
}

/**
 * This function examines the scopes (roadmap C16). Each scope is valid and not empty. A live result about a problem has
 * a scope, and the problem has a scope of the same variable. So the rule of the results can compare the two scopes. The
 * check of a result about a problem agrees with its scope.
 */
function checkScopes(ontology: Ontology, problems: Problem[]): void {
  const scopes = new Map<string, Scope>();
  const records = new Map(ontology.records.map((entry) => [entry.record.id, entry]));
  for (const { path, record } of ontology.records) {
    const value = record.attrs["scope"];
    if (value === undefined) continue;
    const scope = readScope(value);
    if (typeof scope === "string") problems.push({ path, message: scope });
    else if (canonicalScope(scope) === undefined) problems.push({ path, message: "The scope has no value: no value from from to to is in its classes." });
    else scopes.set(record.id, scope);
  }
  const named = new Set<string>();
  for (const { path, record } of ontology.records) {
    if (record.kind !== "result" || !isLive(record)) continue;
    for (const edge of record.edges ?? []) {
      const problem = records.get(edge.to);
      if (edge.type !== "about" || !isLive(edge) || problem?.record.kind !== "problem") continue;
      if (record.attrs["scope"] === undefined) problems.push({ path, message: `The result is about ${edge.to}, so it has a scope.` });
      if (problem.record.attrs["scope"] === undefined && !named.has(edge.to)) {
        named.add(edge.to);
        problems.push({ path: problem.path, message: `The result ${record.id} is about the problem, so the problem has a scope.` });
      }
      const own = scopes.get(record.id);
      const theirs = scopes.get(edge.to);
      if (own !== undefined && theirs !== undefined && own.variable !== theirs.variable) {
        problems.push({ path, message: `The scope of the result has the variable ${own.variable}, and the scope of ${edge.to} has ${theirs.variable}.` });
      }
      const unproved = own === undefined ? undefined : scopeCommandProblem(record, own);
      if (unproved !== undefined) problems.push({ path, message: unproved });
    }
  }
}

/**
 * This function examines the formal names (roadmap C12). Two live problems cannot have one Lean key, because a tool
 * finds a problem by its formal name. A short name, for example `conjecture`, names many statements.
 */
function checkFormalNames(ontology: Ontology, problems: Problem[]): void {
  const first = new Map<string, string>();
  for (const { path, record } of ontology.records) {
    if (record.kind !== "problem" || !isLive(record)) continue;
    const key = formalKeyOf(record);
    if (key === undefined) continue;
    const earlier = first.get(key);
    if (earlier === undefined) first.set(key, record.id);
    else problems.push({ path, message: `The formal name ${key} is also the formal name of ${earlier}. Give the full name, with its namespaces.` });
  }
}

/** This function gives the total and the claimable count of a group, or `undefined` when the group is not a pair of numbers. */
function pairOf(value: unknown): { readonly total: number; readonly claimable: number } | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { total, claimable } = value as Readonly<Record<string, unknown>>;
  return typeof total === "number" && typeof claimable === "number" ? { total, claimable } : undefined;
}

/** This function checks each record of the ledger: its id has the id of its target, so a target has one record only. */
function checkClosed(ontology: Ontology, problems: Problem[]): void {
  for (const { path, record } of ontology.records) {
    if (record.kind !== CLOSED_KIND) continue;
    const target = record.attrs["target"];
    if (typeof target === "string" && record.id !== closedIdOf(target)) problems.push({ path, message: `The id of the closed target ${target} is ${closedIdOf(target)}, not ${record.id}.` });
  }
}

/**
 * This function checks each count record. The id of the record has its date. Each group has one row only, and no
 * more claimable targets than targets. The rows of `by_gap` and of `by_size` add up to the totals. The schema of the
 * kind finds the other errors.
 */
function checkCounts(ontology: Ontology, problems: Problem[]): void {
  for (const { path, record } of ontology.records) {
    if (record.kind !== "count") continue;
    const date = record.attrs["date"];
    if (typeof date === "string" && record.id !== `count.${date}`) problems.push({ path, message: `The id of the count of ${date} is count.${date}, not ${record.id}.` });
    const all = pairOf(record.attrs);
    if (all === undefined) continue;
    if (all.claimable > all.total) problems.push({ path, message: `The count has ${String(all.claimable)} claimable targets, more than its ${String(all.total)} targets.` });
    for (const [field, key] of [["by_gap", "gap"], ["by_size", "size"]] as const) {
      const rows = record.attrs[field];
      if (!Array.isArray(rows)) continue;
      const sum = { total: 0, claimable: 0 };
      const seen = new Set<string>();
      for (const row of rows as readonly unknown[]) {
        const pair = pairOf(row);
        if (pair === undefined) continue;
        const name = String((row as Readonly<Record<string, unknown>>)[key]);
        if (seen.has(name)) problems.push({ path, message: `The group ${name} has more than one row in ${field}.` });
        seen.add(name);
        if (pair.claimable > pair.total) problems.push({ path, message: `The group ${name} of ${field} has ${String(pair.claimable)} claimable targets, more than its ${String(pair.total)} targets.` });
        sum.total += pair.total;
        sum.claimable += pair.claimable;
      }
      if (sum.total !== all.total || sum.claimable !== all.claimable) {
        problems.push({ path, message: `The groups of ${field} add up to ${String(sum.claimable)} of ${String(sum.total)}, not to the totals ${String(all.claimable)} of ${String(all.total)}.` });
      }
    }
  }
}

/** This function reads an acceptance: a text and a list of checks. It gives `undefined` for a value of another shape. */
function acceptanceOf(value: unknown): Acceptance | undefined {
  const text = textOf(value, "text");
  const checks = arrayOf(value, "checks", readText);
  return text === undefined || checks === undefined ? undefined : { text, checks };
}

/**
 * This function examines the proposals: the gate of a proposed target.
 *
 * - The id of a proposal is `proposal.<proposer in lower case>.<name>`.
 * - The work of a proposal goes to a home of the map of homes, or to canon. A proposal about an area goes to the home
 *   of the area. A proposal has one area or no area.
 * - The pull request that closes a proposal is a pull request of its home.
 * - An open proposal does not ask for the work of another target: no other target has the same key of its work.
 * - The parts of the split of a large target together have each check of the target. No targets wait for each other.
 */
function checkProposals(ontology: Ontology, problems: Problem[]): void {
  const proposals = ontology.records.filter(({ record }) => record.kind === "proposal" && isLive(record));
  if (proposals.length === 0) return;
  const records = new Map(ontology.records.map(({ record }) => [record.id, record]));
  const slugOf = (id: string): string => `${textOf(records.get(id)?.attrs, "owner") ?? ""}/${textOf(records.get(id)?.attrs, "name") ?? ""}`.toLowerCase();
  const homeOfArea = new Map<string, string>();
  for (const edge of edgesOf(ontology).filter(isLive)) if (edge.type === "home-of") homeOfArea.set(edge.to, slugOf(edge.from));
  const homes = new Set([...homeOfArea.values(), ONTOLOGY_REPOSITORY]);
  const work = new Map<string, string[]>();
  const targets = targetsOf(ontology);
  problems.push(...checkSplits(ontology.records.map(({ record }) => record), targets));
  for (const target of targets) {
    const acceptance = acceptanceOf(target.attrs.acceptance);
    if (acceptance === undefined) continue;
    const key = workKey(target.attrs.home, acceptance);
    work.set(key, [...(work.get(key) ?? []), target.id]);
  }
  for (const { path, record } of proposals) {
    const login = (textOf(record.attrs, "proposer") ?? "").toLowerCase();
    if (record.id.split(".")[1] !== login) problems.push({ path, message: `The id of the proposal starts with proposal.${login}, the proposer in lower case, so that two contributors do not use one id.` });
    const home = (textOf(record.attrs, "home") ?? "").toLowerCase();
    const areas = (record.edges ?? []).filter((edge) => edge.type === "about" && isLive(edge) && kindOfId(edge.to) === "area").map((edge) => edge.to);
    const area = areas[0];
    const areaHome = area === undefined ? undefined : homeOfArea.get(area);
    if (areas.length > 1) problems.push({ path, message: `The proposal is about ${listOf(areas)}. A proposal is about one area at most, because its work goes to one home.` });
    if (area !== undefined && areaHome === undefined) problems.push({ path, message: `The area ${area} has no home. Propose a home for it in the map of homes first.` });
    else if (areaHome !== undefined && areaHome !== home) problems.push({ path, message: `The home of ${area} is ${areaHome}, so the work of the proposal goes to ${areaHome}, not to ${home}.` });
    else if (!homes.has(home)) problems.push({ path, message: `${home} is not a home of the map of homes. The work of a proposal goes to a home of the map, or to ${ONTOLOGY_REPOSITORY}.` });
    const closedBy = textOf(record.attrs, "closed_by");
    if (closedBy !== undefined) {
      if (!closedBy.toLowerCase().startsWith(`https://github.com/${home}/pull/`)) problems.push({ path, message: `The pull request ${closedBy} is not a pull request of the home ${home}.` });
      continue;
    }
    const acceptance = acceptanceOf(record.attrs["acceptance"]);
    if (acceptance === undefined) continue;
    const own = targetId("proposed", record.id);
    const same = (work.get(workKey(home, acceptance)) ?? []).filter((id) => id !== own);
    if (same.length > 0) problems.push({ path, message: `The proposal asks for the work of ${listOf(same)}. Choose that target, or change the acceptance of the proposal.` });
  }
}

/** This function gives the key of a relation: the values of the parts of the key of its kind. The default key is the two ends. */
function keyOf(edge: Edge, key: readonly string[]): string {
  return JSON.stringify(key.map((part) => (part === "from" ? edge.from : part === "to" ? edge.to : (edge.qualifiers[part] ?? null))));
}

/**
 * This function examines the target kinds. The check reads only the kinds, not their values at the records, because a
 * new record must not make the check of a kind fail. The target gate evaluates a new kind over the records.
 *
 * - The id of a kind is `target-kind.<proposer in lower case>.<name>`.
 * - The subject is a kind of the grammar, and not a target or a target kind, or it is the id of a fact set.
 * - The program is a valid Vex expression of step A.
 */
function checkKinds(ontology: Ontology, problems: Problem[]): void {
  const sets = new Map(ontology.records.filter(({ record }) => record.kind === FACT_SET_KIND).map(({ record }) => [record.id, record]));
  for (const { path, record } of ontology.records) {
    if (record.kind !== "target-kind") continue;
    const login = (textOf(record.attrs, "proposer") ?? "").toLowerCase();
    const match = KIND_ID_PATTERN.exec(record.id);
    if (match?.[1] !== login) problems.push({ path, message: `The id of the target kind is target-kind.${login}.<name>: the proposer in lower case, then one name with no dot.` });
    const subject = textOf(record.attrs, "subject") ?? "";
    if (isFactSubject(subject)) {
      const set = factSubjectsOf(sets.get(subject), subject);
      if (typeof set === "string") problems.push({ path, message: set });
    } else if (kindOf(ontology.grammar, subject) === undefined) problems.push({ path, message: `The subject ${subject} is not a kind of the grammar.` });
    else if (NO_SUBJECT_KINDS.includes(subject)) problems.push({ path, message: `The subject of a target kind is not ${listOf(NO_SUBJECT_KINDS, { conjunction: "or" })}: the target query makes the targets from the other records.` });
    const program = kindProgram(textOf(record.attrs, "program") ?? "");
    if (!program.ok) problems.push({ path, message: program.reason });
  }
}

/**
 * This function examines the records that settle a class of cloned code with no home. A proposal names a home of the
 * map, not canon: a proposal with the home canon moves the choice and does not make it. A finding refutes the claim
 * `one-home`, and only a finding about that claim has the attribute `settles`.
 */
function checkSettles(ontology: Ontology, problems: Problem[]): void {
  for (const { path, record } of ontology.records) {
    if (!isLive(record)) continue;
    const settles = record.attrs["settles"] !== undefined;
    const claim = textOf(record.attrs, "claim");
    if (record.kind === "proposal" && settles && textOf(record.attrs, "home")?.toLowerCase() === ONTOLOGY_REPOSITORY) {
      problems.push({ path, message: `The proposal settles a class of cloned code, so its home is the repository that gets the code, not ${ONTOLOGY_REPOSITORY}.` });
    }
    if (record.kind !== "finding" || (!settles && claim !== "one-home")) continue;
    if (claim !== "one-home" || !settles || record.attrs["result"] !== "refuted") {
      problems.push({ path, message: "A finding with the claim one-home has the result refuted and the attribute settles, and no other finding has settles. For a class with a home, add a proposal." });
    }
  }
}

/** This function examines the fact sets: each has a source, rows in order and the hash of its rows. */
function checkFactSets(ontology: Ontology, problems: Problem[]): void {
  for (const { path, record } of ontology.records) {
    if (record.kind === FACT_SET_KIND) for (const message of factSetProblems(record)) problems.push({ path, message });
  }
}

/**
 * This function examines the certificates of the results. The gate starts no run for a certificate, so a result with a
 * certificate has a check command. The repository of the code publishes the certificate.
 */
function checkCertificates(ontology: Ontology, problems: Problem[]): void {
  for (const { path, record } of ontology.records) {
    if (record.kind !== "result") continue;
    const url = textOf(record.attrs["certificate"], "url");
    if (url === undefined) continue;
    if (record.attrs["check"] === undefined) problems.push({ path, message: "The result has a certificate and no check command. The gate does not start the run, so the check command must examine the certificate." });
    const repository = textOf(record.attrs, "repository") ?? "";
    if (!url.toLowerCase().startsWith(`https://github.com/${repository}/releases/download/`.toLowerCase())) problems.push({ path, message: `The certificate is not a file of a release of ${repository}, the repository of the code.` });
  }
}

/**
 * This function checks the ontology, and gives each problem that it finds, in the order of the paths. No problem means
 * that the data is valid:
 *
 * - The grammar is valid: unique names, known parents and ends, keys of known parts and schemas that compile.
 * - Each record file agrees with `schema/record.schema.json`, and its attributes agree with the schema of its kind.
 * - The id of each record starts with its kind, its file is at the path of its id, and no two records have one id.
 * - Each relation has a relation kind that is not abstract, ends of the correct kinds, and correct qualifiers.
 * - No two live relations of a kind have the same key. For example, an area has at most one home.
 * - Each id of an envelope names a record, and each source is a record of kind source.
 * - The work of each proposal goes to a home of the map, and no other target has the same work.
 * - The parts of each split together have each check of the large target.
 * - Each target kind has an id with its proposer, a subject and a valid program.
 * - Each fact set has a source, rows in the order of their keys, and the hash of its rows.
 * - Each record that settles a class of cloned code names its home, or tells why the copies stay.
 * - Each repository of a space agrees with the rules of the space, and a vet covers each dependency on a less strict space.
 * - A result with a certificate has a check command, and its certificate is a release file of the repository of its code.
 */
export function checkOntology(ontology: Ontology): readonly Problem[] {
  const problems: Problem[] = [];
  const { grammar } = ontology;
  const validators = checkGrammar(ontology, problems);
  const idPattern = new RegExp(grammar.idPattern);
  const kinds = new Map<string, string>();
  const paths = new Map<string, string>();
  for (const { path, record } of ontology.records) {
    if (!validators.record(record)) {
      for (const message of errorTexts("record", validators.record.errors)) problems.push({ path, message });
      continue;
    }
    const earlier = paths.get(record.id);
    if (earlier !== undefined) problems.push({ path, message: `The id ${record.id} is also the id of ${earlier}.` });
    paths.set(record.id, path);
    kinds.set(record.id, record.kind);
  }
  for (const { path, record } of ontology.records) {
    if (paths.get(record.id) !== path) continue;
    if (!idPattern.test(record.id)) problems.push({ path, message: `The id ${record.id} does not agree with the id pattern.` });
    if (kindOfId(record.id) !== record.kind) problems.push({ path, message: `The id ${record.id} does not start with its kind ${record.kind} and a dot.` });
    else if (pathOfId(record.id) !== path) problems.push({ path, message: `The file of ${record.id} is not at ${pathOfId(record.id)}.` });
    const validate = validators.kinds.get(record.kind);
    if (kindOf(grammar, record.kind) === undefined) problems.push({ path, message: `The kind ${record.kind} is not a kind of the grammar.` });
    else if (validate !== undefined && !validate(record.attrs)) {
      for (const message of errorTexts("attrs", validate.errors)) problems.push({ path, message });
    }
    checkEnvelope(record.envelope, "envelope", path, kinds, grammar, problems);
    for (const [index, edge] of (record.edges ?? []).entries()) {
      const what = `edges/${String(index)} (${edge.type} ${edge.to})`;
      const relation = relationOf(grammar, edge.type);
      if (relation === undefined) {
        problems.push({ path, message: `${what}: ${edge.type} is not a relation kind of the grammar.` });
        continue;
      }
      if (relation.abstract === true) problems.push({ path, message: `${what}: the relation kind ${edge.type} is abstract.` });
      if (!isKindIn(grammar, record.kind, relation.from)) problems.push({ path, message: `${what}: a ${record.kind} cannot start a relation ${edge.type}.` });
      const to = kinds.get(edge.to);
      if (to === undefined) problems.push({ path, message: `${what}: ${edge.to} is not a record.` });
      else if (!isKindIn(grammar, to, relation.to)) problems.push({ path, message: `${what}: a relation ${edge.type} cannot end at a ${to}.` });
      const validate = validators.qualifiers.get(edge.type);
      if (validate === undefined && relation.qualifiers === undefined && Object.keys(edge.qualifiers ?? {}).length > 0) {
        problems.push({ path, message: `${what}: the relation kind ${edge.type} has no qualifiers.` });
      } else if (validate !== undefined && !validate(edge.qualifiers ?? {})) {
        for (const message of errorTexts(`${what} qualifiers`, validate.errors)) problems.push({ path, message });
      }
      checkEnvelope(edge.envelope, `${what} envelope`, path, kinds, grammar, problems);
    }
  }
  const facts = new Map<string, string>();
  for (const edge of edgesOf(ontology).filter(isLive)) {
    const relation = relationOf(grammar, edge.type);
    if (relation === undefined) continue;
    const fact = `${edge.type} ${keyOf(edge, relation.key ?? ["from", "to"])}`;
    const first = facts.get(fact);
    const path = paths.get(edge.from) ?? pathOfId(edge.from);
    if (first !== undefined) {
      const parts = (relation.key ?? ["from", "to"]).join(" and ");
      problems.push({ path, message: `The relation ${edge.type} to ${edge.to} has the same ${parts} as a relation ${edge.type} of ${first}. The two cannot both be true.` });
    }
    else facts.set(fact, edge.from);
  }
  checkScopes(ontology, problems);
  checkFormalNames(ontology, problems);
  checkCounts(ontology, problems);
  checkClosed(ontology, problems);
  checkProposals(ontology, problems);
  checkKinds(ontology, problems);
  checkFactSets(ontology, problems);
  checkSettles(ontology, problems);
  for (const { id, message } of spaceProblems(ontology)) problems.push({ path: paths.get(id) ?? pathOfId(id), message });
  checkCertificates(ontology, problems);
  return problems.sort((a, b) => (a.path === b.path ? 0 : a.path < b.path ? -1 : 1));
}
