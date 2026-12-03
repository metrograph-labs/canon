// The ids of the records and the paths of their files.
import { formatPurl } from "@mark1russell7/package-id";

/** The folder of the record files, relative to the root of the repository. */
export const ONTOLOGY_FOLDER = "ontology";

/** The file of the grammar, relative to the root of the repository. */
export const GRAMMAR_FILE = "schema/grammar.json";

/** The file of the JSON Schema of one record file, relative to the root of the repository. */
export const RECORD_SCHEMA_FILE = "schema/record.schema.json";

/**
 * This function gives one part of an id from a name. The part is in lower case. A hyphen goes before each upper-case
 * letter that follows a lower-case letter or a digit. One hyphen replaces each run of other characters. For example,
 * `greatCircleKm` gives `great-circle-km`, and `@mark1russell7/text` gives `mark1russell7-text`.
 */
export function idPart(name: string): string {
  const words = name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
  return words.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** This function gives an id from a kind and the parts of a name. Each part goes through `idPart`. */
export function makeId(kind: string, ...parts: readonly string[]): string {
  return [kind, ...parts.map(idPart)].join(".");
}

/** This function gives the kind at the start of an id: the text before the first dot. */
export function kindOfId(id: string): string {
  const dot = id.indexOf(".");
  return dot < 0 ? id : id.slice(0, dot);
}

/**
 * This function gives the path of the file of a record, relative to the root of the repository. The path is the folder
 * of its kind, then the rest of the id. For example, `area.statistics` is in `ontology/area/statistics.json`.
 */
export function pathOfId(id: string): string {
  const kind = kindOfId(id);
  return `${ONTOLOGY_FOLDER}/${kind}/${id.slice(kind.length + 1)}.json`;
}

/** This function gives the id of the repository `owner/name`. */
export function repositoryId(owner: string, name: string): string {
  return makeId("repository", owner, name);
}

/** This function gives the id of the npm package `name`. A scoped name gives the scope and the name as two parts. */
export function npmPackageId(name: string): string {
  const scoped = /^@([^/]+)\/(.+)$/.exec(name);
  return scoped === null ? makeId("package", "npm", name) : makeId("package", "npm", scoped[1] ?? "", scoped[2] ?? "");
}

/** This function gives the package URL of the npm package `name`, as the purl specification writes it. */
export function npmPurl(name: string): string {
  const scoped = /^(@[^/]+)\/(.+)$/.exec(name);
  const purl = scoped === null ? { type: "npm", name } : { type: "npm", namespace: scoped[1] ?? "", name: scoped[2] ?? "" };
  const text = formatPurl(purl);
  if (text === undefined) throw new Error(`The npm name ${name} gives no package URL.`);
  return text;
}
