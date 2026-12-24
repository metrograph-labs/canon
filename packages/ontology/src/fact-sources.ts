// The rows of the fact sets of canon. Each function reads plain data and gives rows: the clone classes of the
// duplication atlas, the exported functions with no property test, and the ranges of a statement with no result. A set
// has a row only for work that is open, so the work of a target removes its row.
import { arrayOf, readText, textOf } from "@mark1russell7/optional/read";
import { sha256Hex } from "@mark1russell7/rigor-generators";
import { listOf } from "@mark1russell7/text/english";
import { compareCodeUnits } from "@mark1russell7/text/order";
import { type Atlas, ATLAS_SOURCE_ID, ownRepositories, repositoryFinder } from "./atlas.ts";
import { CLONE_FLOOR, publicRepositoriesOf } from "./clones.ts";
import { FACT_KIND, type FactRow, type FactSetInput, factSetProblems, readFactRows } from "./fact-sets.ts";
import { isLive } from "./grammar.ts";
import { idPart, makeId, repositoryId } from "./ids.ts";
import { readScope, type Scope, SCOPE_MODULUS_LIMIT } from "./scope.ts";
import { PROPERTY_PACKAGES } from "./test-gates.ts";
import type { EntityRecord } from "./types.ts";

/** The name of the set of the clone classes. */
export const CLONE_FACTS = "clone-classes";

/** The name of the set of the exported functions that no property test names. */
export const EXPORT_FACTS = "exports-without-property";

/** The name of the set of the ranges of a statement that no result record settles. */
export const COMPUTATION_FACTS = "computation-ranges";

/** The title of the set of the clone classes. */
const CLONE_TITLE = "A class of cloned code of the duplication atlas with open work";

/** The kinds of the records that settle a class of cloned code with no home. */
export const SETTLING_KINDS: readonly string[] = ["proposal", "finding"];

/** The most places that the text of a row names. */
const PLACES_SHOWN = 6;

/** This function gives the text of a list of places: the first ones, and the count of the others. */
function placesText(places: readonly string[]): string {
  const rest = places.length - PLACES_SHOWN;
  return listOf(rest > 0 ? [...places.slice(0, PLACES_SHOWN), `${String(rest)} more`] : places);
}

/** This function gives each key one time: a key that comes again gets a number at its end. */
function uniqueRows(rows: readonly FactRow[]): FactRow[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const count = (seen.get(row.key) ?? 0) + 1;
    seen.set(row.key, count);
    return count === 1 ? row : { ...row, key: `${row.key}-${String(count)}` };
  });
}

/** This function gives one part of a key from a name, and `x` for a name with no letter and no digit of ASCII. */
function keyPart(name: string): string {
  return idPart(name) || "x";
}

/** This function gives the name `owner/name` of each repository of the records, by its id. */
function slugsOf(records: readonly EntityRecord[]): ReadonlyMap<string, string> {
  return new Map(records.filter((record) => record.kind === "repository").map((record) => [record.id, `${textOf(record.attrs, "owner") ?? ""}/${textOf(record.attrs, "name") ?? ""}`]));
}

/**
 * This function gives the key of each row of the clone classes that a live record settles. A proposal settles a class
 * with no home when it names the home of its code. A finding settles it when it tells why the copies stay.
 */
export function settledClones(records: readonly EntityRecord[]): ReadonlySet<string> {
  const start = `${FACT_KIND}.${CLONE_FACTS}.`;
  const named = records.filter((record) => SETTLING_KINDS.includes(record.kind) && isLive(record)).flatMap((record) => arrayOf(record.attrs, "settles", readText) ?? []);
  return new Set(named.filter((id) => id.startsWith(start)).map((id) => id.slice(start.length)));
}

/**
 * This function gives the rows of the clone classes with `floor` or more copied syntax nodes.
 *
 * - A class with an area gives one row for each repository that has a copy outside the home. Its pull request goes to
 *   that repository. A pair of a repository and an area with a candidate record or a relation `holds-copy` gives no
 *   row. The target query has a target for that pair.
 * - A class with no area and copies in two or more repositories gives one row. Its work is the choice of a home. A
 *   class that a proposal or a finding of `records` settles gives no row.
 */
export function cloneFacts(atlas: Atlas, records: readonly EntityRecord[], floor: number = CLONE_FLOOR): readonly FactRow[] {
  const find = repositoryFinder(atlas, publicRepositoriesOf(records));
  const slugs = slugsOf(records);
  const areas = new Map(records.filter((record) => record.kind === "area").map((record) => [record.id, textOf(record.attrs, "title") ?? record.id]));
  const own = ownRepositories(records);
  const homes = new Map<string, string>();
  const known = new Set<string>();
  for (const record of records) {
    for (const edge of record.edges ?? []) {
      if (edge.type === "home-of") homes.set(edge.to, record.id);
      if (edge.type === "holds-copy") known.add(`${record.id} ${edge.to}`);
    }
    if (record.kind !== "candidate") continue;
    const about = (record.edges ?? []).filter((edge) => edge.type === "about").map((edge) => edge.to);
    for (const repository of about.filter((id) => slugs.has(id))) for (const area of about.filter((id) => areas.has(id))) known.add(`${repository} ${area}`);
  }
  const rows: FactRow[] = [];
  for (const found of atlas.classes) {
    const places = new Map<string, { readonly repository: string; readonly text: string; readonly name: string; readonly order: string }>();
    for (const copy of found.members) {
      const place = find(copy.repo);
      if ("why" in place) continue;
      const repository = repositoryId(place.repository.owner, place.repository.name);
      const order = `${repository}\n${copy.file}\n${String(copy.line).padStart(9, "0")}`;
      const name = copy.name === "<anonymous>" ? "a function with no name" : `\`${copy.name}\``;
      places.set(`${order}\n${copy.name}`, { repository, name: copy.name, order, text: `${name} at \`${copy.file}:${String(copy.line)}\` of ${slugs.get(repository) ?? repository}` });
    }
    const members = [...places.values()].sort((a, b) => compareCodeUnits(a.order, b.order));
    const first = members[0];
    const copied = found.nodes * (members.length - 1);
    if (first === undefined || copied < floor) continue;
    const named = members.find((member) => member.name !== "<anonymous>");
    const name = named?.name ?? "a function with no name";
    // The line of a function changes often, so the hash of the key reads the file and the name only.
    const key = `${keyPart(name)}-${sha256Hex(`${first.repository}\n${first.order.split("\n")[1] ?? ""}\n${first.name}`).slice(0, 8)}`;
    const common = { name, nodes: found.nodes, copies: members.length, places: placesText(members.map((member) => member.text)) };
    if (found.areas.length === 0) {
      const repositories = [...new Set(members.map((member) => member.repository))];
      if (repositories.length > 1) rows.push({ key: `no-home.${key}`, facts: { ...common, homed: false, repositories: listOf(repositories.map((id) => slugs.get(id) ?? id)) } });
      continue;
    }
    const area = found.areas.map((name) => makeId("area", name)).find((id) => homes.has(id));
    if (area === undefined) continue;
    for (const repository of [...new Set(members.map((member) => member.repository))]) {
      if (own.get(area)?.has(repository) === true || known.has(`${repository} ${area}`)) continue;
      const copies = members.filter((member) => member.repository === repository);
      rows.push({
        key: `homed.${key}.${repository.slice("repository.".length)}`,
        facts: { ...common, homed: true, area, areaTitle: areas.get(area) ?? area, home: slugs.get(homes.get(area) ?? "") ?? "", repository: slugs.get(repository) ?? "", places: placesText(copies.map((member) => member.text)) },
      });
    }
  }
  const settled = settledClones(records);
  // The keys are unique before the filter, so a settled row does not change the key of another row.
  return uniqueRows(rows).filter((row) => !settled.has(row.key));
}

/**
 * This function gives the fact set of the clone classes with no row that a proposal or a finding of `records` settles.
 * It reads no atlas, so the set keeps the time of the last read. The text is the reason when the rows are not valid.
 */
export function unsettledCloneSet(set: EntityRecord, records: readonly EntityRecord[]): FactSetInput | string {
  const [problem] = factSetProblems(set);
  if (problem !== undefined) return problem;
  const rows = readFactRows(set);
  if (typeof rows === "string") return rows;
  const settled = settledClones(records);
  return { name: CLONE_FACTS, title: CLONE_TITLE, sources: [ATLAS_SOURCE_ID], rows: rows.filter((row) => !settled.has(row.key)), observedAt: set.envelope?.observed_at };
}

/** This function gives the fact set of the clone classes. */
export function cloneFactSet(atlas: Atlas, records: readonly EntityRecord[], observedAt?: string): FactSetInput {
  return { name: CLONE_FACTS, title: CLONE_TITLE, sources: [ATLAS_SOURCE_ID], rows: cloneFacts(atlas, records), observedAt };
}

/** The source of the exported functions: the clones of the home repositories. */
export const EXPORT_SOURCE: EntityRecord = {
  id: "source.home-clones",
  kind: "source",
  attrs: { title: "The API reports and the test files of a clone of each home repository", url: "https://docs.github.com/en/repositories/creating-and-managing-repositories/cloning-a-repository" },
};

/** The globs of the files of a repository that `exportFacts` reads: the API reports and the test files. */
export const EXPORT_FILES: readonly string[] = ["**/public-api.txt", "**/*.{test,spec,prop,property}.{ts,tsx,mts,cts,js,mjs}", "**/test/**/*.{ts,tsx,mts,cts,js,mjs}"];

/** An exported function of an API report. */
export interface ExportedFunction {
  readonly name: string;
  readonly package: string;
  /** The import path of the first entry with the name. */
  readonly entry: string;
}

/** This function reads the exported functions of an API report of `@mark1russell7/api-report`. A text of another form gives none. */
export function exportedFunctions(report: string): readonly ExportedFunction[] {
  const own = /^# The public API of (\S+)$/mu.exec(report)?.[1];
  if (own === undefined) return [];
  const functions = new Set([...report.matchAll(/^(?:export )?declare function ([A-Za-z_$][\w$]*)[(<]/gmu)].map((match) => match[1] ?? ""));
  const entries = new Map<string, string>();
  let entry: string | undefined;
  for (const line of report.split(/\r?\n/u)) {
    if (line.startsWith("## ")) entry = /^## \.(\S*) \(.*\): names$/u.exec(line)?.[1];
    const name = entry === undefined ? undefined : /^([A-Za-z_$][\w$]*): /u.exec(line)?.[1];
    if (name !== undefined && entry !== undefined && functions.has(name) && !entries.has(name)) entries.set(name, `${own}${entry}`);
  }
  return [...entries].map(([name, path]) => ({ name, package: own, entry: path }));
}

/** This function tells if the text of a test file imports a package of property tests. */
function hasProperties(text: string): boolean {
  return PROPERTY_PACKAGES.some((name) => [`"${name}"`, `'${name}'`, `"${name}/`, `'${name}/`].some((quoted) => text.includes(quoted)));
}

/**
 * This function gives a row for each exported function of a repository that no property test names. `files` has the text
 * of each file by its path. A test file with an import of a property package holds each function that it names. So the
 * read can miss a function that a property test names and does not call.
 */
export function exportFacts(repository: string, files: ReadonlyMap<string, string>): readonly FactRow[] {
  const held = new Set<string>();
  const found: ExportedFunction[] = [];
  for (const [path, text] of files) {
    if (path.endsWith("public-api.txt")) found.push(...exportedFunctions(text));
    else if (hasProperties(text)) for (const match of text.matchAll(/[A-Za-z_$][\w$]*/gu)) held.add(match[0]);
  }
  const rows = found
    .filter(({ name }) => !held.has(name))
    .sort((a, b) => compareCodeUnits(a.entry, b.entry) || compareCodeUnits(a.name, b.name))
    .map(({ name, package: own, entry }) => ({ key: `${keyPart(own)}.${keyPart(name)}`, facts: { name, package: own, entry, repository } }));
  return uniqueRows(rows);
}

/**
 * This function gives the fact set of the exported functions. `reads` has the rows of each repository that the read
 * found. A repository of `earlier` with no read keeps its rows, so a failed clone closes no target.
 */
export function exportFactSet(reads: ReadonlyMap<string, readonly FactRow[]>, earlier: readonly FactRow[], observedAt?: string): FactSetInput {
  const kept = earlier.filter((row) => !reads.has(String(row.facts["repository"])));
  const byKey = new Map([...kept, ...[...reads.values()].flat()].map((row) => [row.key, row]));
  return { name: EXPORT_FACTS, title: "An exported function of a home that no property test names", sources: [EXPORT_SOURCE.id], rows: [...byKey.values()], observedAt };
}

/** The ranges of a statement about each integer of one variable. */
export interface ComputationPlan {
  /** The id of the problem. */
  readonly problem: string;
  readonly variable: string;
  /** The first value that the plan asks for. */
  readonly from: number;
  /** The last value that the plan asks for. */
  readonly to: number;
  /** The count of values of one range. The ends of the ranges are multiples of the step. */
  readonly step: number;
}

/**
 * The plans of the computations. Each statement is about each integer of its variable, so each range has a result of
 * its own. A range is one run of the verify gate. A plan grows with a larger value of `to`.
 */
export const COMPUTATION_PLANS: readonly ComputationPlan[] = [
  { problem: "problem.formal-conjectures.erdos-problems-242.erdos-242", variable: "n", from: 3, to: 500_000_000, step: 10_000_000 },
  { problem: "problem.formal-conjectures.wikipedia-sierpinski-egyptian-fraction-conjecture.sierpinski-egyptian-fraction-conjecture", variable: "n", from: 2, to: 500_000_000, step: 10_000_000 },
  { problem: "problem.formal-conjectures.oeis-157237.conjecture", variable: "n", from: 31, to: 500_000_000, step: 10_000_000 },
  { problem: "problem.formal-conjectures.oeis-34693.exists-k-stronger", variable: "n", from: 1, to: 500_000_000, step: 10_000_000 },
  { problem: "problem.formal-conjectures.oeis-69923.conjecture", variable: "n", from: 251, to: 2_000, step: 50 },
  { problem: "problem.formal-conjectures.wikipedia-pollocks-conjecture.pollock-tetrahedral-salzer-levine", variable: "n", from: 343_868, to: 1_000_000_000, step: 20_000_000 },
  { problem: "problem.formal-conjectures.wikipedia-grimm.grimm-conjecture", variable: "n", from: 4, to: 500_000_000, step: 10_000_000 },
];

/** This function gives the ranges of a plan: the first from its first value to a multiple of the step, then one for each step. */
export function rangesOf(plan: Pick<ComputationPlan, "from" | "to" | "step">): readonly { readonly from: number; readonly to: number }[] {
  const ranges: { from: number; to: number }[] = [];
  for (let from = plan.from; from <= plan.to; from = (ranges.at(-1)?.to ?? plan.to) + 1) ranges.push({ from, to: Math.min(plan.to, Math.ceil(from / plan.step) * plan.step) });
  return ranges;
}

/** This function gives the greatest common divisor of two positive integers. */
function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/**
 * This function tells if the scopes together have each integer from `from` to `to`. A scope counts only when it has the
 * full range in its classes. It gives `false` when the common modulus is larger than `SCOPE_MODULUS_LIMIT`, so an open
 * range stays open.
 */
export function isCovered(scopes: readonly Scope[], variable: string, from: number, to: number): boolean {
  const full = scopes.filter((scope) => scope.variable === variable && scope.from <= BigInt(from) && (scope.to === undefined || scope.to >= BigInt(to)));
  const modulus = full.reduce((all, scope) => (all / gcd(all, scope.modulus)) * scope.modulus, 1);
  if (full.length === 0 || modulus > SCOPE_MODULUS_LIMIT) return false;
  const classes = full.map((scope) => ({ modulus: scope.modulus, residues: new Set(scope.residues) }));
  for (let residue = 0; residue < modulus; residue += 1) if (!classes.some((scope) => scope.residues.has(residue % scope.modulus))) return false;
  return true;
}

/**
 * This function gives a row for each range of the plans that the results do not settle. The statement of its problem is
 * open. A disproved or solved problem gives no row.
 */
export function computationFacts(records: readonly EntityRecord[], plans: readonly ComputationPlan[] = COMPUTATION_PLANS): readonly FactRow[] {
  const byId = new Map(records.map((record) => [record.id, record]));
  const scopes = new Map<string, Scope[]>();
  for (const record of records) {
    if (record.kind !== "result" || !isLive(record)) continue;
    const scope = readScope(record.attrs["scope"]);
    if (typeof scope === "string") continue;
    for (const edge of record.edges ?? []) if (edge.type === "about") scopes.set(edge.to, [...(scopes.get(edge.to) ?? []), scope]);
  }
  return plans.flatMap((plan) => {
    const problem = byId.get(plan.problem);
    if (problem === undefined || !isLive(problem) || problem.attrs["status"] !== "open") return [];
    return rangesOf(plan)
      .filter(({ from, to }) => !isCovered(scopes.get(plan.problem) ?? [], plan.variable, from, to))
      .map(({ from, to }) => ({
        key: `${plan.problem.split(".").slice(2).join(".")}.${plan.variable}-${String(from)}-${String(to)}`,
        facts: {
          problem: plan.problem,
          title: textOf(problem.attrs, "title") ?? plan.problem,
          statement: textOf(problem.attrs, "statement") ?? "",
          variable: plan.variable,
          from: String(from),
          to: String(to),
          range: `${plan.variable} from ${from.toLocaleString("en-US")} to ${to.toLocaleString("en-US")}`,
        },
      }));
  });
}

/** This function gives the fact set of the ranges with no result. */
export function computationFactSet(records: readonly EntityRecord[], observedAt?: string): FactSetInput {
  return { name: COMPUTATION_FACTS, title: "A range of an open statement that no result record settles", sources: ["source.formal-conjectures"], rows: computationFacts(records), observedAt };
}

/** This function gives the home repositories of the records that exist, as `owner/name`, in order. */
export function homeSlugsOf(records: readonly EntityRecord[]): readonly string[] {
  const slugs = slugsOf(records);
  return records
    .filter((record) => record.kind === "repository" && record.attrs["exists"] === true && (record.edges ?? []).some((edge) => edge.type === "home-of"))
    .map((record) => slugs.get(record.id) ?? "")
    .sort(compareCodeUnits);
}
