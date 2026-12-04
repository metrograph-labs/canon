/**
 * The model of the pages About and targets. It has the records, the graph of the map of homes, the details of a record
 * and the list of the targets. It uses no API of a browser, so the tests read the real records with Node.js.
 *
 * - The graph is a tree of nested boxes. Each repository holds the areas of its home. Each area holds the packages
 *   that cover it. An area with no home repository goes in the box "No home yet".
 * - The details of a record give each relation of the record, in both directions, and the targets about it.
 * - The list gives the targets in the order of the target query, with filters, counts and the instruction for an agent.
 */
import { textOf } from "@mark1russell7/optional/read";
import type { EntityRecord, Gap, Size, TargetRecord } from "@mark1russell7/canon-ontology/targets";
// The root of the package reads files with node:fs. The module of the target query uses no API of Node.js.
import { compareTargets, ONTOLOGY_REPOSITORY, SIZES } from "@mark1russell7/canon-ontology/targets";
import type { LayoutInput, NodeSpec } from "ireko";

/** The kinds of the records that the page shows. */
export type Kind = "area" | "package" | "repository" | "function" | "problem" | "target" | "source";

/** The records of the ontology, with the indexes that the page reads. */
export interface Canon {
  readonly byId: ReadonlyMap<string, EntityRecord>;
  readonly ofKind: ReadonlyMap<string, readonly EntityRecord[]>;
  /** The relations that end at each record: the record at the start and the type. */
  readonly incoming: ReadonlyMap<string, readonly { readonly from: string; readonly type: string }[]>;
  readonly targets: readonly TargetRecord[];
}

/** The id of the box of the areas with no home repository. */
export const NO_HOME = "group.no-home";

/** This function makes the indexes of the records. */
export function canonOf(records: readonly EntityRecord[]): Canon {
  const byId = new Map<string, EntityRecord>();
  const ofKind = new Map<string, EntityRecord[]>();
  const incoming = new Map<string, { from: string; type: string }[]>();
  for (const record of [...records].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    byId.set(record.id, record);
    ofKind.set(record.kind, [...(ofKind.get(record.kind) ?? []), record]);
    for (const edge of record.edges ?? []) incoming.set(edge.to, [...(incoming.get(edge.to) ?? []), { from: record.id, type: edge.type }]);
  }
  const targets = ((ofKind.get("target") ?? []) as TargetRecord[]).slice().sort(compareTargets);
  return { byId, ofKind, incoming, targets };
}


/** This function gives the short name of a record for a box or a link. It is the name without its scope, or the end of the id. */
export function shortName(canon: Canon, id: string): string {
  const record = canon.byId.get(id);
  if (record?.kind === "package") return (textOf(record?.attrs, "name") ?? id).replace(/^@[^/]+\//, "");
  if (record?.kind === "repository") return `${textOf(record?.attrs, "owner") ?? ""}/${textOf(record?.attrs, "name") ?? ""}`;
  if (record?.kind === "function") return textOf(record?.attrs, "name") ?? id;
  return id.slice(id.indexOf(".") + 1);
}

/** This function gives the title of a record: its field title, or its short name. */
export function titleOf(canon: Canon, id: string): string {
  return textOf(canon.byId.get(id)?.attrs, "title") ?? shortName(canon, id);
}

/** This function gives the ids at the end of the relations of a type that start at a record. */
function targetsOfEdge(record: EntityRecord | undefined, type: string): string[] {
  return (record?.edges ?? []).filter((edge) => edge.type === type).map((edge) => edge.to);
}

/** The width in px of a box for a label: an estimate of 7 px a character, with a margin. */
function boxWidth(label: string): number {
  return Math.max(64, Math.round(label.length * 7 + 20));
}

/** This function gives the input of the layout: the repositories, the areas of each home and the packages of each area. */
export function graphInput(canon: Canon): LayoutInput {
  const areas = canon.ofKind.get("area") ?? [];
  const packages = canon.ofKind.get("package") ?? [];
  const packagesOf = new Map<string, EntityRecord[]>();
  for (const record of packages) for (const area of targetsOfEdge(record, "covers")) packagesOf.set(area, [...(packagesOf.get(area) ?? []), record]);
  const areaBox = (area: EntityRecord): NodeSpec => {
    const label = shortName(canon, area.id);
    const children = (packagesOf.get(area.id) ?? []).map((record): NodeSpec => {
      const name = shortName(canon, record.id);
      return { id: record.id, label: name, size: { width: boxWidth(name), height: 28 }, data: { kind: "package" } };
    });
    return children.length === 0
      ? { id: area.id, label, size: { width: boxWidth(label), height: 36 }, data: { kind: "area" } }
      : { id: area.id, label, layout: "grid", mode: "nested", children, data: { kind: "area" } };
  };
  const homeOf = new Map<string, string>();
  for (const repository of canon.ofKind.get("repository") ?? []) for (const area of targetsOfEdge(repository, "home-of")) if (!homeOf.has(area)) homeOf.set(area, repository.id);
  const groups = new Map<string, EntityRecord[]>();
  for (const area of areas) {
    const home = homeOf.get(area.id) ?? NO_HOME;
    groups.set(home, [...(groups.get(home) ?? []), area]);
  }
  const homes = [...groups].sort(([a, x], [b, y]) => y.length - x.length || (a < b ? -1 : 1));
  const children = homes.map(([home, list]): NodeSpec => ({
    id: home,
    label: home === NO_HOME ? "No home yet" : shortName(canon, home),
    layout: "grid",
    mode: "nested",
    children: list.map(areaBox),
    data: { kind: home === NO_HOME ? "group" : "repository" },
  }));
  return { root: { id: "canon", label: "The map of homes", layout: "grid", mode: "nested", children, data: { kind: "root" } } };
}

/**
 * This function gives the id of the repository box with the most areas, or undefined when the map has no repository.
 * The group of the areas with no home does not count, because it is not a home. The first view of the map shows it (C33).
 */
export function largestHome(input: LayoutInput): string | undefined {
  let best: { id: string; areas: number } | undefined;
  for (const home of input.root.children ?? []) {
    if ((home.data as { kind?: string } | undefined)?.kind !== "repository") continue;
    const areas = home.children?.length ?? 0;
    if (!best || areas > best.areas) best = { id: home.id, areas };
  }
  return best?.id;
}

/** One relation of a record in its details. */
export interface Relation {
  /** The words of the relation, from the record of the details: for example "covers" or "is covered by". */
  readonly words: string;
  readonly id: string;
  readonly title: string;
  readonly kind: string;
}

/** The words of a relation in the reverse direction. */
const REVERSE: Readonly<Record<string, string>> = {
  "covers": "is covered by",
  "part-of": "holds",
  "home-of": "has its home in",
  "holds-copy": "has a copy in",
  "needs": "is needed by",
  "planned-in": "plans",
  "depends-on": "is a dependency of",
  "clone-of": "has the clone",
  "solves": "is solved by",
};

/** The details of a record: its kind, its title, its facts and its relations. */
export interface Detail {
  readonly id: string;
  readonly kind: string;
  readonly title: string;
  readonly facts: readonly { readonly label: string; readonly value: string; readonly url?: string }[];
  readonly relations: readonly Relation[];
}

/** The fields of the attributes that the details show as facts, in this order. */
const FACTS: readonly string[] = ["covers", "summary", "statement", "note", "state", "status", "field", "entry", "size", "computation", "gap", "home", "why"];

/** The words of a relation in the reverse direction. A target, a finding, a result and a candidate are each about a record. */
function reverseWords(canon: Canon, type: string, from: string): string {
  if (type === "about") return `has the ${canon.byId.get(from)?.kind ?? "record"}`;
  return REVERSE[type] ?? `${type} (from)`;
}

/** This function gives the details of a record, or undefined for an id with no record. */
export function detailOf(canon: Canon, id: string): Detail | undefined {
  const record = canon.byId.get(id);
  if (!record) return undefined;
  const facts: { label: string; value: string; url?: string }[] = [];
  for (const field of FACTS) {
    const value = textOf(record?.attrs, field);
    if (value !== undefined) facts.push({ label: field, value });
  }
  const url = textOf(record?.attrs, "url") ?? textOf(record?.attrs, "reference");
  if (url !== undefined && /^https:\/\//.test(url)) facts.push({ label: "link", value: url, url });
  const relation = (words: string, other: string): Relation => ({ words, id: other, title: titleOf(canon, other), kind: canon.byId.get(other)?.kind ?? "unknown" });
  const relations = [
    ...(record.edges ?? []).map((edge) => relation(edge.type, edge.to)),
    ...(canon.incoming.get(id) ?? []).map((edge) => relation(reverseWords(canon, edge.type, edge.from), edge.from)),
  ];
  return { id, kind: record.kind, title: titleOf(canon, id), facts, relations };
}

/** This function gives the ids of the boxes that relate to a record. They are the record and each record at the other end of a relation. */
export function relatedBoxes(canon: Canon, id: string, boxes: ReadonlySet<string>): string[] {
  const detail = detailOf(canon, id);
  if (!detail) return [];
  return [...new Set([id, ...detail.relations.map((relation) => relation.id)])].filter((other) => boxes.has(other));
}

/** The filters of the target board. An absent filter lets each target pass. */
export interface TargetFilter {
  readonly gap?: Gap;
  readonly size?: Size;
  readonly claimable?: boolean;
  /** Words that the title, the home, the area or the id of the target must hold, with no attention to case. */
  readonly words?: string;
}

/** This function tells if `text` holds each word of `query`, with no attention to case. A query with no words lets each text pass. */
export function hasWords(text: string, query: string): boolean {
  const lower = text.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((word) => lower.includes(word));
}

/** This function gives the targets that pass the filters, in their order. */
export function filterTargets(targets: readonly TargetRecord[], filter: TargetFilter): TargetRecord[] {
  return targets.filter((target) => {
    const attrs = target.attrs;
    if (filter.gap !== undefined && attrs.gap !== filter.gap) return false;
    if (filter.size !== undefined && attrs.size !== filter.size) return false;
    if (filter.claimable !== undefined && attrs.claimable !== filter.claimable) return false;
    return hasWords([target.id, attrs.title, attrs.home, attrs.area ?? ""].join(" "), filter.words ?? "");
  });
}

/** The counts of the board: all the targets, the claimable targets, and the targets of each gap and each size. */
export interface TargetCounts {
  readonly total: number;
  readonly claimable: number;
  readonly byGap: readonly (readonly [Gap, number])[];
  readonly bySize: readonly (readonly [Size, number])[];
}

/** This function counts the targets. A gap or a size with no target is not in the counts. */
export function targetCounts(targets: readonly TargetRecord[]): TargetCounts {
  const byGap = new Map<Gap, number>();
  const bySize = new Map<Size, number>();
  for (const target of targets) {
    byGap.set(target.attrs.gap, (byGap.get(target.attrs.gap) ?? 0) + 1);
    bySize.set(target.attrs.size, (bySize.get(target.attrs.size) ?? 0) + 1);
  }
  return {
    total: targets.length,
    claimable: targets.filter((target) => target.attrs.claimable).length,
    byGap: [...byGap].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1)),
    bySize: SIZES.filter((size) => bySize.has(size)).map((size) => [size, bySize.get(size) ?? 0] as const),
  };
}

/**
 * The words of each gap on the board. A new gap of the ontology has no words here before the site adds them, so the map
 * is partial and `gapWords` gives a fallback. A test keeps words here for each gap of the type `Gap` of the ontology.
 */
export const GAP_WORDS: Readonly<Partial<Record<Gap, string>>> = {
  "build-function": "Build a function",
  "move-copy": "Move a copy home",
  "find-copy": "Find copies",
  "correct-map": "Correct the map",
  "first-package": "Make the first package",
  "first-release": "Make the first release",
  "make-repository": "Make the repository",
  "find-home": "Find a home",
  "compute-problem": "Compute a problem",
  "test-gate": "Add a test gate",
  "proposed": "Do the proposed work",
};

/** This function gives the words of a gap. A gap with no words in `GAP_WORDS` gives `Close the gap <gap>`. */
export function gapWords(gap: string): string {
  return (Object.hasOwn(GAP_WORDS, gap) ? GAP_WORDS[gap as Gap] : undefined) ?? `Close the gap ${gap}`;
}

/** A result of a target that settles only a part of the scope of its problem. */
export interface PartialResult {
  readonly id: string;
  readonly name: string;
  readonly summary: string;
}

/** This function gives the partial results of a target, in the order of the target, with the name and the summary of each. */
export function partialResultsOf(canon: Canon, target: TargetRecord): PartialResult[] {
  return (target.attrs.partial ?? []).map((id) => ({ id, name: shortName(canon, id), summary: textOf(canon.byId.get(id)?.attrs, "summary") ?? "" }));
}

/**
 * The facts of an open target that its row shows (roadmap C104). The build puts them into the scene, so the home page
 * lists the targets with no copy of the ontology.
 */
export interface TargetFacts {
  readonly id: string;
  readonly title: string;
  readonly size: string;
  readonly home: string;
  /** The work of the target: the text of its acceptance. */
  readonly work: string;
  readonly checks: readonly string[];
  /** The words of the gap and the why of the target, in one sentence. */
  readonly why: string;
  /** The partial results of the target in one line, or an empty text. */
  readonly partial: string;
}

/** This function gives the facts of a target for its row. */
export function factsOf(canon: Canon, target: TargetRecord): TargetFacts {
  const { attrs } = target;
  const partial = partialResultsOf(canon, target);
  return {
    id: target.id,
    title: attrs.title,
    size: attrs.size,
    home: attrs.home,
    work: attrs.acceptance.text,
    checks: attrs.acceptance.checks,
    why: `${gapWords(attrs.gap)}. ${attrs.why}`,
    partial: partial.length === 0 ? "" : `Partial results: ${partial.map((result) => `${result.name}: ${result.summary}`).join(" · ")}`,
  };
}

/** This function gives the text that a search of the rows reads: the id, the title and the home of a target. */
export function factsText(facts: Pick<TargetFacts, "id" | "title" | "home">): string {
  return [facts.id, facts.title, facts.home].join(" ");
}

/** The page that tells an agent how to choose, claim and close a target. */
export const AGENTS_PAGE = `https://github.com/${ONTOLOGY_REPOSITORY}/blob/main/AGENTS.md`;

/**
 * This function gives the instruction for an agent that closes one target. The targets page (roadmap C103) and the
 * panel of the live scene (roadmap C104) copy it.
 */
export function targetPrompt(target: Pick<TargetRecord, "id">): string {
  return `Read ${AGENTS_PAGE} and close the target ${target.id}.`;
}
