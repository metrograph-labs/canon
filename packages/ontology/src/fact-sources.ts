// The rows of the fact sets of canon. Each function reads plain data and gives rows: the clone classes of the
// duplication atlas, the exported functions with no property test, and the ranges of a statement with no result. A set
// has a row only for work that is open, so the work of a target removes its row.
import { stronglyConnectedComponents } from "@mark1russell7/collections/graph";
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
 * with no home when it names the home of its code. A finding settles a class when it tells why the copies stay.
 */
export function settledClones(records: readonly EntityRecord[]): ReadonlySet<string> {
  const start = `${FACT_KIND}.${CLONE_FACTS}.`;
  const named = records.filter((record) => SETTLING_KINDS.includes(record.kind) && isLive(record)).flatMap((record) => arrayOf(record.attrs, "settles", readText) ?? []);
  return new Set(named.filter((id) => id.startsWith(start)).map((id) => id.slice(start.length)));
}

/** A copy of a repository that a live record of kind `function` names. */
interface KnownCopy {
  readonly repository: string;
  readonly area: string;
  /** The folders of the name of the record. The record covers each function of these folders. */
  readonly folders: readonly string[];
  /** The files of the name and the summary of the record. The record covers a function of these files that its name has. */
  readonly files: ReadonlySet<string>;
  readonly functions: ReadonlySet<string>;
}

/** A path with one slash or more in the text of a record. */
const PATH = /[\w@.-]+(?:\/[\w@.-]*\w)+/gu;

/** This function tells if the last part of a path has an extension. */
function isFilePath(path: string): boolean {
  return /\.\w+$/u.test(path);
}

/** This function gives the known copies of the records: each live function that is part of a repository and holds a copy of an area. */
function knownCopiesOf(records: readonly EntityRecord[]): readonly KnownCopy[] {
  return records
    .filter((record) => record.kind === "function" && isLive(record))
    .flatMap((record) => {
      const to = (type: string): readonly string[] => (record.edges ?? []).filter((edge) => edge.type === type).map((edge) => edge.to);
      const name = textOf(record.attrs, "name") ?? "";
      const inName = name.match(PATH) ?? [];
      const files = new Set([...inName, ...((textOf(record.attrs, "summary") ?? "").match(PATH) ?? [])].filter(isFilePath));
      const functions = new Set(name.replace(PATH, " ").match(/[A-Za-z_$][\w$]*/gu) ?? []);
      return to("part-of").flatMap((repository) => to("holds-copy").map((area) => ({ repository, area, folders: inName.filter((path) => !isFilePath(path)), files, functions })));
    });
}

/** A copy of a class: a function at a place of a repository. */
interface ClonePlace {
  readonly repository: string;
  readonly slug: string;
  readonly file: string;
  readonly name: string;
  readonly order: string;
  readonly text: string;
}

/** The least count of repositories that shows a folder as a unit. Two repositories can both have `src/index.ts` by chance. */
const FOLDER_REPOSITORIES = 3;

/** A class with no home, before the join of the classes that move together. */
interface HomelessClass {
  readonly row: FactRow;
  readonly nodes: number;
  readonly names: readonly string[];
  readonly places: readonly ClonePlace[];
}

/** This function gives the folder and the last name of a file path. */
function pathParts(file: string): readonly [folder: string, base: string] {
  const end = file.lastIndexOf("/");
  return [file.slice(0, Math.max(end, 0)), file.slice(end + 1)];
}

/**
 * This function gives the links of a class. Two classes with one equal link move together. A link is a pair of files in
 * two repositories. A class can also have a link of its folders, because a person copies some files as a unit. For that
 * link, all copies have the same file name, and they are in three or more repositories.
 */
function linksOf(places: readonly ClonePlace[]): readonly string[] {
  const files = places.flatMap((a, index) =>
    places.slice(index + 1).flatMap((b) => (a.repository === b.repository ? [] : [["file", a.repository, a.file, b.repository, b.file].join("\n")])),
  );
  const oneName = new Set(places.map((place) => pathParts(place.file)[1])).size === 1;
  if (!oneName || new Set(places.map((place) => place.repository)).size < FOLDER_REPOSITORIES) return files;
  const folders = new Set(places.map((place) => `${place.repository}\n${pathParts(place.file)[0]}`));
  return [...files, ["folder", ...[...folders].sort(compareCodeUnits)].join("\n")];
}

/**
 * This function gives the links of a class with all copies in one repository: each pair of its files, and the name of its
 * function. Two classes with one name are variants of one function, so one change of the repository settles the two.
 */
function innerLinksOf(places: readonly ClonePlace[]): readonly string[] {
  const files = [...new Set(places.map((place) => `${place.repository}\n${place.file}`))].sort(compareCodeUnits);
  return [...files.flatMap((a, index) => files.slice(index + 1).map((b) => ["file", a, b].join("\n"))), ...places.slice(0, 1).map((place) => ["name", place.repository, place.name].join("\n"))];
}

/**
 * This function joins the classes that move together: classes with one equal link are in one group. The units are in
 * the order of their last class. Each class of a link joins the class before it with that link, in the two directions.
 * So the count of the joins is the count of the links, also for a file with thousands of classes.
 */
function unitsOf(classes: readonly HomelessClass[], linksOfPlaces: (places: readonly ClonePlace[]) => readonly string[]): readonly (readonly HomelessClass[])[] {
  const joins = classes.map((): number[] => []);
  const lastOf = new Map<string, number>();
  for (const [index, found] of classes.entries()) {
    for (const link of new Set(linksOfPlaces(found.places))) {
      const before = lastOf.get(link);
      lastOf.set(link, index);
      if (before === undefined) continue;
      joins[before]?.push(index);
      joins[index]?.push(before);
    }
  }
  return stronglyConnectedComponents(classes.keys(), (index) => joins[index] ?? [])
    .sort((a, b) => (a.at(-1) ?? 0) - (b.at(-1) ?? 0))
    .map((unit) => unit.flatMap((index) => classes[index] ?? []).sort((a, b) => compareCodeUnits(a.row.key, b.row.key)));
}

/** This function gives the facts of the work of a unit. A unit of one repository has that repository as its home. */
function workOf(places: readonly ClonePlace[]): FactRow["facts"] {
  const slugs = [...new Set(places.map((place) => place.slug))].sort(compareCodeUnits);
  const [only = ""] = slugs;
  return slugs.length === 1 ? { homed: true, home: only, repository: only } : { homed: false, repositories: listOf(slugs) };
}

/** This function gives the row of a unit. A unit of one class has the row of the class. The key is the first key of its classes. */
function unitRow(unit: readonly HomelessClass[]): readonly FactRow[] {
  const [first, second] = unit;
  if (first === undefined) return [];
  if (second === undefined) return [first.row];
  const places = unit.flatMap((found) => found.places);
  const sorted = (values: readonly string[]): readonly string[] => [...new Set(values)].sort(compareCodeUnits);
  const files = new Map(places.map((place) => [`${place.repository}\n${place.file}`, `\`${place.file}\` of ${place.slug}`]));
  return [
    {
      key: first.row.key,
      facts: {
        name: placesText(sorted(unit.flatMap((found) => found.names))),
        nodes: unit.reduce((sum, found) => sum + found.nodes, 0),
        copies: places.length,
        places: placesText([...files].sort(([a], [b]) => compareCodeUnits(a, b)).map(([, text]) => text)),
        ...workOf(places),
      },
    },
  ];
}

/**
 * This function gives the rows of the clone classes with `floor` or more copied syntax nodes.
 *
 * - A class with a home gives one row for each repository that has a copy outside the home. Its pull request goes to
 *   that repository. The class has a home when the atlas finds its area. It also has one when a live record of kind
 *   `function` names the function of a copy. A record that names only the folder of a copy gives a home when the home
 *   has the function too.
 * - A copy that such a record names gives no row, because the target query has a target for it. A pair of a repository
 *   and an area with a candidate record or a relation `holds-copy` also gives no row.
 * - A class with no home and copies in two or more repositories gives one row. Its work is the choice of a home. Classes
 *   of files that move together give one row, because they need one decision. A class in which no function has a name
 *   gives no row, because it is a part of another function.
 * - A class with no home and all copies in one repository gives one row when each copy has the same function name. Its
 *   work is one function in that repository, so `home` and `repository` are equal. Copies with different names often
 *   have only the same shape, for example two declarations of a table, and they give no row.
 * - A proposal or a finding of `records` that settles a class removes the full row of that class, because the row is one
 *   decision.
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
  const copies = knownCopiesOf(records);
  const namesFunction = (copy: KnownCopy, place: ClonePlace): boolean => copy.files.has(place.file) && copy.functions.has(place.name);
  // A copy of one area can be in a folder that is a known copy of another area. The record tells nothing about it.
  const knownCopyOf = (place: ClonePlace, classAreas: readonly string[]): KnownCopy | undefined => {
    const near = copies.filter((copy) => copy.repository === place.repository && (classAreas.length === 0 || classAreas.includes(copy.area)));
    return near.find((copy) => namesFunction(copy, place)) ?? near.find((copy) => copy.folders.some((folder) => place.file.startsWith(`${folder}/`)));
  };
  const rows: FactRow[] = [];
  const homeless: HomelessClass[] = [];
  const inner: HomelessClass[] = [];
  for (const found of atlas.classes) {
    const places = new Map<string, ClonePlace>();
    for (const copy of found.members) {
      const place = find(copy.repo);
      if ("why" in place) continue;
      const repository = repositoryId(place.repository.owner, place.repository.name);
      const slug = slugs.get(repository) ?? repository;
      const order = `${repository}\n${copy.file}\n${String(copy.line).padStart(9, "0")}`;
      const name = copy.name === "<anonymous>" ? "a function with no name" : `\`${copy.name}\``;
      places.set(`${order}\n${copy.name}`, { repository, slug, file: copy.file, name: copy.name, order, text: `${name} at \`${copy.file}:${String(copy.line)}\` of ${slug}` });
    }
    const members = [...places.values()].sort((a, b) => compareCodeUnits(a.order, b.order));
    const first = members[0];
    const copied = found.nodes * (members.length - 1);
    if (first === undefined || copied < floor) continue;
    const named = members.find((member) => member.name !== "<anonymous>");
    const name = named?.name ?? "a function with no name";
    // The line of a function changes often, so the hash of the key reads the file and the name only.
    const key = `${keyPart(name)}-${sha256Hex(`${first.repository}\n${first.file}\n${first.name}`).slice(0, 8)}`;
    const common = { name, nodes: found.nodes, copies: members.length, places: placesText(members.map((member) => member.text)) };
    const classAreas = found.areas.map((id) => makeId("area", id));
    const recorded = new Map<ClonePlace, KnownCopy>();
    for (const member of members) {
      const copy = knownCopyOf(member, classAreas);
      if (copy !== undefined) recorded.set(member, copy);
    }
    // A folder can have code that its home does not have. So the record of a folder names the home of a class only when
    // the home has a copy too. A record that names the function needs no such copy.
    const recordAreas = [...recorded]
      .filter(([member, copy]) => namesFunction(copy, member) || members.some((other) => own.get(copy.area)?.has(other.repository) === true))
      .map(([, copy]) => copy.area);
    const area = (classAreas.length === 0 ? recordAreas : classAreas).find((id) => homes.has(id));
    if (area === undefined) {
      const repositories = [...new Set(members.map((member) => member.repository))];
      if (found.areas.length > 0 || named === undefined || recorded.size === members.length) continue;
      const names = [...new Set(members.map((member) => member.name))];
      const alike = { nodes: found.nodes, names: names.filter((one) => one !== "<anonymous>"), places: members };
      if (repositories.length > 1) {
        homeless.push({ ...alike, row: { key: `no-home.${key}`, facts: { ...common, homed: false, repositories: listOf(repositories.map((id) => slugs.get(id) ?? id)) } } });
      } else if (names.length === 1 && new Set(members.map((member) => member.file)).size > 1) {
        inner.push({ ...alike, row: { key: `one-repository.${key}`, facts: { ...common, ...workOf(members) } } });
      }
      continue;
    }
    for (const repository of [...new Set(members.map((member) => member.repository))]) {
      if (own.get(area)?.has(repository) === true || known.has(`${repository} ${area}`)) continue;
      const open = members.filter((member) => member.repository === repository && !recorded.has(member));
      if (open.length === 0) continue;
      rows.push({
        key: `homed.${key}.${repository.slice("repository.".length)}`,
        facts: { ...common, homed: true, area, areaTitle: areas.get(area) ?? area, home: slugs.get(homes.get(area) ?? "") ?? "", repository: slugs.get(repository) ?? "", places: placesText(open.map((member) => member.text)) },
      });
    }
  }
  const settled = settledClones(records);
  // The keys are unique before the join, so a settled row does not change the key of another row.
  const unique = uniqueRows([...rows, ...homeless.map((found) => found.row)]);
  const alone = homeless.map((found, index) => ({ ...found, row: unique[rows.length + index] ?? found.row }));
  return [
    ...unique.slice(0, rows.length),
    ...unitsOf(alone, linksOf).filter((unit) => !unit.some((found) => settled.has(found.row.key))).flatMap(unitRow),
    ...uniqueRows(unitsOf(inner, innerLinksOf).filter((unit) => !unit.some((found) => settled.has(found.row.key))).flatMap(unitRow)),
  ];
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

/**
 * This function gives the index after the bracket that closes the bracket at `start`, or -1. The `>` of an arrow closes
 * nothing. A bracket in a string type, for example `"("`, does not count.
 */
function closeOf(type: string, start: number): number {
  const text = type.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/gu, (literal) => " ".repeat(literal.length));
  let depth = 0;
  for (let at = start; at < text.length; at++) {
    const letter = text.charAt(at);
    if ("([{<".includes(letter)) depth++;
    else if (")]}".includes(letter) || (letter === ">" && text.charAt(at - 1) !== "=")) depth--;
    if (depth === 0) return at + 1;
  }
  return -1;
}

/** This function tells if a type is a function type, for example `<T>(a: T) => T`. An object, an array or a union of functions is not. */
function isFunctionType(type: string): boolean {
  let at = type.search(/\S/u);
  if (type.charAt(at) === "<") {
    at = closeOf(type, at);
    if (at < 0) return false;
    at += type.slice(at).search(/\S|$/u);
  }
  if (type.charAt(at) !== "(") return false;
  const end = closeOf(type, at);
  return end > 0 && /^\s*=>/u.test(type.slice(end));
}

/** This function tells if a declaration of an API report is a function: `declare function`, or a constant with a function type. */
function isFunctionDeclaration(text: string): boolean {
  // An interface or a namespace with the same name can come before the function in one part
  if (/^(?:export )?declare function [\w$]+[(<]/mu.test(text)) return true;
  const constant = /^(?:export )?declare const [\w$]+: /u.exec(text)?.[0];
  return constant !== undefined && isFunctionType(text.slice(constant.length));
}

/**
 * This function reads the exported functions of an API report of `@mark1russell7/api-report`. A text of another form gives none.
 *
 * A name of the report points to the title of its declaration. So the function also finds a name that is not the name of
 * the declaration. The report has no declaration of a name from another package, and that name gives no function. The
 * name `default` gives none, because a test gives it another name.
 */
export function exportedFunctions(report: string): readonly ExportedFunction[] {
  const own = /^# The public API of (\S+)$/mu.exec(report)?.[1];
  if (own === undefined) return [];
  const functions = new Set<string>();
  for (const part of report.split(/^### /mu).slice(1)) {
    const end = part.indexOf("\n");
    if (end > 0 && isFunctionDeclaration(part.slice(end).split(/^## /mu, 1).join("").trim())) functions.add(part.slice(0, end).trim());
  }
  const entries = new Map<string, string>();
  let entry: string | undefined;
  for (const line of report.split(/\r?\n/u)) {
    if (line.startsWith("## ")) entry = /^## \.(\S*) \(.*\): names$/u.exec(line)?.[1];
    const [, name, target] = (entry === undefined ? undefined : /^([A-Za-z_$][\w$]*): (.+)$/u.exec(line)) ?? [];
    if (name !== undefined && name !== "default" && target !== undefined && functions.has(target) && !entries.has(name)) entries.set(name, `${own}${entry ?? ""}`);
  }
  return [...entries].map(([name, path]) => ({ name, package: own, entry: path }));
}

/** This function tells if the text of a test file imports a package of property tests. */
function hasProperties(text: string): boolean {
  return PROPERTY_PACKAGES.some((name) => [`"${name}"`, `'${name}'`, `"${name}/`, `'${name}/`].some((quoted) => text.includes(quoted)));
}

/**
 * This function gives a row for each exported function of a repository that no property test names. `paths` has the path
 * of each file, and `read` gives the text of one file. A test file with an import of a property package holds each
 * function that it names. So the read can miss a function that a property test names and does not call.
 *
 * The function reads the reports first and then the tests, one file at a time. It keeps no text, so the memory is
 * that of the largest file and of the rows, and not that of the repository.
 */
export function exportFacts(repository: string, paths: readonly string[], read: (path: string) => string): readonly FactRow[] {
  const isReport = (path: string): boolean => path.endsWith("public-api.txt");
  const found = paths.filter(isReport).flatMap((path) => exportedFunctions(read(path)));
  const open = new Set(found.map(({ name }) => name));
  for (const path of paths) {
    if (isReport(path)) continue;
    const text = read(path);
    if (hasProperties(text)) for (const match of text.matchAll(/[A-Za-z_$][\w$]*/gu)) open.delete(match[0]);
  }
  const rows = found
    .filter(({ name }) => open.has(name))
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
  /** The largest public check of the statement: each value to `to` is known, and `source` is the URL that tells it. */
  readonly known: { readonly to: number; readonly source: string };
}

/**
 * The plans of the computations. Each statement is about each integer of its variable, so each range has a result of
 * its own. A range is one run of the verify gate. A plan grows with a larger value of `to`.
 *
 * A plan starts after the largest public check of its statement. For a new public check, change `known`, and the ranges
 * below it go. These statements have no plan, and `docs/KIND-REVIEWS.md` has their sources:
 *
 * - Erdős and Straus, and Sierpiński: the public checks go to 10^18 and more, past the exact integers of a number.
 * - `oeis-69923`: a public table goes to 5,000, and no home has a program that proves a prime of that size.
 * - `oeis-157237`: the statement is false.
 */
export const COMPUTATION_PLANS: readonly ComputationPlan[] = [
  { problem: "problem.formal-conjectures.oeis-34693.exists-k-stronger", variable: "n", from: 1_000_000_001, to: 1_500_000_000, step: 10_000_000, known: { to: 1_000_000_000, source: "https://oeis.org/A034693" } },
  {
    problem: "problem.formal-conjectures.wikipedia-pollocks-conjecture.pollock-tetrahedral-salzer-levine",
    variable: "n",
    from: 40_000_000_001,
    to: 41_000_000_000,
    step: 20_000_000,
    known: { to: 40_000_000_000, source: "https://www.ams.org/journals/mcom/1997-66-218/S0025-5718-97-00818-1/S0025-5718-97-00818-1.pdf" },
  },
  {
    problem: "problem.formal-conjectures.wikipedia-grimm.grimm-conjecture",
    variable: "n",
    from: 1_000_000_000_000_001,
    to: 1_000_000_500_000_000,
    step: 10_000_000,
    known: { to: 1_000_000_000_000_000, source: "https://zenodo.org/records/24700137" },
  },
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
 * open. A disproved or solved problem gives no row. A value of a public check gives no work, so the first range starts
 * after the check. Each row names the check and its source.
 */
export function computationFacts(records: readonly EntityRecord[], plans: readonly ComputationPlan[] = COMPUTATION_PLANS): readonly FactRow[] {
  const byId = new Map(records.map((record) => [record.id, record]));
  const scopes = new Map<string, Scope[]>();
  for (const record of records) {
    if (record.kind !== "result" || !isLive(record)) continue;
    const scope = readScope(record.attrs["scope"]);
    if (typeof scope === "string") continue;
    for (const edge of record.edges ?? []) {
      if (edge.type !== "about") continue;
      const settled = scopes.get(edge.to);
      if (settled === undefined) scopes.set(edge.to, [scope]);
      else settled.push(scope);
    }
  }
  return plans.flatMap((plan) => {
    const problem = byId.get(plan.problem);
    if (problem === undefined || !isLive(problem) || problem.attrs["status"] !== "open") return [];
    const from = Math.max(plan.from, plan.known.to + 1);
    return rangesOf({ ...plan, from })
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
          known: `${plan.variable} to ${plan.known.to.toLocaleString("en-US")}`,
          knownSource: plan.known.source,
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
