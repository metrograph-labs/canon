// The read of the duplication atlas of codeatlas into records of kind candidate.
import type { HomeAnswer } from "@mark1russell7/conventions";
import { arrayOf, booleanOf, numberOf, textOf } from "@mark1russell7/optional/read";
import type { PublicRepository } from "./homes.ts";
import { makeId, repositoryId } from "./ids.ts";
import type { EntityRecord } from "./types.ts";

/** The URL of the data of the duplication atlas. */
export const ATLAS_URL = "https://metrograph-labs.github.io/codeatlas/data/atlas.json";

/** The id of the record of kind source for the duplication atlas. */
export const ATLAS_SOURCE_ID = "source.codeatlas";

/** The schema of the atlas that this reader knows. The reader refuses an atlas with a different schema. */
export const ATLAS_SCHEMA = "codeatlas/1";

/** The largest text of an atlas that the reader accepts, in characters. */
export const ATLAS_LIMIT: number = 32 * 1024 * 1024;

/** A function of a repository that the atlas finds with the names of an area. */
export interface AtlasCopy {
  readonly repo: string;
  readonly file: string;
  readonly line: number;
  readonly name: string;
}

/** The functions that the atlas finds for one area of the map of homes. */
export interface AtlasRow {
  readonly area: string;
  readonly copies: readonly AtlasCopy[];
}

/** A repository that the atlas read, with its owner and the commit that it read. */
export interface AtlasRepository {
  readonly repo: string;
  readonly owner: string;
  readonly commit: string;
}

/** The parts of the atlas that the import uses. */
export interface Atlas {
  readonly repositories: readonly AtlasRepository[];
  readonly rows: readonly AtlasRow[];
}

/** The result of a read of the atlas: the atlas, or the reason that the import cannot use it. */
export type AtlasRead = { readonly atlas: Atlas } | { readonly error: string };

/** The result of the atlas import: the records of kind candidate and the source, and a text for each copy that it left out. */
export interface AtlasImport {
  readonly records: readonly EntityRecord[];
  readonly skipped: readonly string[];
}

const COMMIT = /^[0-9a-f]{40}$/;

/** This function reads one function of an area. It drops a function of a test file and a function with no name. */
function copyOf(value: unknown): AtlasCopy | undefined {
  const repo = textOf(value, "repo");
  const file = textOf(value, "file");
  const line = numberOf(value, "line");
  const name = textOf(value, "name");
  if (repo === undefined || file === undefined || line === undefined || name === undefined) return undefined;
  if (booleanOf(value, "test") !== false || !Number.isInteger(line) || line < 1 || name === "" || name.startsWith("<")) return undefined;
  return { repo, file, line, name };
}

/**
 * This function reads the answer of the fetch of the atlas. It gives an error for a failed fetch, a text of more than
 * `limit` characters and a text that is not JSON. A schema that is not `ATLAS_SCHEMA` also gives an error. It drops each
 * row with a bad field.
 */
export function readAtlas(answer: HomeAnswer | undefined, limit: number = ATLAS_LIMIT): AtlasRead {
  if (answer === undefined) return { error: "The fetch gave no answer for the atlas." };
  if ("error" in answer) return { error: `The fetch of the atlas gave the error ${answer.error}.` };
  if (answer.text.length > limit) return { error: `The atlas has more than ${String(limit)} characters.` };
  let data: unknown;
  try {
    data = JSON.parse(answer.text);
  } catch {
    return { error: "The atlas is not JSON." };
  }
  const schema = textOf(data, "schema");
  if (schema !== ATLAS_SCHEMA) return { error: `The atlas has the schema ${schema ?? "(none)"}, not ${ATLAS_SCHEMA}.` };
  const repositories = arrayOf(data, "repos", (row): AtlasRepository | undefined => {
    const repo = textOf(row, "repo");
    const owner = textOf(row, "owner");
    const commit = textOf(row, "commit");
    return repo === undefined || owner === undefined || commit === undefined || !COMMIT.test(commit) ? undefined : { repo, owner, commit };
  });
  const rows = arrayOf(data, "homed", (row): AtlasRow | undefined => {
    const area = textOf(row, "area");
    return area === undefined ? undefined : { area, copies: arrayOf(row, "copies", copyOf) ?? [] };
  });
  if (repositories === undefined || rows === undefined) return { error: "The atlas has no list of repositories or no list of homed rows." };
  return { atlas: { repositories, rows } };
}

/** This function gives the repositories of each area that hold its own code: the home and each repository of a package of the area. */
function ownRepositories(records: readonly EntityRecord[]): ReadonlyMap<string, ReadonlySet<string>> {
  const own = new Map<string, Set<string>>();
  const add = (area: string, repository: string): void => {
    const set = own.get(area) ?? new Set<string>();
    set.add(repository);
    own.set(area, set);
  };
  for (const record of records) {
    const edges = record.edges ?? [];
    if (record.kind === "repository") for (const edge of edges) if (edge.type === "home-of") add(edge.to, record.id);
    const partOf = edges.find((edge) => edge.type === "part-of")?.to;
    if (record.kind === "package" && partOf !== undefined) for (const edge of edges) if (edge.type === "covers") add(edge.to, partOf);
  }
  return own;
}

/**
 * This function makes a record of kind candidate for each pair of a repository and an area that the atlas finds. It
 * reads nothing itself.
 *
 * - The import finds each repository of the atlas under its owner, or under the one owner that has a repository of that
 *   name. It leaves out a name of two owners, a fork, an archived repository and a repository that is not public.
 * - It leaves out an area that the map of homes does not have, and the repositories that hold the own code of the area.
 * - Each candidate has the commit that the atlas read, and each place once, in the order of the file and the line.
 */
export function recordsFromAtlas(atlas: Atlas, repositories: readonly PublicRepository[], mapRecords: readonly EntityRecord[]): AtlasImport {
  const skipped = new Set<string>();
  const live = repositories.filter((repository) => repository.fork !== true && repository.archived !== true);
  const byFullName = new Map(live.map((repository) => [`${repository.owner}/${repository.name}`.toLowerCase(), repository]));
  const byName = new Map<string, PublicRepository[]>();
  for (const repository of live) byName.set(repository.name.toLowerCase(), [...(byName.get(repository.name.toLowerCase()) ?? []), repository]);
  const read = new Map(atlas.repositories.map((row) => [row.repo.toLowerCase(), row]));
  const areas = new Set(mapRecords.filter((record) => record.kind === "area").map((record) => record.id));
  const own = ownRepositories(mapRecords);
  const pairs = new Map<string, { id: string; repository: string; area: string; commit: string; places: Map<string, AtlasCopy> }>();
  for (const row of atlas.rows) {
    const area = makeId("area", row.area);
    if (!areas.has(area)) {
      skipped.add(`The atlas names the area ${row.area}, which the map of homes does not have.`);
      continue;
    }
    for (const copy of row.copies) {
      const scan = read.get(copy.repo.toLowerCase());
      const named = byName.get(copy.repo.toLowerCase()) ?? [];
      const found = (scan === undefined ? undefined : byFullName.get(`${scan.owner}/${copy.repo}`.toLowerCase())) ?? (named.length === 1 ? named[0] : undefined);
      if (scan === undefined || found === undefined) {
        const why = scan === undefined ? "the atlas has no commit for it" : named.length > 1 ? "two owners have a repository of that name" : "GitHub lists no public repository of that name that is not a fork and not archived";
        skipped.add(`The atlas names the repository ${copy.repo}, but ${why}.`);
        continue;
      }
      const repository = repositoryId(found.owner, found.name);
      if (own.get(area)?.has(repository) === true) continue;
      const key = `${repository} ${area}`;
      const id = makeId("candidate", found.owner, found.name, row.area);
      const pair = pairs.get(key) ?? { id, repository, area, commit: scan.commit, places: new Map<string, AtlasCopy>() };
      pair.places.set(`${copy.file}:${String(copy.line)}:${copy.name}`, copy);
      pairs.set(key, pair);
    }
  }
  const records: EntityRecord[] = [
    {
      id: ATLAS_SOURCE_ID,
      kind: "source",
      attrs: { title: "The duplication atlas of codeatlas", url: "https://metrograph-labs.github.io/codeatlas/", version: ATLAS_SCHEMA, license: "MIT" },
    },
  ];
  for (const pair of pairs.values()) {
    const places = [...pair.places.values()]
      .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)))
      .map(({ file, line, name }) => ({ file, line, name }));
    records.push({
      id: pair.id,
      kind: "candidate",
      attrs: { commit: pair.commit, places },
      envelope: { source_ids: [ATLAS_SOURCE_ID] },
      edges: [
        { type: "about", to: pair.area },
        { type: "about", to: pair.repository },
      ],
    });
  }
  records.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { records, skipped: [...skipped].sort() };
}
