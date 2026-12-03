// The import of the map of homes of @mark1russell7/conventions into records of the ontology.
import { type Home, reposOf } from "@mark1russell7/conventions";
import type { AtlasRead } from "./atlas.ts";
import { makeId, npmPackageId, npmPurl, repositoryId } from "./ids.ts";
import type { EdgeRecord, EntityRecord } from "./types.ts";

/** The id of the record of kind source for the map of homes. */
export const MAP_SOURCE_ID = "source.conventions-map";

/** The id of the record of kind source for the lists of the public repositories of each owner on GitHub. */
export const GITHUB_SOURCE_ID = "source.github-repositories";

/** The ids of the sources of the import. The import writes each record of these sources, and removes the old ones. */
export const IMPORT_SOURCE_IDS: readonly string[] = [MAP_SOURCE_ID, GITHUB_SOURCE_ID];

/** A public repository of an owner, as GitHub gives it. */
export interface PublicRepository {
  readonly owner: string;
  readonly name: string;
  readonly url: string;
  /** This text is the purpose of the repository, as its owner wrote it on GitHub. */
  readonly description?: string | undefined;
  /** This value is true for a fork of the repository of another account. */
  readonly fork?: boolean | undefined;
  /** This value is true for a repository that its owner archived. */
  readonly archived?: boolean | undefined;
  /** The default branch of the repository. The read of the test gates examines it. */
  readonly defaultBranch?: string | undefined;
}

/** The facts of npm for one package name. */
export interface NpmFact {
  /** True when npm has a version of the package. */
  readonly published: boolean;
  /** The repository of the latest version, as `owner/name`, when its `package.json` names a repository on GitHub. */
  readonly repository?: string;
}

/** The live facts that the import adds to the map: the public repositories and the facts of npm. */
export interface HomeFacts {
  /** Each public repository of each owner. A repository that is not here is private, or it does not exist. */
  readonly repositories: readonly PublicRepository[];
  /** The facts of npm for each package name of the map. */
  readonly npm: ReadonlyMap<string, NpmFact>;
  /** The version of `@mark1russell7/conventions` that has the map. */
  readonly version: string;
  /** The read of the duplication atlas. With no read, the import gives no candidate. */
  readonly atlas?: AtlasRead | undefined;
}

/** The result of an import: the records, in the order of their ids, and a text for each home or repository that it left out. */
export interface HomeImport {
  readonly records: readonly EntityRecord[];
  readonly skipped: readonly string[];
}

/** The envelope of each record that the import makes from the map. */
const ENVELOPE = { source_ids: [MAP_SOURCE_ID] } as const;

/** The envelope of a repository that only the lists of GitHub name. */
const GITHUB_ENVELOPE = { source_ids: [GITHUB_SOURCE_ID] } as const;

/**
 * This function gives the public form of a text of the map. It removes the ids of roadmap items, because they mean
 * nothing outside their repositories. The map itself keeps the ids.
 *
 * This function is a shortcut. It ends with the item C28 of `docs/ROADMAP.md`: when the notes of the map have no ids,
 * the import stops this removal.
 */
export function publicText(text: string): string {
  return text
    .replace(/\s?Planned as item [A-Z]+[0-9]+\./g, "")
    .replace(/\bthe program [A-Z]+[0-9]+ of\b/g, "the roadmap of")
    .replace(/ \((?:[A-Z]{1,3}-?[0-9]{1,4}|[0-9]{1,2}-[0-9]{1,2})\)/g, "")
    .trim();
}

/** This function gives the repository `owner/name` of a repository URL of npm, or undefined when it is not on GitHub. */
export function githubRepositoryOf(url: string): string | undefined {
  const lower = url.toLowerCase();
  const host = "github.com";
  const at = lower.indexOf(host);
  const separator = lower.charAt(at + host.length);
  if (at < 0 || (separator !== "/" && separator !== ":")) return undefined;
  const [owner = "", rest = ""] = lower.slice(at + host.length + 1).split("/");
  const name = (rest.split("#")[0] ?? "").replace(/\.git$/, "");
  if (owner === "" || name === "" || /\s/.test(owner + name)) return undefined;
  return `${owner}/${name}`;
}

/** The records of an import while it runs, by id. A second record with the same id adds its edges to the first. */
class RecordSet {
  private readonly byId = new Map<string, EntityRecord>();

  add(record: EntityRecord): void {
    const earlier = this.byId.get(record.id);
    if (earlier === undefined) {
      this.byId.set(record.id, record);
      return;
    }
    const edges = [...(earlier.edges ?? [])];
    for (const edge of record.edges ?? []) {
      if (!edges.some((other) => other.type === edge.type && other.to === edge.to)) edges.push(edge);
    }
    this.byId.set(record.id, { ...earlier, edges });
  }

  /** This function gives each record in the order of the ids, with its edges in the order of their type and end. */
  sorted(): readonly EntityRecord[] {
    const order = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
    return [...this.byId.values()]
      .map((record) => {
        const edges = [...(record.edges ?? [])].sort((a, b) => order(`${a.type} ${a.to}`, `${b.type} ${b.to}`));
        const base: EntityRecord = { id: record.id, kind: record.kind, attrs: record.attrs, ...(record.envelope === undefined ? {} : { envelope: record.envelope }) };
        return edges.length === 0 ? base : { ...base, edges };
      })
      .sort((a, b) => order(a.id, b.id));
  }
}

/**
 * This function makes the records of the ontology from the map of homes and the live facts. It reads nothing itself.
 *
 * - Each home gives a record of kind area, and its repository gives a record of kind repository with the relation home-of.
 * - The import finds each repository under each owner, so a move between the owners does not wait on the map.
 * - A repository that is not public is left out. A home whose repository is not public is left out, except a planned home:
 *   its repository is a record with `exists: false`.
 * - Each package of the map gives a record of kind package. Its repository comes from npm when npm names one.
 * - Each repository of `alsoIn` gives the relation holds-copy to the area: the code of the area moves between it and the home.
 * - Each public repository that is not a fork and not archived gives a record of kind repository, also when the map does
 *   not name it. Its source is then the lists of GitHub. A repository record has the description of GitHub.
 */
export function recordsFromHomes(homes: readonly Home[], facts: HomeFacts): HomeImport {
  const records = new RecordSet();
  const skipped: string[] = [];
  const known = new Map(facts.repositories.map((repository) => [`${repository.owner}/${repository.name}`.toLowerCase(), repository]));
  const find = (home: Home, ref: string): PublicRepository | undefined => {
    for (const candidate of reposOf({ ...home, repo: ref, alsoIn: [] })) {
      const repository = known.get(candidate.toLowerCase());
      if (repository !== undefined) return repository;
    }
    return undefined;
  };
  const addRepository = (repository: PublicRepository, exists: boolean, edges: readonly EdgeRecord[], envelope: EntityRecord["envelope"] = ENVELOPE): string => {
    const id = repositoryId(repository.owner, repository.name);
    const attrs: Record<string, unknown> = { owner: repository.owner, name: repository.name, url: repository.url, exists };
    const description = repository.description?.trim() ?? "";
    if (description !== "") attrs["description"] = description;
    records.add({ id, kind: "repository", attrs, envelope, edges });
    return id;
  };
  records.add({
    id: MAP_SOURCE_ID,
    kind: "source",
    attrs: { title: "The map of homes of @mark1russell7/conventions", url: "https://www.npmjs.com/package/@mark1russell7/conventions", version: facts.version, license: "MIT" },
  });
  for (const home of homes) {
    const areaId = makeId("area", home.area);
    const found = find(home, home.repo);
    const [owner = "", name = ""] = home.repo.split("/");
    if (found === undefined && home.state !== "planned") {
      skipped.push(`The area ${home.area}: its repository is not public.`);
      continue;
    }
    const homeRepository = found ?? { owner, name, url: `https://github.com/${home.repo}` };
    const homeId = addRepository(homeRepository, found !== undefined, [{ type: "home-of", to: areaId, qualifiers: { state: home.state } }]);
    const attrs: Record<string, unknown> = { title: home.title, covers: publicText(home.covers) };
    const note = home.note === undefined ? "" : publicText(home.note);
    if (note !== "") attrs["note"] = note;
    if (home.words.length > 0) attrs["words"] = home.words;
    if (home.signatures !== undefined && home.signatures.length > 0) attrs["signatures"] = home.signatures;
    if (home.modules !== undefined && home.modules.length > 0) attrs["modules"] = home.modules;
    records.add({ id: areaId, kind: "area", attrs, envelope: ENVELOPE });
    const pending = new Set(home.pending ?? []);
    for (const packageName of [...new Set([...home.packages, ...pending])]) {
      const fact = facts.npm.get(packageName);
      const published = fact?.published ?? !pending.has(packageName);
      const state = published ? "published" : home.packages.includes(packageName) ? "unpublished" : "planned";
      const npmRepository = fact?.repository === undefined ? undefined : find(home, fact.repository);
      const partOf = npmRepository === undefined ? homeId : addRepository(npmRepository, true, []);
      const packageAttrs: Record<string, unknown> = { name: packageName, registry: "npm", purl: npmPurl(packageName), state };
      if (published) packageAttrs["url"] = `https://www.npmjs.com/package/${packageName}`;
      records.add({
        id: npmPackageId(packageName),
        kind: "package",
        attrs: packageAttrs,
        envelope: ENVELOPE,
        edges: [
          { type: "part-of", to: partOf },
          { type: "covers", to: areaId },
        ],
      });
    }
    for (const ref of home.alsoIn ?? []) {
      const repository = find(home, ref);
      if (repository === undefined) {
        skipped.push(`The area ${home.area}: a repository of alsoIn is not public.`);
        continue;
      }
      const id = repositoryId(repository.owner, repository.name);
      if (id !== homeId) addRepository(repository, true, [{ type: "holds-copy", to: areaId }]);
    }
  }
  records.add({
    id: GITHUB_SOURCE_ID,
    kind: "source",
    attrs: { title: "The lists of the public repositories of each owner on GitHub", url: "https://docs.github.com/en/rest/repos/repos#list-repositories-for-a-user" },
  });
  for (const repository of facts.repositories) {
    if (repository.fork !== true && repository.archived !== true) addRepository(repository, true, [], GITHUB_ENVELOPE);
  }
  return { records: records.sorted(), skipped };
}
