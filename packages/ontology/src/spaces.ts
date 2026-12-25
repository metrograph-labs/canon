// The spaces of canon: sets of repositories with the same guards and the same merge rule, the order of strictness of
// the spaces, the vet of one version of a less strict space, and the trust of a result (roadmap C50).
import { parsePurl } from "@mark1russell7/package-id";
import { booleanOf, isRecord, numberOf, recordOf } from "@mark1russell7/optional/read";
import { edgesOf, isLive } from "./grammar.ts";
import type { EntityRecord, Ontology } from "./types.ts";

/** The id of the space of the core: the homes of the map of homes. */
export const CORE_SPACE_ID = "space.core";

/** Each guard of a space, in the order of a report. */
export const GUARDS = ["ci", "security", "property", "mutation", "speed", "rigs", "pull-request", "review"] as const;

/** A guard of a space: a check that each change of a repository passes before the merge. */
export type Guard = (typeof GUARDS)[number];

/** The name of a merge rule. */
export type MergeRule = "open" | "checks" | "review";

/**
 * The merge rules of a space, each with the guards that it adds. `open`: each change merges. `checks`: a pull request
 * merges when its necessary checks pass. `review`: a person also approves the pull request.
 */
export const MERGE_RULES: Readonly<Record<MergeRule, readonly Guard[]>> = {
  open: [],
  checks: ["pull-request"],
  review: ["pull-request", "review"],
};

/** The guards that a repository shows in its necessary checks, each with the name of its check. */
const CHECK_OF_GUARD: Readonly<Partial<Record<Guard, string>>> = { ci: "CI OK", security: "Security OK" };

/** A space: its merge rule, its guards and the accounts that can own its repositories. */
export interface Space {
  readonly id: string;
  readonly title: string;
  readonly merge: MergeRule;
  /** Each guard of the space, with the guards of its merge rule, in the order of `GUARDS`. */
  readonly guards: readonly Guard[];
  /** The accounts that can own a repository of the space. With `undefined`, each account can own one. */
  readonly accounts: readonly string[] | undefined;
}

/** A vet: the guards that ran on one exact version of a package. */
export interface Vet {
  readonly id: string;
  /** The ids of the packages that the vet is about. */
  readonly packages: readonly string[];
  readonly version: string;
  /** The SHA-256 of the archive of the version. */
  readonly sha256: string;
  /** The hash of the archive in a lockfile of npm, when the record has it. */
  readonly integrity?: string | undefined;
  readonly guards: readonly Guard[];
}

/** The version of a package that a dependency pins: its number and the SHA-256 of its archive. */
export interface PinnedVersion {
  readonly version: string;
  readonly sha256: string;
}

/**
 * The verdict of a dependency on a package of another space. `as-strict`: the space of the package has each guard, so
 * the dependency needs no more checks. `vetted`: a vet of the version has each missing guard. `missing`: the guards of
 * `missing` did not run on the version.
 */
export interface DependencyVerdict {
  readonly verdict: "as-strict" | "vetted" | "missing";
  /** The guards that the space of the package does not have. */
  readonly missing: readonly Guard[];
  /** The id of the vet of a `vetted` verdict. */
  readonly vet?: string | undefined;
}

/** The trust of a result: the guards that each repository on its path has. */
export interface ResultTrust {
  readonly result: string;
  /** The ids or the names of the repositories of the path: the code of the result, and each package that it needs. */
  readonly repositories: readonly string[];
  /** The ids of the spaces of the path. */
  readonly spaces: readonly string[];
  /** The guards that each space of the path has. A repository with no space has no guard, so this list is then empty. */
  readonly guards: readonly Guard[];
  /** The repositories of the path that are in no space. */
  readonly outside: readonly string[];
}

/** The guards of the space of a repository that its last read does not show. */
export interface GuardGap {
  readonly repository: string;
  readonly space: string;
  readonly guards: readonly Guard[];
  /** True when no read of the gates tells the state of these guards. */
  readonly noRead: boolean;
}

/** This function gives guards with no copies, in the order of `GUARDS`. */
function inOrder(guards: Iterable<string>): readonly Guard[] {
  const set = new Set(guards);
  return GUARDS.filter((guard) => set.has(guard));
}

function textsOf(value: unknown): readonly string[] {
  return Array.isArray(value) ? value.filter((part) => typeof part === "string") : [];
}

/** This function reads a record of kind space. It gives `undefined` for a record with no valid merge rule. */
export function spaceOf(record: EntityRecord): Space | undefined {
  const { title, merge, guards, accounts } = record.attrs;
  if (record.kind !== "space" || typeof merge !== "string" || !Object.hasOwn(MERGE_RULES, merge)) return undefined;
  const rule = merge as MergeRule;
  return {
    id: record.id,
    title: typeof title === "string" ? title : record.id,
    merge: rule,
    guards: inOrder([...textsOf(guards), ...MERGE_RULES[rule]]),
    accounts: accounts === undefined ? undefined : textsOf(accounts),
  };
}

/** This function gives the live spaces of the ontology, by id. */
export function spacesOf(ontology: Pick<Ontology, "records">): ReadonlyMap<string, Space> {
  const spaces = new Map<string, Space>();
  for (const { record } of ontology.records) {
    const space = isLive(record) ? spaceOf(record) : undefined;
    if (space !== undefined) spaces.set(space.id, space);
  }
  return spaces;
}

/** This function gives the guards of `needed` that `had` does not have. */
export function missingGuards(needed: readonly Guard[], had: readonly Guard[]): readonly Guard[] {
  return inOrder(needed.filter((guard) => !had.includes(guard)));
}

/**
 * This function tells if a space is at least as strict as a second space: its guards include each guard of the second.
 * The order is partial. Of two spaces, each can have a guard that the other does not have.
 */
export function isAtLeastAsStrict(a: Pick<Space, "guards">, b: Pick<Space, "guards">): boolean {
  return missingGuards(b.guards, a.guards).length === 0;
}

/** This function gives the guards that each list has: the trust of a path through these spaces. No list gives no guard. */
export function commonGuards(lists: readonly (readonly Guard[])[]): readonly Guard[] {
  const [first = [], ...rest] = lists;
  return inOrder(first.filter((guard) => rest.every((list) => list.includes(guard))));
}

/** This function gives the live vets of the ontology. It leaves out a vet with no exact version. */
export function vetsOf(ontology: Pick<Ontology, "records">): readonly Vet[] {
  const vets: Vet[] = [];
  for (const { record } of ontology.records) {
    if (record.kind !== "vet" || !isLive(record)) continue;
    const { purl, sha256, integrity, guards } = record.attrs;
    const version = typeof purl === "string" ? parsePurl(purl)?.version : undefined;
    if (version === undefined || typeof sha256 !== "string" || !Array.isArray(guards)) continue;
    vets.push({
      id: record.id,
      packages: (record.edges ?? []).filter((edge) => edge.type === "about" && isLive(edge)).map((edge) => edge.to),
      version,
      sha256,
      ...(typeof integrity === "string" ? { integrity } : {}),
      guards: inOrder(guards.filter(isRecord).flatMap((row) => (typeof row["guard"] === "string" ? [row["guard"]] : []))),
    });
  }
  return vets;
}

/**
 * This function gives the guards that a vet must show for a dependency. The guard `pull-request` is not one of them: the
 * record of the vet goes through a pull request of canon.
 */
function vetNeeds(missing: readonly Guard[]): readonly Guard[] {
  return missing.filter((guard) => guard !== "pull-request");
}

/**
 * This function gives the verdict of a dependency of a package in the space `from` on a package in the space `to`. A
 * package with no space has no guard. A vet counts only for its own package, version and hash.
 */
export function dependencyVerdict(
  from: Pick<Space, "guards">,
  to: Pick<Space, "guards"> | undefined,
  dependency: { readonly package: string; readonly pin?: PinnedVersion | undefined },
  vets: readonly Vet[],
): DependencyVerdict {
  const missing = missingGuards(from.guards, to?.guards ?? []);
  if (missing.length === 0) return { verdict: "as-strict", missing };
  const { pin } = dependency;
  const vet = pin === undefined ? undefined : vets.find(
    (one) =>
      one.packages.includes(dependency.package) &&
      one.version === pin.version &&
      one.sha256 === pin.sha256 &&
      missingGuards(vetNeeds(missing), one.guards).length === 0,
  );
  return vet === undefined ? { verdict: "missing", missing } : { verdict: "vetted", missing, vet: vet.id };
}

/** This function gives the space of each repository that has one, by the id of the repository. */
export function spaceOfRepositories(ontology: Pick<Ontology, "records">): ReadonlyMap<string, Space> {
  const spaces = spacesOf(ontology);
  const found = new Map<string, Space>();
  for (const edge of edgesOf(ontology)) {
    const space = edge.type === "in-space" && isLive(edge) ? spaces.get(edge.to) : undefined;
    if (space !== undefined) found.set(edge.from, space);
  }
  return found;
}

/** The vet of one version of an npm package, in the form of the option `spaces` of `@mark1russell7/boundaries`. */
export interface ImportVet {
  readonly package: string;
  readonly version: string;
  /** The hash of the archive, as the field `integrity` of `pnpm-lock.yaml`. */
  readonly integrity: string;
  readonly guards: readonly Guard[];
}

/**
 * The spaces as data for the check of the imports of one repository. It is the option `spaces` of
 * `@mark1russell7/boundaries`, so the check of the repository needs no read of canon.
 */
export interface ImportPolicy {
  /** The id of the space of the repository. */
  readonly space: string;
  /** The guards of each space, by its id. */
  readonly guards: Readonly<Record<string, readonly Guard[]>>;
  /** The space of each npm package of the ontology, by the name of the package. `null` is no space. */
  readonly packages: Readonly<Record<string, string | null>>;
  readonly vets: readonly ImportVet[];
}

/** The facts of the ontology that each import policy needs. One read of the records gives them for all repositories. */
interface PolicyFacts {
  /** The space of each repository in a space, by the name `owner/name` in lower case. */
  readonly spaces: ReadonlyMap<string, Space>;
  readonly policy: Omit<ImportPolicy, "space">;
}

/** This function gives the facts of the import policies. It reads the records a fixed number of times, for any count of repositories. */
function policyFactsOf(ontology: Pick<Ontology, "records">): PolicyFacts {
  const members = spaceOfRepositories(ontology);
  const homes = new Map(edgesOf(ontology).filter((edge) => edge.type === "part-of" && isLive(edge)).map((edge) => [edge.from, edge.to]));
  const repositories = new Map<string, string>();
  const packages: [name: string, space: string | null][] = [];
  const nameOf = new Map<string, string>();
  for (const { record } of ontology.records) {
    if (record.kind === "repository" && !repositories.has(slugOf(record))) repositories.set(slugOf(record), record.id);
    const { name, registry, state } = record.attrs;
    if (record.kind !== "package" || !isLive(record) || registry !== "npm" || state === "planned" || typeof name !== "string") continue;
    nameOf.set(record.id, name);
    packages.push([name, members.get(homes.get(record.id) ?? "")?.id ?? null]);
  }
  const byName = <T>([a]: readonly [string, T], [b]: readonly [string, T]): number => (a < b ? -1 : a > b ? 1 : 0);
  return {
    spaces: new Map([...repositories].flatMap(([slug, id]): [string, Space][] => {
      const space = members.get(id);
      return space === undefined ? [] : [[slug, space]];
    })),
    policy: {
      guards: Object.fromEntries([...spacesOf(ontology).values()].map((space): [string, readonly Guard[]] => [space.id, space.guards]).sort(byName)),
      packages: Object.fromEntries(packages.sort(byName)),
      vets: vetsOf(ontology).flatMap(({ packages: about, version, integrity, guards }) =>
        integrity === undefined ? [] : about.flatMap((id) => {
          const name = nameOf.get(id);
          return name === undefined ? [] : [{ package: name, version, integrity, guards: inOrder([...guards, "pull-request"]) }];
        }),
      ),
    },
  };
}

/**
 * This function gives the import policy of the repository `owner/name`, or `undefined` when it is in no space. It names
 * the npm packages of the ontology that are not planned. A vet with no `integrity` is not in the policy, because a
 * lockfile cannot show that its version is the installed one. The guard `pull-request` is in each vet: the record of the
 * vet goes through a pull request of canon.
 */
export function importPolicyOf(ontology: Pick<Ontology, "records">, repository: string): ImportPolicy | undefined {
  const { spaces, policy } = policyFactsOf(ontology);
  const own = spaces.get(repository.toLowerCase());
  return own === undefined ? undefined : { space: own.id, ...policy };
}

/**
 * This function gives the import policy of each repository in a space, by its name `owner/name` in lower case. A policy
 * names only the packages that its repository cannot import without a vet, and their vets. `boundaries` makes no rule
 * for the other packages. So a new package of an equal space changes no policy, and no file in a home.
 *
 * All repositories of one space have the same policy, so the function makes one policy for each space. Its time grows
 * with the count of the records, not with the count of the repositories times the count of the records.
 */
export function importPoliciesOf(ontology: Pick<Ontology, "records">): Readonly<Record<string, ImportPolicy>> {
  const { spaces, policy } = policyFactsOf(ontology);
  const ofSpace = new Map([...new Set(spaces.values())].map((own): [Space, ImportPolicy] => {
    const packages = Object.fromEntries(
      Object.entries(policy.packages).filter(([, space]) => !isAtLeastAsStrict({ guards: space === null ? [] : (policy.guards[space] ?? []) }, own)),
    );
    return [own, { space: own.id, guards: policy.guards, packages, vets: policy.vets.filter((vet) => Object.hasOwn(packages, vet.package)) }];
  }));
  return Object.fromEntries([...spaces].sort(([a], [b]) => (a < b ? -1 : 1)).flatMap(([slug, own]) => {
    const one = ofSpace.get(own);
    return one === undefined ? [] : [[slug, one]];
  }));
}

/** This function gives the name `owner/name` of a repository record in lower case, because GitHub ignores the case. */
function slugOf(record: EntityRecord): string {
  return `${String(record.attrs["owner"])}/${String(record.attrs["name"])}`.toLowerCase();
}

/**
 * This function gives the trust of each live result, in the order of the ids. The path starts at the repository of the
 * code and at each function of the result. It follows the relations `part-of` and `depends-on`. The trust is the set of
 * guards that each repository of the path has, so the weakest space sets it.
 */
export function resultTrustOf(ontology: Ontology): readonly ResultTrust[] {
  const live = ontology.records.map(({ record }) => record).filter(isLive);
  const repositories = new Map(live.filter((record) => record.kind === "repository").map((record) => [slugOf(record), record.id]));
  const isRepository = new Set(repositories.values());
  const next = new Map<string, string[]>();
  for (const edge of edgesOf(ontology).filter(isLive)) {
    if (edge.type === "part-of" || edge.type === "depends-on") next.set(edge.from, [...(next.get(edge.from) ?? []), edge.to]);
  }
  const spaces = spaceOfRepositories(ontology);
  return live
    .filter((record) => record.kind === "result")
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((result) => {
      const slug = String(result.attrs["repository"]);
      const home = repositories.get(slug.toLowerCase()) ?? slug;
      // A set keeps its order and gives each value that the loop adds, so the walk visits each record one time.
      const walk = new Set([home, ...(result.edges ?? []).filter((edge) => edge.type === "about" && isLive(edge) && edge.to.startsWith("function.")).map((edge) => edge.to)]);
      for (const id of walk) for (const to of next.get(id) ?? []) walk.add(to);
      const path = [...walk].filter((id) => id === home || isRepository.has(id)).sort();
      return {
        result: result.id,
        repositories: path,
        spaces: [...new Set(path.flatMap((id) => spaces.get(id)?.id ?? []))].sort(),
        guards: commonGuards(path.map((id) => spaces.get(id)?.guards ?? [])),
        outside: path.filter((id) => !spaces.has(id)),
      };
    });
}

/**
 * This function gives the guards of a space that the last read of a repository does not show. The necessary checks show
 * `ci` and `security`. The test gates show `property`, `mutation`, `speed` and `rigs`. The merge rule of the branch shows
 * `pull-request` and `review`. A repository with each guard gives no row. A repository can give two rows: the guards that
 * the read does not find, and the guards that have no read.
 */
export function guardGapsOf(ontology: Ontology): readonly GuardGap[] {
  const spaces = spaceOfRepositories(ontology);
  const gaps: GuardGap[] = [];
  for (const { record } of ontology.records) {
    const space = spaces.get(record.id);
    if (space === undefined) continue;
    const read = record.attrs["test_gates"];
    const checks = isRecord(read) && Array.isArray(read["necessary_checks"]) ? textsOf(read["necessary_checks"]) : undefined;
    const gates = isRecord(read) && isRecord(read["gates"]) ? read["gates"] : {};
    const rule = recordOf(read, "merge_rule");
    const shown = (guard: Guard): boolean => {
      if (guard === "pull-request") return booleanOf(rule, "pull_request") === true;
      if (guard === "review") return booleanOf(rule, "pull_request") === true && (numberOf(rule, "approvals") ?? 0) > 0;
      const check = CHECK_OF_GUARD[guard];
      if (check !== undefined) return checks?.includes(check) === true;
      const gate = gates[guard];
      return isRecord(gate) && gate["necessary"] === true;
    };
    const isRead = (guard: Guard): boolean => (guard === "pull-request" || guard === "review" ? rule !== undefined : checks !== undefined);
    const hidden = space.guards.filter((guard) => !shown(guard));
    for (const noRead of [false, true]) {
      const guards = hidden.filter((guard) => isRead(guard) !== noRead);
      if (guards.length > 0) gaps.push({ repository: record.id, space: space.id, guards, noRead });
    }
  }
  // The sort is stable, so the two rows of a repository keep their order.
  return gaps.sort((a, b) => (a.repository < b.repository ? -1 : a.repository > b.repository ? 1 : 0));
}

/** A problem of the spaces: the id of its record and the text. */
export interface SpaceProblem {
  readonly id: string;
  readonly message: string;
}

/**
 * This function examines the spaces and the vets:
 *
 * - An account of the space owns each repository of the space.
 * - The list of guards of a space does not name a guard of the merge rules.
 * - A vet has a package URL with an exact version, and it is about the package of that URL.
 * - A package that depends on a package of a less strict space has a vet of that package with each missing guard.
 */
export function spaceProblems(ontology: Ontology): readonly SpaceProblem[] {
  const problems: SpaceProblem[] = [];
  const records = new Map(ontology.records.map(({ record }) => [record.id, record]));
  const spaces = spaceOfRepositories(ontology);
  for (const [id, space] of spaces) {
    const owner = String(records.get(id)?.attrs["owner"]);
    if (space.accounts !== undefined && !space.accounts.some((account) => account.toLowerCase() === owner.toLowerCase())) {
      problems.push({ id, message: `The account ${owner} is not an account of ${space.id}. Add it to the accounts of the space, or put the repository in a different space.` });
    }
  }
  for (const { record } of ontology.records) {
    if (record.kind === "space") {
      const named = textsOf(record.attrs["guards"]).filter((guard) => guard === "pull-request" || guard === "review");
      if (named.length > 0) problems.push({ id: record.id, message: `The merge rule gives the guard ${named.join(" and ")}. Remove it from the list of guards, and choose the merge rule.` });
    }
    if (record.kind !== "vet") continue;
    const purl = typeof record.attrs["purl"] === "string" ? parsePurl(record.attrs["purl"]) : undefined;
    if (purl?.version === undefined) {
      problems.push({ id: record.id, message: "The package URL of the vet has no exact version." });
      continue;
    }
    const about = (record.edges ?? []).filter((edge) => edge.type === "about");
    const named = about.map((edge) => records.get(edge.to)?.attrs["purl"]).map((text) => (typeof text === "string" ? parsePurl(text) : undefined));
    if (about.length !== 1 || named[0]?.type !== purl.type || named[0].namespace !== purl.namespace || named[0].name !== purl.name) {
      problems.push({ id: record.id, message: "A vet is about one package: the package of its package URL." });
    }
  }
  const vets = vetsOf(ontology);
  const edges = edgesOf(ontology).filter(isLive);
  const repositoryOf = new Map(edges.filter((edge) => edge.type === "part-of").map((edge) => [edge.from, edge.to]));
  for (const edge of edges) {
    if (edge.type !== "depends-on" || records.get(edge.from)?.kind !== "package") continue;
    const from = spaces.get(repositoryOf.get(edge.from) ?? "");
    if (from === undefined) continue;
    const missing = missingGuards(from.guards, spaces.get(repositoryOf.get(edge.to) ?? "")?.guards ?? []);
    if (missing.length === 0 || vets.some((vet) => vet.packages.includes(edge.to) && missingGuards(vetNeeds(missing), vet.guards).length === 0)) continue;
    problems.push({ id: edge.from, message: `${edge.to} is not in a space with the guards ${missing.join(", ")} of ${from.id}. Add a vet of one version of it with these guards.` });
  }
  return problems;
}
