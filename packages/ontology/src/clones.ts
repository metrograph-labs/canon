// The report of the cloned code with no home: the classes of the duplication atlas that no area of the map covers.
import { textOf } from "@mark1russell7/optional/read";
import { countOf, listOf } from "@mark1russell7/text/english";
import { compareCodeUnits as compareText } from "@mark1russell7/text/order";
import { type Atlas, ownRepositories, repositoryFinder } from "./atlas.ts";
import type { PublicRepository } from "./homes.ts";
import { repositoryId } from "./ids.ts";
import type { EntityRecord } from "./types.ts";

/** The fewest copied syntax nodes of a class in the report. A smaller class is too small for a home. */
export const CLONE_FLOOR = 200;

/** A copy of a class of cloned code, in a repository of the records. */
export interface CloneMember {
  /** The id of the record of the repository. */
  readonly repository: string;
  readonly file: string;
  readonly line: number;
  /** The name of the function, or `<anonymous>`. */
  readonly name: string;
}

/** A class of cloned code that no area of the map of homes covers. */
export interface CloneClass {
  /** The syntax nodes of the copies after the first: the nodes of one copy, times the count of copies less one. */
  readonly copied: number;
  /** The copies, in the order of the repository, the file and the line. */
  readonly members: readonly CloneMember[];
}

/** The classes of cloned code with no home that have their copies in the same repositories. */
export interface CloneGroup {
  /** The ids of the records of the repositories, in order. */
  readonly repositories: readonly string[];
  /** The sum of the copied syntax nodes of the classes. */
  readonly copied: number;
  /** The classes, the largest first. */
  readonly classes: readonly CloneClass[];
}

/** This function gives the public repositories of the records: each record of kind repository that exists. */
export function publicRepositoriesOf(records: readonly EntityRecord[]): readonly PublicRepository[] {
  const repositories: PublicRepository[] = [];
  for (const record of records) {
    if (record.kind !== "repository" || record.attrs["exists"] !== true) continue;
    const owner = textOf(record.attrs, "owner");
    const name = textOf(record.attrs, "name");
    const url = textOf(record.attrs, "url");
    if (owner !== undefined && name !== undefined && url !== undefined) repositories.push({ owner, name, url });
  }
  return repositories;
}

/**
 * This function gives the classes of cloned code that no area covers, in groups by their repositories. It keeps a
 * class with copies in two or more public repositories of the records and `floor` or more copied syntax nodes.
 *
 * - The atlas names each repository. This function finds it in the records as the import does. A copy in a
 *   repository that it cannot find is not a copy of the report.
 * - The largest group comes first. Two groups of the same size are in the order of their repositories.
 */
export function cloneGroups(atlas: Atlas, records: readonly EntityRecord[], floor: number = CLONE_FLOOR): readonly CloneGroup[] {
  const find = repositoryFinder(atlas, publicRepositoriesOf(records));
  const groups = new Map<string, { repositories: readonly string[]; classes: CloneClass[] }>();
  for (const found of atlas.classes) {
    if (found.areas.length > 0) continue;
    const members = new Map<string, CloneMember>();
    for (const copy of found.members) {
      const place = find(copy.repo);
      if ("why" in place) continue;
      const member = { repository: repositoryId(place.repository.owner, place.repository.name), file: copy.file, line: copy.line, name: copy.name };
      members.set(`${member.repository} ${member.file}:${String(member.line)} ${member.name}`, member);
    }
    const repositories = [...new Set([...members.values()].map((member) => member.repository))].sort(compareText);
    const copied = found.nodes * (members.size - 1);
    if (repositories.length < 2 || copied < floor) continue;
    const ordered = [...members.values()].sort((a, b) => compareText(a.repository, b.repository) || compareText(a.file, b.file) || a.line - b.line);
    const key = repositories.join(" ");
    const group = groups.get(key) ?? { repositories, classes: [] };
    group.classes.push({ copied, members: ordered });
    groups.set(key, group);
  }
  const placeOf = (clone: CloneClass): string => clone.members.map((member) => `${member.repository} ${member.file}:${String(member.line)}`).join(" ");
  return [...groups.values()]
    .map(({ repositories, classes }) => ({
      repositories,
      copied: classes.reduce((sum, clone) => sum + clone.copied, 0),
      classes: classes.sort((a, b) => b.copied - a.copied || compareText(placeOf(a), placeOf(b))),
    }))
    .sort((a, b) => b.copied - a.copied || compareText(a.repositories.join(" "), b.repositories.join(" ")));
}

/** This function gives the name of a repository for a person: `owner/name`. */
function repositoryName(id: string, byId: ReadonlyMap<string, EntityRecord>): string {
  const attrs = byId.get(id)?.attrs;
  const owner = attrs === undefined ? undefined : textOf(attrs, "owner");
  const name = attrs === undefined ? undefined : textOf(attrs, "name");
  return owner === undefined || name === undefined ? id : `${owner}/${name}`;
}

/** This function gives the text of the functions of one file: each name with its line. */
function functionsText(members: readonly CloneMember[]): string {
  const parts = [...new Map(members.map((member) => [`${String(member.line)} ${member.name}`, member])).values()]
    .sort((a, b) => a.line - b.line || compareText(a.name, b.name))
    .map((member) => (member.name === "<anonymous>" ? `a function with no name at line ${String(member.line)}` : `\`${member.name}\` at line ${String(member.line)}`));
  return listOf(parts);
}

/**
 * This function gives the report of the groups as Markdown, for the maintainer of the map of homes. The report names
 * each repository, the areas whose code it holds, and each file and function of the copies. It names no hash, so a
 * new read of the atlas gives the same keys. Each title of an area is in quotes, because a title can have commas.
 */
export function cloneReport(groups: readonly CloneGroup[], records: readonly EntityRecord[], floor: number = CLONE_FLOOR): string {
  const byId = new Map(records.map((record) => [record.id, record]));
  const areasOf = new Map<string, string[]>();
  for (const [area, repositories] of ownRepositories(records)) {
    const title = textOf(byId.get(area)?.attrs ?? {}, "title") ?? area;
    for (const repository of repositories) {
      const titles = areasOf.get(repository);
      if (titles === undefined) areasOf.set(repository, [title]);
      else titles.push(title);
    }
  }
  const classes = groups.reduce((sum, group) => sum + group.classes.length, 0);
  const lines = ["# The cloned code with no home", ""];
  if (classes === 0) {
    lines.push(`The duplication atlas finds no class of cloned code with no home, with ${String(floor)} or more copied syntax nodes.`);
    return lines.join("\n");
  }
  lines.push(
    `The duplication atlas finds ${countOf(classes, "class", "classes")} of cloned code that no area of the map of homes covers, in ${countOf(groups.length, "group")}.`,
    `Each class has copies in two or more public repositories, and ${String(floor)} or more copied syntax nodes.`,
    "For each group, the maintainer chooses a home, or writes why the copies stay.",
  );
  for (const group of groups) {
    lines.push("", `## ${listOf(group.repositories.map((id) => `\`${repositoryName(id, byId)}\``))}`, "");
    lines.push(`${countOf(group.classes.length, "class", "classes")}, ${group.copied.toLocaleString("en-US")} copied syntax nodes.`, "");
    for (const repository of group.repositories) {
      const areas = (areasOf.get(repository) ?? []).sort(compareText).map((title) => `"${title}"`);
      const holds = areas.length === 0 ? "It holds the code of no area." : `It holds the code of the ${areas.length === 1 ? "area" : "areas"} ${listOf(areas)}.`;
      lines.push(`- \`${repositoryName(repository, byId)}\`. ${holds}`);
      const own = group.classes.flatMap((clone) => clone.members.filter((member) => member.repository === repository));
      const files = Map.groupBy(own, (member) => member.file);
      for (const [file, members] of [...files.entries()].sort(([a], [b]) => compareText(a, b))) lines.push(`  - \`${file}\`: ${functionsText(members)}.`);
    }
  }
  return lines.join("\n");
}
