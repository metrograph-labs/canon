// The target query: each gap of the ontology that one pull request can close, made from the records by rules.
import { arrayOf, booleanOf, isPlainObject, numberOf, readArray, readText, recordOf, textOf } from "@mark1russell7/optional/read";
import { countOf, listOf } from "@mark1russell7/text/english";
import { factSubjectsOf, isFactSubject } from "./fact-sets.ts";
import { edgesOf, isKindIn, isLive } from "./grammar.ts";
import { kindOfId, npmPackageId } from "./ids.ts";
import { evaluateKind, KIND_ID_PATTERN, kindProgram, kindSpace, kindTargetId, NO_SUBJECT_KINDS, textsOf } from "./kinds.ts";
import { hasFullScope } from "./results.ts";
import { splitsOf } from "./split.ts";
import { readTrial, trialIdOf, trialStatusOf } from "./trials.ts";
import type { Edge, EntityRecord, GateName, Grammar, Ontology } from "./types.ts";

export { leanKey, problemIdOf } from "./problems.ts";
export type { EdgeRecord, EntityRecord } from "./types.ts";

/** The size of a piece of work. XS: under an hour. S: under a day. M: one to three days. L: up to two weeks. XL: more. */
export type Size = "XS" | "S" | "M" | "L" | "XL";

/** The sizes, the smallest first. */
export const SIZES: readonly Size[] = ["XS", "S", "M", "L", "XL"];

/** What is true when a gap is closed, and the automatic tests that hold it. */
export interface Acceptance {
  readonly text: string;
  readonly checks: readonly string[];
}

/**
 * The kinds of gap. The target query has one rule for each kind. This list is the one home of the kinds: the tools for
 * agents and the site read it. The enums of the gap in `schema/grammar.json` and `schema/engine/` hold the same kinds,
 * and a test holds them equal.
 */
export const GAPS = [
  "build-function",
  "move-copy",
  "find-copy",
  "correct-map",
  "first-package",
  "first-release",
  "make-repository",
  "find-home",
  "compute-problem",
  "test-gate",
  "proposed",
  "split-target",
  "kind",
] as const;

/** One kind of gap. */
export type Gap = (typeof GAPS)[number];

/** The repository of the ontology. A target that adds records to the ontology goes to it. */
export const ONTOLOGY_REPOSITORY = "metrograph-labs/canon";

/** The npm package that has the map of homes. A target that changes the map goes to its repository. */
export const MAP_PACKAGE = "@mark1russell7/conventions";

/** The attributes of a record of kind target. */
export type TargetAttrs = {
  readonly title: string;
  readonly gap: Gap;
  /** The repository, as owner/name, that gets the pull request. */
  readonly home: string;
  readonly area?: string;
  readonly size: Size;
  /** False when only the maintainer can close the gap, or when other targets come first. */
  readonly claimable: boolean;
  readonly acceptance: Acceptance;
  /** The fact of the ontology that makes the gap. */
  readonly why: string;
  /** The ids of the targets that come first. */
  readonly after?: readonly string[];
  /** The ids of the live results about the problem of the target that do not have the scope of the problem. */
  readonly partial?: readonly string[];
  /** The GitHub login of the contributor who proposed the work. Only a target of the gap `proposed` or `kind` has it. */
  readonly proposer?: string;
  /** The id of the target kind that makes the target. Only a target of the gap `kind` has it. */
  readonly target_kind?: string;
};

/** A record of kind target. */
export interface TargetRecord extends EntityRecord {
  readonly kind: "target";
  readonly attrs: TargetAttrs;
}

/** This function gives the key of an index from its parts. No part has a line feed, so two keys are equal only with equal parts. */
function indexKey(...parts: readonly string[]): string {
  return parts.join("\n");
}

/** The indexes of the ontology that the rules read. Each read of a relation costs the relations that it gives, not all relations. */
class Graph {
  readonly grammar: Grammar;
  readonly byId: ReadonlyMap<string, EntityRecord>;
  /** The live relations that do not start at a target. */
  readonly edges: readonly Edge[];
  /**
   * The relations by their type, then by their start or by their end. Each list keeps the order of `edges`. The keys are
   * the texts of the relations. One new joined text for each relation was a large part of the memory of the query.
   */
  private readonly outgoing: ReadonlyMap<string, ReadonlyMap<string, readonly Edge[]>>;
  private readonly incoming: ReadonlyMap<string, ReadonlyMap<string, readonly Edge[]>>;
  private readonly ofType: ReadonlyMap<string, readonly Edge[]>;
  /** The ids of the live findings by their claim, their result and one record that they are about. The first use of `finding` makes it. */
  private findings: ReadonlyMap<string, readonly string[]> | undefined;
  /** The id of each repository by its slug in lower case. The first use of `repositoryOfSlug` makes it. */
  private slugs: ReadonlyMap<string, string> | undefined;

  constructor(ontology: Ontology) {
    this.grammar = ontology.grammar;
    this.byId = new Map(ontology.records.map(({ record }) => [record.id, record]));
    this.edges = edgesOf(ontology).filter((edge) => isLive(edge) && kindOfId(edge.from) !== "target");
    const ofType = Map.groupBy(this.edges, (edge) => edge.type);
    const endsBy = (end: "from" | "to"): ReadonlyMap<string, ReadonlyMap<string, readonly Edge[]>> => new Map([...ofType].map(([type, edges]) => [type, Map.groupBy(edges, (edge) => edge[end])]));
    this.ofType = ofType;
    this.outgoing = endsBy("from");
    this.incoming = endsBy("to");
  }

  /** This function gives the live relations of the type `type` that start at `from`. */
  out(from: string, type: string): readonly Edge[] {
    return this.outgoing.get(type)?.get(from) ?? [];
  }

  /** This function gives the live relations of the type `type` that end at `to`. */
  in(to: string, type: string): readonly Edge[] {
    return this.incoming.get(type)?.get(to) ?? [];
  }

  /** This function gives each live relation of the type `type`. */
  all(type: string): readonly Edge[] {
    return this.ofType.get(type) ?? [];
  }

  /** This function gives the text attribute `name` of the record `id`, or an empty text. */
  text(id: string, name: string): string {
    const value = this.byId.get(id)?.attrs[name];
    return typeof value === "string" ? value : "";
  }

  /** This function gives the repository of a record: the record itself, or the end of its chain of part-of relations. */
  repositoryOf(id: string): string | undefined {
    let current: string | undefined = id;
    for (let step = 0; step < 8 && current !== undefined; step += 1) {
      if (kindOfId(current) === "repository") return current;
      current = this.out(current, "part-of")[0]?.to;
    }
    return undefined;
  }

  /** This function gives the repository as owner/name. */
  slug(repositoryId: string): string {
    return `${this.text(repositoryId, "owner")}/${this.text(repositoryId, "name")}`;
  }

  /** This function gives the id of the repository `slug` (owner/name), or `undefined`. As on GitHub, the case of a letter does not count. */
  repositoryOfSlug(slug: string): string | undefined {
    this.slugs ??= new Map([...this.byId.values()].filter((record) => record.kind === "repository").map((record) => [this.slug(record.id).toLowerCase(), record.id]));
    return this.slugs.get(slug.toLowerCase());
  }

  /** This function tells if a home (owner/name) can get a pull request: it is canon, or a repository that exists. */
  homeExists(home: string): boolean {
    const repository = this.repositoryOfSlug(home);
    return home.toLowerCase() === ONTOLOGY_REPOSITORY || (repository !== undefined && this.byId.get(repository)?.attrs["exists"] === true);
  }

  /** This function gives the home of an area, with the state of the relation home-of. */
  homeOf(areaId: string): { readonly repository: string; readonly state: string } | undefined {
    const edge = this.in(areaId, "home-of")[0];
    return edge === undefined ? undefined : { repository: edge.from, state: String(edge.qualifiers["state"] ?? "") };
  }

  /** This function gives the id of the first live finding about each record of `about` with the claim `claim` and the result `result`. */
  finding(claim: string, result: string, about: readonly [string, ...string[]]): string | undefined {
    this.findings ??= this.findingIndex();
    const [first, ...rest] = about;
    return this.findings.get(indexKey(claim, result, first))?.find((id) => rest.every((end) => this.out(id, "about").some((edge) => edge.to === end)));
  }

  /** This function gives the index of the live findings, with the findings of each key in the order of the records. */
  private findingIndex(): ReadonlyMap<string, readonly string[]> {
    const rows = [...this.byId].flatMap(([id, record]) => {
      const { claim, result } = record.attrs;
      if (record.kind !== "finding" || typeof claim !== "string" || typeof result !== "string" || !isLive(record)) return [];
      return this.out(id, "about").map((edge) => ({ id, key: indexKey(claim, result, edge.to) }));
    });
    return new Map([...Map.groupBy(rows, (row) => row.key)].map(([key, found]) => [key, found.map((row) => row.id)]));
  }

  /** This function gives the name of a record in a title. A package or a function gives its name, an area its title, a repository its slug. */
  label(id: string): string {
    const kind = kindOfId(id);
    if (kind === "repository") return this.slug(id);
    if (kind === "area") return this.text(id, "title");
    return this.text(id, "name") || id;
  }

  /**
   * This function gives the name of a record inside a sentence. An area gives its title with a small first letter, so
   * "Paths and files on Node.js" becomes "paths and files on Node.js". A first word with a second capital, for example "CI"
   * or "OpenTelemetry", keeps its form.
   */
  phrase(id: string): string {
    const label = this.label(id);
    const first = label.split(" ")[0] ?? "";
    if (kindOfId(id) !== "area" || first.slice(1) !== first.slice(1).toLowerCase()) return label;
    return label.charAt(0).toLowerCase() + label.slice(1);
  }
}

/** This function gives the id of a target from its gap and the id of its subject. */
export function targetId(gap: Gap, subject: string): string {
  return `target.${gap}.${subject.slice(kindOfId(subject).length + 1)}`;
}

/** The draft of a target that a rule gives. */
interface Draft extends Omit<TargetAttrs, "after"> {
  /** The record that the id of the target comes from. */
  readonly subject: string;
  /** The id of the target, when it is not the id that `targetId` gives for the gap and the subject. */
  readonly id?: string;
  /** The records that the target is about. The default is the subject. */
  readonly about?: readonly string[];
  readonly after?: readonly string[];
  /**
   * True when a person wrote the list `after`. The query then keeps only the open targets of the list. The target is
   * claimable only when the list has no open target.
   */
  readonly settle?: boolean;
}

/** This function reads the size and the acceptance of a record, when it has them. */
function workOf(record: EntityRecord | undefined): { size?: Size; acceptance?: Acceptance } {
  const size = record?.attrs["size"];
  const acceptance = record?.attrs["acceptance"];
  return {
    ...(typeof size === "string" && (SIZES as readonly string[]).includes(size) ? { size: size as Size } : {}),
    ...(acceptance !== undefined ? { acceptance: acceptance as Acceptance } : {}),
  };
}

/** Rule build-function: each planned function with a place gives a target to build it in that place. */
function buildFunction(graph: Graph): Draft[] {
  const drafts: Draft[] = [];
  for (const [id, record] of graph.byId) {
    if (record.kind !== "function" || record.attrs["state"] !== "planned") continue;
    const place = graph.out(id, "planned-in")[0]?.to;
    const repository = place === undefined ? undefined : graph.repositoryOf(place);
    if (place === undefined || repository === undefined) continue;
    const { size = "M", acceptance } = workOf(record);
    if (acceptance === undefined) continue;
    const area = graph.out(id, "covers")[0]?.to;
    drafts.push({
      subject: id,
      gap: "build-function",
      title: `Build ${graph.label(id)} in ${graph.label(place)}`,
      home: graph.slug(repository),
      ...(area !== undefined ? { area } : {}),
      size,
      claimable: graph.byId.get(repository)?.attrs["exists"] === true,
      acceptance,
      why: `${graph.label(id)} is planned in ${graph.label(place)}: ${graph.text(id, "summary")}`,
    });
  }
  return drafts;
}

/**
 * Rule move-copy: each package or function that holds a copy of the code of an area gives a target. The target moves the
 * copy to the home of the area. A copy that depends on a planned function comes after the target of that function. A
 * copy of an area with a planned home comes after the first package of that home.
 *
 * Rule correct-map: a finding that refutes the claim of the map of homes that a repository holds a copy gives a target.
 * The target removes the claim from the map. Rule find-copy gives no target for that claim.
 */
function moveCopy(graph: Graph): Draft[] {
  const drafts: Draft[] = [];
  const mapRepository = graph.repositoryOf(npmPackageId(MAP_PACKAGE));
  const copies = graph.all("holds-copy");
  const finer = codePairs(graph);
  for (const edge of copies) {
    const repository = graph.repositoryOf(edge.from);
    const home = graph.homeOf(edge.to);
    if (repository === undefined || home === undefined) continue;
    if (kindOfId(edge.from) === "repository" && finer.has(`${repository} ${edge.to}`)) continue;
    const after = [
      ...graph
        .out(edge.from, "depends-on")
        .filter((dependency) => graph.byId.get(dependency.to)?.attrs["state"] === "planned")
        .map((dependency) => targetId("build-function", dependency.to)),
      ...(home.state === "planned" ? [targetId("first-package", edge.to)] : []),
    ];
    const ready = home.state === "published" || home.state === "unpublished";
    const area = graph.phrase(edge.to);
    const copy = graph.label(edge.from);
    const homeSlug = graph.slug(home.repository);
    const areaName = edge.to.slice("area.".length);
    const refuted = kindOfId(edge.from) === "repository" ? graph.finding("holds-copy", "refuted", [edge.from, edge.to]) : undefined;
    if (refuted !== undefined) {
      drafts.push({
        subject: `${edge.from}.${areaName}`,
        about: [edge.from, edge.to],
        gap: "correct-map",
        title: `Remove ${copy} from the map of homes for ${area}`,
        home: mapRepository === undefined ? ONTOLOGY_REPOSITORY : graph.slug(mapRepository),
        area: edge.to,
        size: "XS",
        claimable: false,
        acceptance: {
          text: `The map of homes no longer names ${copy} for ${area}.`,
          checks: [`The next import of the map gives no relation holds-copy from ${edge.from} to ${edge.to}.`, "`pnpm canon targets --check` passes."],
        },
        why: `The finding ${refuted} refutes the claim of the map that ${copy} holds a copy of the code of ${area}. Only the maintainer changes the map.`,
      });
      continue;
    }
    if (kindOfId(edge.from) === "repository") continue;
    const { size = "M", acceptance } = workOf(graph.byId.get(edge.from));
    drafts.push({
      subject: edge.from,
      gap: "move-copy",
      title: `Replace ${copy} in ${graph.slug(repository)} with the code of the home of ${area}`,
      home: graph.slug(repository),
      area: edge.to,
      size,
      claimable: ready && after.length === 0,
      acceptance: acceptance ?? {
        text: `${graph.slug(repository)} keeps no copy of the code of ${area}. It uses the home ${homeSlug}.`,
        checks: [
          `The map of homes names ${graph.slug(repository)} in no alsoIn entry of the area ${edge.to.slice("area.".length)}.`,
          `\`conventions check\` passes in ${graph.slug(repository)}: the rule home-package finds no copy of the area.`,
        ],
      },
      why: `${copy} holds code of ${area}, and the home of ${area} is ${homeSlug}${ready ? "" : ` (state ${home.state})`}.`,
      ...(after.length > 0 ? { after } : {}),
    });
  }
  return drafts;
}

/** This function gives each pair "<repository> <area>" where a record of a package or a function holds a copy of the code of the area. */
function codePairs(graph: Graph): ReadonlySet<string> {
  const finer = graph.all("holds-copy").filter((edge) => kindOfId(edge.from) !== "repository");
  return new Set(finer.map((edge) => `${graph.repositoryOf(edge.from) ?? ""} ${edge.to}`));
}

/** A function that a candidate names. */
interface Place {
  readonly file: string;
  readonly line: number;
  readonly name: string;
}

/** This function reads the places of a record of kind candidate. It drops a place with a bad field. */
function placesOf(record: EntityRecord | undefined): readonly Place[] {
  return (
    readArray(record?.attrs["places"], (value): Place | undefined => {
      const file = textOf(value, "file");
      const line = numberOf(value, "line");
      const name = textOf(value, "name");
      return file === undefined || line === undefined || name === undefined ? undefined : { file, line, name };
    }) ?? []
  );
}

/** The most places that the acceptance of a find-copy target names. The text tells the number of the others. */
export const PLACES_SHOWN = 5;

/** This function gives the size of a find-copy target from the number of places: 1 is XS, 2 to 5 is S, more is M. */
function findSize(places: number): Size {
  return places === 1 ? "XS" : places <= PLACES_SHOWN ? "S" : "M";
}

/**
 * Rule find-copy: a repository and an area give a target when a claim tells of a copy and no record names its code.
 * The target reads the code. It adds each copy to the ontology, or a finding that refutes the claim.
 *
 * - A claim is a relation holds-copy of the map of homes, or a record of kind candidate of the duplication atlas. The two
 *   claims of one pair give one target.
 * - A pair with a package or a function of the repository for the area gives no target. Rule move-copy has it.
 * - A refuted finding about the pair gives no target. For a claim of the map, rule correct-map has it.
 * - The size comes from the number of places of the candidate. A claim of the map with no candidate has the size S.
 */
function findCopy(graph: Graph): Draft[] {
  const pairs = new Map<string, { repository: string; area: string; map: boolean; candidate?: EntityRecord }>();
  for (const edge of graph.all("holds-copy")) {
    if (kindOfId(edge.from) === "repository") pairs.set(`${edge.from} ${edge.to}`, { repository: edge.from, area: edge.to, map: true });
  }
  for (const record of graph.byId.values()) {
    if (record.kind !== "candidate" || !isLive(record)) continue;
    const ends = graph.out(record.id, "about").map((edge) => edge.to);
    const repository = ends.find((id) => kindOfId(id) === "repository");
    const area = ends.find((id) => kindOfId(id) === "area");
    if (repository === undefined || area === undefined) continue;
    const key = `${repository} ${area}`;
    pairs.set(key, { repository, area, map: pairs.get(key)?.map === true, candidate: record });
  }
  const finer = codePairs(graph);
  const drafts: Draft[] = [];
  for (const [key, { repository, area: areaId, map, candidate }] of pairs) {
    const home = graph.homeOf(areaId);
    if (home === undefined || home.repository === repository || finer.has(key)) continue;
    if (graph.finding("holds-copy", "refuted", [repository, areaId]) !== undefined) continue;
    const area = graph.phrase(areaId);
    const copy = graph.label(repository);
    const places = placesOf(candidate);
    const commit = typeof candidate?.attrs["commit"] === "string" ? candidate.attrs["commit"] : "";
    const shown = places.slice(0, PLACES_SHOWN).map((place) => `\`${place.file}:${String(place.line)}\` ${place.name}`);
    const more = places.length > PLACES_SHOWN ? [countOf(places.length - PLACES_SHOWN, "more place")] : [];
    const found = `duplication atlas finds ${countOf(places.length, "function")} with the names of ${area} in ${copy} at the commit ${commit.slice(0, 12)}`;
    drafts.push({
      subject: `${repository}.${areaId.slice("area.".length)}`,
      about: [repository, areaId],
      gap: "find-copy",
      title: `Find the code of ${area} in ${copy}`,
      home: ONTOLOGY_REPOSITORY,
      area: areaId,
      size: candidate === undefined ? "S" : findSize(places.length),
      claimable: home.state === "published" || home.state === "unpublished",
      acceptance: {
        text: `Each copy of the code of ${area} in ${copy} is a record of canon, or a finding with its evidence shows that there is no copy.`,
        checks: [
          `Each new record of kind function has the relations holds-copy to ${areaId} and part-of to ${repository}, a size and an acceptance.`,
          "Each new record names the files of the copy on the main branch of the repository.",
          ...(candidate === undefined ? [] : [`The read examines each place of ${candidate.id}: ${listOf([...shown, ...more])}.`]),
          `With no copy, a record of kind finding has the claim holds-copy, the result refuted, and the relations about to ${repository} and ${areaId}.`,
          "`pnpm canon check` and `pnpm canon targets --check` pass.",
        ],
      },
      why:
        candidate === undefined
          ? `The map of homes names ${copy} for ${area}, but no record names the code of the copy.`
          : map
            ? `The map of homes names ${copy} for ${area}, and the ${found}. No record names the code of the copy.`
            : `The ${found}. A match of names is not a proof of a copy, so an agent reads the code.`,
    });
  }
  return drafts;
}

/** A text that ends with this pattern ends a sentence, so the next sentence needs no full stop before it. */
const STOP = /[.!?]$/;

/** Rule first-release: each package that is in its repository but not in the registry gives a target to release it. */
function firstRelease(graph: Graph): Draft[] {
  const drafts: Draft[] = [];
  for (const [id, record] of graph.byId) {
    if (record.kind !== "package" || record.attrs["state"] !== "unpublished") continue;
    const repository = graph.repositoryOf(id);
    if (repository === undefined) continue;
    const name = graph.label(id);
    const area = graph.out(id, "covers")[0]?.to;
    drafts.push({
      subject: id,
      gap: "first-release",
      title: `Release ${name} to npm`,
      home: graph.slug(repository),
      ...(area !== undefined ? { area } : {}),
      size: "XS",
      claimable: false,
      acceptance: { text: `npm has the package ${name}.`, checks: [`\`npm view ${name} version\` gives a version.`, "The next import of the map gives the state published."] },
      why: `${name} is in ${graph.slug(repository)}, but npm does not have it. Only the maintainer releases a new package.`,
    });
  }
  return drafts;
}

/**
 * Rule first-package: each planned home in a repository that exists, with no package that covers the area, gives a target
 * to make the first package. Rule make-repository: each home in a repository that does not exist gives a target to make it.
 */
function firstPackageAndRepository(graph: Graph): Draft[] {
  const drafts: Draft[] = [];
  for (const edge of graph.all("home-of")) {
    const repository = graph.byId.get(edge.from);
    const area = graph.phrase(edge.to);
    const slug = graph.slug(edge.from);
    if (repository?.attrs["exists"] === false) {
      drafts.push({
        subject: edge.from,
        gap: "make-repository",
        title: `Make the repository ${slug} for ${area}`,
        home: slug,
        area: edge.to,
        size: "S",
        claimable: false,
        acceptance: { text: `The public repository ${slug} exists.`, checks: ["The next import of the map gives `exists: true` for the repository."] },
        why: `${slug} is the home of ${area}, but it does not exist. Only the maintainer makes a repository.`,
      });
    } else if (edge.qualifiers["state"] === "planned" && graph.in(edge.to, "covers").every((cover) => graph.byId.get(cover.from)?.attrs["state"] === "planned")) {
      drafts.push({
        subject: edge.to,
        gap: "first-package",
        title: `Make the first package of ${area} in ${slug}`,
        home: slug,
        area: edge.to,
        size: "M",
        claimable: false,
        acceptance: { text: `${slug} has a package for ${area}.`, checks: ["The next import of the map gives a package that covers the area."] },
        why: `${slug} is the planned home of ${area}, and no package covers it. A new package needs the maintainer.`,
      });
    }
  }
  return drafts;
}

/**
 * Rule find-home: each area with no home gives a target to choose its home in the map of homes. Only the maintainer
 * chooses a home.
 */
function findHome(graph: Graph): Draft[] {
  const drafts: Draft[] = [];
  const mapRepository = graph.repositoryOf(npmPackageId(MAP_PACKAGE));
  for (const [id, record] of graph.byId) {
    if (record.kind !== "area" || graph.in(id, "home-of").length > 0) continue;
    const area = graph.phrase(id);
    drafts.push({
      subject: id,
      gap: "find-home",
      title: `Choose a home for ${area}`,
      home: mapRepository === undefined ? ONTOLOGY_REPOSITORY : graph.slug(mapRepository),
      area: id,
      size: "S",
      claimable: false,
      acceptance: {
        text: `The map of homes has a row for ${area}, with its home repository and its packages.`,
        checks: ["The next import of the map gives the relation home-of to the area.", "`pnpm canon check` passes."],
      },
      why: `${graph.label(id)} has no home. Only the maintainer chooses a home.`,
    });
  }
  return drafts;
}

/**
 * Rule compute-problem: each open problem with a computation gives a target to build the computation in the home of an
 * area that it needs. It comes after the targets that give a home to each area it needs, and that build each planned
 * function it needs.
 */
function computeProblem(graph: Graph): Draft[] {
  const drafts: Draft[] = [];
  for (const [id, record] of graph.byId) {
    if (record.kind !== "problem" || record.attrs["status"] !== "open" || graph.text(id, "computation") === "") continue;
    const needs = graph.out(id, "needs").map((edge) => edge.to);
    const after: string[] = [];
    let place: { readonly repository: string; readonly state: string } | undefined;
    // Each needed area counts, not only the first: a problem that needs a solver waits for the solver package too.
    let live = true;
    for (const need of needs) {
      if (kindOfId(need) === "area") {
        const home = graph.homeOf(need);
        if (home === undefined) {
          after.push(targetId("find-home", need));
          live = false;
          continue;
        }
        place ??= home;
        if (home.state !== "published" && home.state !== "unpublished") {
          live = false;
          if (home.state === "planned") after.push(targetId("first-package", need));
        }
      } else if (graph.byId.get(need)?.attrs["state"] === "planned") {
        after.push(targetId("build-function", need));
      }
    }
    const ready = place !== undefined && live;
    // A result of a different scope is a record on the target, and the target stays open (roadmap C16).
    const partial = graph
      .in(id, "about")
      .map((edge) => edge.from)
      .filter((from) => {
        const result = graph.byId.get(from);
        return result?.kind === "result" && isLive(result) && !hasFullScope(result, record);
      })
      .sort();
    const title = graph.text(id, "title");
    const certificate = graph.text(id, "certificate") || "witness";
    const { size = "M", acceptance } = workOf(record);
    drafts.push({
      subject: id,
      gap: "compute-problem",
      title: `Compute ${title}`,
      home: place === undefined ? ONTOLOGY_REPOSITORY : graph.slug(place.repository),
      size,
      claimable: ready && after.length === 0,
      acceptance: acceptance ?? {
        text: `A function computes ${graph.text(id, "computation")}, and each result has a certificate of the kind ${certificate}.`,
        checks: [
          `A record of kind function has the relation solves to ${id}.`,
          certificate === "ledger" ? "A test checks that the ledger names each range that is done, with no gap and no overlap." : "A test checks each witness against the statement of the problem.",
          "`pnpm canon check` passes.",
        ],
      },
      why: `${title} is open, and a computation helps: ${graph.text(id, "computation")}${partial.length > 0 ? `${STOP.test(graph.text(id, "computation")) ? "" : "."} ${countOf(partial.length, "result")} ${partial.length === 1 ? "settles" : "settle"} only a part of its scope.` : ""}`,
      ...(after.length > 0 ? { after } : {}),
      ...(partial.length > 0 ? { partial } : {}),
    });
  }
  return drafts;
}

/** The gates that rule test-gate asks of each home repository. The read also gives the gate rigs, with no target. */
export const NECESSARY_GATES: readonly NecessaryGate[] = ["mutation", "property", "speed"];

/** A gate that rule test-gate asks of each home repository. */
export type NecessaryGate = Exclude<GateName, "rigs">;

/** The work to add each gate of `NECESSARY_GATES` to a repository `slug`. */
function addWork(gate: NecessaryGate, slug: string): Pick<TargetAttrs, "title" | "size" | "claimable" | "acceptance"> {
  const next = (gateName: string): string => `The next import of canon gives the ${gateName} gate of ${slug} with \`exists: true\`.`;
  if (gate === "mutation") {
    return {
      title: `Add the mutation gate to ${slug}`,
      size: "M",
      claimable: true,
      acceptance: {
        text: `${slug} has a lane file of mutation tests and a workflow that calls \`reusable-mutation.yml\` of \`mark1russell7/template\`.`,
        checks: [`The lane file names each package of ${slug}, and each package has a gate.`, "The workflow gives a score for each package, at or above its gate.", next("mutation")],
      },
    };
  }
  if (gate === "property") {
    return {
      title: `Add property tests to ${slug}`,
      size: "S",
      claimable: true,
      acceptance: {
        text: `A package of ${slug} has property tests with \`fast-check\` or \`@mark1russell7/rigor-testkit\`.`,
        checks: ["A property test checks a law of the code of the home, and it fails when the law breaks.", "The tests of the repository pass in CI.", next("property")],
      },
    };
  }
  return {
    title: `Add a speed gate to ${slug}`,
    size: "M",
    claimable: false,
    acceptance: {
      text: `A workflow of ${slug} starts a bench of \`@mark1russell7/rigor-bench\` on each pull request, and its verdict can fail the pull request.`,
      checks: ["A package file names `@mark1russell7/rigor-bench` in its dependencies.", "The bench job gives the verdict of `gateOf` or `notSlowerVerdict`, and a slower case fails the job.", "The summary job of the bench gives `gate: speed` to the action `gate-summary`.", next("speed")],
    },
  };
}

/**
 * Rule test-gate: each home repository that exists gives a target for each gate of `NECESSARY_GATES` that its read
 * finds absent. It also gives a target for a gate with no necessary check. A gate with no read gives no target.
 *
 * - An absent mutation or property gate is claimable. A speed gate needs the maintainer, who chooses the timed cases.
 * - A gate that is not a necessary check needs the maintainer, because only the maintainer changes the rules of a branch.
 */
function testGate(graph: Graph): Draft[] {
  const drafts: Draft[] = [];
  for (const [id, record] of graph.byId) {
    if (record.kind !== "repository" || record.attrs["exists"] !== true || graph.out(id, "home-of").length === 0) continue;
    const read = recordOf(record.attrs, "test_gates");
    const branch = textOf(read, "branch") ?? "";
    const slug = graph.slug(id);
    for (const gate of NECESSARY_GATES) {
      const fact = recordOf(recordOf(read, "gates"), gate);
      const exists = booleanOf(fact, "exists");
      const necessary = booleanOf(fact, "necessary");
      const base = { subject: `${id}.${gate}`, about: [id], gap: "test-gate" as const, home: slug };
      if (exists === false) {
        const missing = arrayOf(fact, "missing", readText) ?? [];
        drafts.push({ ...base, ...addWork(gate, slug), why: `The read of ${slug} on the branch ${branch} does not find ${listOf(missing.length > 0 ? missing : [`the ${gate} gate`])}.` });
      } else if (exists === true && necessary === false) {
        const checks = (arrayOf(fact, "checks", readText) ?? []).map((check) => `\`${check}\``);
        drafts.push({
          ...base,
          title: `Make the ${gate} gate a necessary check of ${slug}`,
          size: gate === "mutation" ? "S" : "XS",
          claimable: false,
          acceptance: {
            text: `The rules of the branch ${branch} of ${slug} name a check of the ${gate} gate as a necessary check.`,
            checks: [
              ...(gate === "mutation" ? ["A workflow on each pull request calls `reusable-mutation.yml` with the input `changed`, so its check starts on each pull request."] : []),
              checks.length > 0 ? `\`gh api repos/${slug}/rules/branches/${branch}\` names the check ${listOf(checks, { conjunction: "or" })}.` : `\`gh api repos/${slug}/rules/branches/${branch}\` names a check of a job of the ${gate} gate.`,
              `The next import of canon gives the ${gate} gate of ${slug} with \`necessary: true\`.`,
            ],
          },
          why: `${slug} has the ${gate} gate, but the rules of the branch ${branch} name no check of it as necessary. Only the maintainer changes the rules of a branch.`,
        });
      }
    }
  }
  return drafts;
}

/**
 * Rule proposed: each live proposal with no pull request that does its work gives a target with the work of the
 * proposal. The target is about the proposal and the records of the proposal. It is claimable when its home exists and
 * no target of the list `after` of the proposal is open. The check refuses a proposal whose home is not a home of the map.
 */
function proposed(graph: Graph): Draft[] {
  const drafts: Draft[] = [];
  for (const [id, record] of graph.byId) {
    if (record.kind !== "proposal" || !isLive(record) || record.attrs["closed_by"] !== undefined) continue;
    const home = graph.text(id, "home");
    const { size = "M", acceptance } = workOf(record);
    if (home === "" || acceptance === undefined) continue;
    const ends = graph.out(id, "about").map((edge) => edge.to);
    const area = ends.find((end) => kindOfId(end) === "area");
    const after = arrayOf(record.attrs, "after", readText) ?? [];
    const proposer = graph.text(id, "proposer");
    drafts.push({
      subject: id,
      about: [id, ...ends],
      gap: "proposed",
      title: graph.text(id, "title"),
      home,
      ...(area !== undefined ? { area } : {}),
      size,
      claimable: graph.homeExists(home),
      acceptance,
      why: graph.text(id, "why"),
      ...(proposer !== "" ? { proposer } : {}),
      ...(after.length > 0 ? { after } : {}),
      settle: true,
    });
  }
  return drafts;
}

/** This function gives the id of the target of a draft. */
function draftId(draft: Draft): string {
  return draft.id ?? targetId(draft.gap, draft.subject);
}

/** The sizes of a target that a contributor can split. */
const SPLIT_SIZES: readonly Size[] = ["L", "XL"];

/**
 * Rule split-target: each claimable target of the size L or XL with no split gives a target to split it. A split is
 * two or more proposals with the attribute `splits` and the id of the large target.
 *
 * - The large target comes after its open parts, so it is not claimable. When each part has its pull request, the large
 *   target is claimable again.
 * - An open part of a large target that is not open gives no target, because its work has no use.
 * - A target of a target kind has no split, because the trial of the kind counts how many of its targets close.
 */
function splitTargets(graph: Graph, drafts: readonly Draft[]): Draft[] {
  const open = new Set(drafts.map(draftId));
  const splits = splitsOf(graph.byId.values());
  const parents = new Map([...splits].flatMap(([parent, parts]) => parts.map((part) => [part.id, parent] as const)));
  const kept = drafts.filter((draft) => {
    const parent = parents.get(draft.subject);
    return parent === undefined || open.has(parent);
  });
  const left = new Set(kept.map(draftId));
  const split = kept.map((draft): Draft => {
    const parts = (splits.get(draftId(draft)) ?? []).map((part) => targetId("proposed", part.id)).filter((id) => left.has(id));
    return parts.length === 0 || draft.gap === "kind" ? draft : { ...draft, claimable: false, after: [...new Set([...(draft.after ?? []), ...parts.sort()])] };
  });
  // The list after of a proposal keeps the ids of closed targets, so only the open ids count here
  const claimable = (draft: Draft): boolean => draft.claimable && !(draft.after ?? []).some((id) => left.has(id));
  const large = split.filter((draft) => SPLIT_SIZES.includes(draft.size) && draft.gap !== "kind" && claimable(draft) && !splits.has(draftId(draft)));
  return [...split, ...large.map(splitDraft)];
}

/** This function gives the target to split the large target of a draft. */
function splitDraft(draft: Draft): Draft {
  const id = draftId(draft);
  return {
    subject: id,
    about: draft.about ?? [draft.subject],
    gap: "split-target",
    title: `Split into small targets: ${draft.title}`,
    home: ONTOLOGY_REPOSITORY,
    ...(draft.area !== undefined ? { area: draft.area } : {}),
    size: "S",
    claimable: true,
    acceptance: {
      text: `Proposals of the size XS or S together do the work of ${id}.`,
      checks: [
        `Two or more proposals have the attribute \`splits\` with the id ${id}.`,
        `Each check of ${id} is a check of a proposal of the split.`,
        "The list `after` of each proposal names the parts that come first.",
        "`pnpm canon check` and `pnpm canon targets --check` pass.",
      ],
    },
    why: `${id} has the size ${draft.size}. With small targets, more agents can work on it at the same time.`,
  };
}

/** A failure of a target kind: its program is not valid, or the program fails or gives no valid target at a record. */
export interface KindFailure {
  /** The id of the target kind. */
  readonly kind: string;
  /** The record where the program fails. A failure of the whole kind has no subject. */
  readonly subject?: string;
  readonly reason: string;
}

/** The options of the evaluation of the target kinds. */
export interface KindOptions {
  /** The target kinds to evaluate. The default is each live record of kind `target-kind` of the ontology. */
  readonly kinds?: readonly EntityRecord[];
  /** The time in milliseconds that each kind can use. The default is no limit. */
  readonly budgetMs?: number;
  /** The clock, in milliseconds. The default is `performance.now`. */
  readonly clock?: () => number;
  /**
   * With this option, the query does not read the trials: each target with a home is claimable, also the targets of a
   * refused kind. The gate of a pull request and the trial plan use it to count the targets of a kind.
   */
  readonly ignoreTrials?: boolean;
}

/** The targets of the target kinds, and the failures of the kinds. */
export interface KindTargets {
  readonly targets: readonly TargetRecord[];
  readonly failures: readonly KindFailure[];
}

/** The fields of the value of a program: the work of one target. */
const OUTPUT_FIELDS: readonly string[] = ["title", "home", "size", "acceptance", "why", "area"];

/** The work of one target that the program of a target kind gives. */
type KindOutput = Pick<TargetAttrs, "title" | "home" | "size" | "acceptance" | "why" | "area">;

/** This function gives the names of the fields of `value` that are not in `fields`. */
function extraFields(value: Readonly<Record<string, unknown>>, fields: readonly string[]): readonly string[] {
  return Object.keys(value).filter((key) => !fields.includes(key));
}

/**
 * This function reads the value of a program at one record: `false` for no target, or a record with the work of one
 * target. It gives the reason as a text when the value is not one of these.
 */
function outputOf(graph: Graph, value: unknown): KindOutput | false | string {
  if (value === false) return false;
  if (!isPlainObject(value)) return "The program gives a value that is not false and not a record.";
  const extra = extraFields(value, OUTPUT_FIELDS);
  if (extra.length > 0) return `The value of the program has the fields ${listOf(extra)}, which a target does not have.`;
  const title = textOf(value, "title") ?? "";
  const home = textOf(value, "home") ?? "";
  const size = textOf(value, "size") ?? "";
  const why = textOf(value, "why") ?? "";
  const area = value["area"];
  const acceptance = value["acceptance"];
  if (title === "") return "The value of the program has no title.";
  if (!/^[^/\s]+\/[^/\s]+$/u.test(home)) return `The home ${JSON.stringify(home)} is not a repository as owner/name.`;
  if (!(SIZES as readonly string[]).includes(size)) return `The size ${JSON.stringify(size)} is not one of ${SIZES.join(", ")}.`;
  if (why === "") return "The value of the program has no reason in the field why.";
  if (area !== undefined && (typeof area !== "string" || graph.byId.get(area)?.kind !== "area")) return `The area ${JSON.stringify(area)} is not the id of an area record.`;
  if (!isPlainObject(acceptance) || extraFields(acceptance, ["text", "checks"]).length > 0) return "The acceptance is not a record with the fields text and checks only.";
  const text = textOf(acceptance, "text") ?? "";
  const checks = textsOf(acceptance["checks"]);
  if (text === "") return "The acceptance has no text.";
  if (checks === undefined || checks.length === 0 || checks.includes("")) return "The checks of the acceptance are not a list of one or more texts.";
  return { title, home, size: size as Size, acceptance: { text, checks }, why, ...(typeof area === "string" ? { area } : {}) };
}

/** This function gives each live target kind of the graph. */
function kindsOf(graph: Graph): readonly EntityRecord[] {
  return [...graph.byId.values()].filter((record) => record.kind === "target-kind" && isLive(record));
}

/**
 * Rule kind: each target kind gives a target at each live record of its subject kind where its program gives a record.
 * When the subject is the id of a fact set, the records are the rows of the set, and each target is about the set.
 *
 * The target names the kind and its proposer. The trial record of the kind gives its state. A target of a live kind is
 * claimable when its home exists. In the state `trial`, only an open sample of the trial is claimable. A refused kind
 * gives no target. A failure at a record gives no target at that record.
 */
function kindRule(graph: Graph, kinds: readonly EntityRecord[], options: KindOptions): { drafts: Draft[]; failures: KindFailure[] } {
  const drafts: Draft[] = [];
  const failures: KindFailure[] = [];
  if (kinds.length === 0) return { drafts, failures };
  const records = [...graph.byId.values()].filter((record) => !NO_SUBJECT_KINDS.includes(record.kind) && isLive(record));
  const slugOf = (id: string): string => {
    const repository = graph.repositoryOf(id);
    return repository === undefined ? "" : graph.slug(repository);
  };
  const sets = new Map(
    kinds
      .map((kind) => textOf(kind.attrs, "subject") ?? "")
      .filter(isFactSubject)
      .map((subject) => [subject, factSubjectsOf(graph.byId.get(subject), subject)] as const),
  );
  const facts = [...sets.values()].flatMap((set) => (typeof set === "string" ? [] : set));
  const rows = kindSpace([...records, ...facts], graph.edges, graph.grammar.relations.map((relation) => relation.name), slugOf);
  const clock = options.clock ?? ((): number => performance.now());
  for (const kind of kinds) {
    const subject = textOf(kind.attrs, "subject") ?? "";
    const program = kindProgram(textOf(kind.attrs, "program") ?? "");
    if (!KIND_ID_PATTERN.test(kind.id)) {
      failures.push({ kind: kind.id, reason: "The id of the kind is not target-kind.<proposer in lower case>.<name>." });
      continue;
    }
    if (!program.ok) {
      failures.push({ kind: kind.id, reason: program.reason });
      continue;
    }
    const set = sets.get(subject);
    if (typeof set === "string") {
      failures.push({ kind: kind.id, reason: set });
      continue;
    }
    const proposer = textOf(kind.attrs, "proposer") ?? "";
    const status = options.ignoreTrials === true ? undefined : trialStatusOf(kind, readTrial(graph.byId.get(trialIdOf(kind.id))));
    if (status?.state === "refused") continue;
    const start = clock();
    for (const record of set ?? records) {
      if (set === undefined && !isKindIn(graph.grammar, record.kind, [subject])) continue;
      if (options.budgetMs !== undefined && clock() - start > options.budgetMs) {
        failures.push({ kind: kind.id, reason: `The kind needs more than ${String(options.budgetMs)} ms.` });
        break;
      }
      const value = evaluateKind(program.expr, rows, record.id);
      const output = value.ok ? outputOf(graph, value.value) : value.reason;
      if (output === false) continue;
      if (typeof output === "string") {
        failures.push({ kind: kind.id, subject: record.id, reason: output });
        continue;
      }
      const id = kindTargetId(kind.id, record.id);
      const open = status === undefined || status.state === "live" || status.open.has(id);
      drafts.push({
        ...output,
        id,
        subject: record.id,
        about: [set === undefined ? record.id : subject, kind.id],
        gap: "kind",
        claimable: open && graph.homeExists(output.home),
        ...(proposer !== "" ? { proposer } : {}),
        target_kind: kind.id,
      });
    }
  }
  return { drafts, failures };
}

/**
 * This function gives the target records of the drafts, in the order of `compareTargets`. A list `after` that a
 * person wrote keeps only the open targets, and a target with an open target in that list is not claimable.
 */
function recordsOf(drafts: readonly Draft[]): readonly TargetRecord[] {
  const open = new Set(drafts.map(draftId));
  return drafts
    .map(({ subject, id, about = [subject], after, settle = false, ...rest }): TargetRecord => {
      const kept = settle ? after?.filter((ref) => open.has(ref)) : after;
      const attrs = settle && kept !== undefined && kept.length > 0 ? { ...rest, claimable: false } : rest;
      return {
        id: id ?? targetId(attrs.gap, subject),
        kind: "target",
        attrs: kept === undefined || (settle && kept.length === 0) ? attrs : { ...attrs, after: kept },
        envelope: { derived: true },
        edges: about.map((to) => ({ type: "about", to })),
      };
    })
    .sort(compareTargets);
}

/**
 * This function gives the targets of the target kinds, and each failure of a kind. With the option `kinds`, it
 * evaluates only those kinds. The gate of a pull request evaluates its kinds over the records of the base branch.
 */
export function kindTargetsOf(ontology: Ontology, options: KindOptions = {}): KindTargets {
  const graph = new Graph(ontology);
  const { drafts, failures } = kindRule(graph, options.kinds ?? kindsOf(graph), options);
  return { targets: recordsOf(drafts), failures };
}

/** This function gives the order of two targets: the claimable targets first, then the smaller, then by id. */
export function compareTargets(a: TargetRecord, b: TargetRecord): number {
  if (a.attrs.claimable !== b.attrs.claimable) return a.attrs.claimable ? -1 : 1;
  const size = SIZES.indexOf(a.attrs.size) - SIZES.indexOf(b.attrs.size);
  if (size !== 0) return size;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * This function is the target query. It applies each rule to the records, and gives each target in the order of
 * `compareTargets`. It reads no record of kind target, so its result depends on the other records only. The targets
 * of the gap `kind` come from the target kinds of the ontology. A failure of a kind gives no target.
 */
export function targetsOf(ontology: Ontology): readonly TargetRecord[] {
  const graph = new Graph(ontology);
  const drafts = [
    ...buildFunction(graph),
    ...moveCopy(graph),
    ...findCopy(graph),
    ...firstRelease(graph),
    ...firstPackageAndRepository(graph),
    ...findHome(graph),
    ...computeProblem(graph),
    ...testGate(graph),
    ...proposed(graph),
    ...kindRule(graph, kindsOf(graph), {}).drafts,
  ];
  return recordsOf(splitTargets(graph, drafts));
}
