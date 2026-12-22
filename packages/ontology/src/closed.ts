// The ledger of the closed targets. Each closed target has one record: its size, its home, the pull request that closed
// it and the commit of main that took it off the map. The points and the done count of the site read these records.
import { textOf } from "@mark1russell7/optional/read";
import { INSIDE_ASSOCIATIONS } from "./live.ts";
import { namesOf } from "./names.ts";
import { SIZES, type Size, type TargetRecord } from "./targets.ts";
import { teamLogins } from "./team.ts";
import type { TrialState } from "./trials.ts";
import type { EntityRecord } from "./types.ts";

/** The kind of the records of the ledger. */
export const CLOSED_KIND = "closed";

/** The relations of an author to a repository, as GitHub gives them. */
const ASSOCIATIONS: readonly string[] = ["OWNER", "MEMBER", "COLLABORATOR", "CONTRIBUTOR", "FIRST_TIME_CONTRIBUTOR", "FIRST_TIMER", "MANNEQUIN", "NONE"];

/** A merged pull request, as the search of GitHub gives it. */
export interface MergedPull {
  /** The repository of the pull request, as owner/name. */
  readonly repository: string;
  /** The GitHub login of the author. */
  readonly author: string;
  /** This field is `true` when the author is a bot. */
  readonly bot: boolean;
  /** The relation of the author to the repository, for example `OWNER` or `CONTRIBUTOR`. */
  readonly association: string;
  /** The time of the merge, as an ISO 8601 text. */
  readonly mergedAt: string;
  readonly url: string;
  readonly body: string;
}

/** The change of main that took a target off the map: its commit and its time, as an ISO 8601 text. */
export interface MapChange {
  readonly commit: string;
  readonly at: string;
}

/** A target that a version of the map had. */
export interface PastTarget {
  /** The last version of the target. */
  readonly target: TargetRecord;
  /** The change that took the target off the map. With no value, the last version of main still has the target. */
  readonly left?: MapChange;
}

/** One closed target of the ledger. */
export interface ClosedTarget {
  /** The id of the target. */
  readonly target: string;
  readonly title: string;
  readonly size: Size;
  /** The kind of gap of the target. */
  readonly gap: string;
  /** The home of the target, as owner/name. */
  readonly home: string;
  /** The id of the target kind that made the target. Only a target of the gap `kind` has it. */
  readonly targetKind?: string;
  /** The login of the proposer of the target or of its kind. */
  readonly proposer?: string;
  /** The URL of the pull request that closed the target. */
  readonly pr: string;
  /** The GitHub login of the author of the pull request. */
  readonly author: string;
  /** The relation of the author to the repository of the pull request at the time of the read. */
  readonly association: string;
  /** The time of the merge, as an ISO 8601 text. */
  readonly mergedAt: string;
  /** The change of main that took the target off the map. */
  readonly left: MapChange;
}

/** This function gives the id of the ledger record of a target: `closed.` and the id of the target with no `target.`. */
export function closedIdOf(target: string): string {
  return `${CLOSED_KIND}.${target.replace(/^target\./u, "")}`;
}

/** This function gives the ledger record of a closed target. The keys keep one order. */
export function closedRecord(closed: ClosedTarget): EntityRecord {
  return {
    id: closedIdOf(closed.target),
    kind: CLOSED_KIND,
    attrs: {
      target: closed.target,
      title: closed.title,
      size: closed.size,
      gap: closed.gap,
      home: closed.home,
      ...(closed.targetKind === undefined ? {} : { target_kind: closed.targetKind }),
      ...(closed.proposer === undefined ? {} : { proposer: closed.proposer }),
      pr: closed.pr,
      author: closed.author,
      association: closed.association,
      merged: closed.mergedAt,
      left: closed.left.at,
      commit: closed.left.commit,
    },
  };
}

/** This function gives the closed target of a ledger record, or `undefined` for a record that is not a valid one. */
export function readClosed(record: EntityRecord): ClosedTarget | undefined {
  if (record.kind !== CLOSED_KIND) return undefined;
  const text = (name: string): string | undefined => textOf(record.attrs, name);
  const [target, title, gap, home, pr, author, association, mergedAt, at, commit] = ["target", "title", "gap", "home", "pr", "author", "association", "merged", "left", "commit"].map(text);
  const size = SIZES.find((one) => one === text("size"));
  if (target === undefined || title === undefined || size === undefined || gap === undefined || home === undefined || pr === undefined) return undefined;
  if (author === undefined || association === undefined || mergedAt === undefined || at === undefined || commit === undefined) return undefined;
  const targetKind = text("target_kind");
  const proposer = text("proposer");
  return { target, title, size, gap, home, ...(targetKind === undefined ? {} : { targetKind }), ...(proposer === undefined ? {} : { proposer }), pr, author, association, mergedAt, left: { commit, at } };
}

/** This function gives the closed targets of the records, in the order of their merges. */
export function closedTargetsOf(records: readonly EntityRecord[]): readonly ClosedTarget[] {
  return records.flatMap((record) => readClosed(record) ?? []).sort((a, b) => Date.parse(a.mergedAt) - Date.parse(b.mergedAt) || (a.target < b.target ? -1 : 1));
}

/**
 * This function tells if the team of canon closed a target. The team has its accounts. It also has the owners, the
 * members and the collaborators of the repository of the pull request.
 */
export function closedByTeam(closed: Pick<ClosedTarget, "author" | "association">, team: readonly string[] = teamLogins()): boolean {
  return INSIDE_ASSOCIATIONS.includes(closed.association) || team.some((login) => login.toLowerCase() === closed.author.toLowerCase());
}

/** The facts that give the new records of the ledger. */
export interface LedgerInput {
  /** Each target that a version of the map had, by its id. */
  readonly past: ReadonlyMap<string, PastTarget>;
  /** The ids of the targets that the map has at this time. */
  readonly present: ReadonlySet<string>;
  /** The ids of the targets that the ledger has. */
  readonly recorded: ReadonlySet<string>;
  /** The state of each target kind, by its id. */
  readonly kinds: ReadonlyMap<string, TrialState>;
  /** The repositories of the map, as owner/name. */
  readonly repositories: readonly string[];
  readonly pulls: readonly MergedPull[];
  /** The change of this read. A target that leaves the map in this read gets it. */
  readonly change: MapChange;
}

/**
 * This function gives the closed targets that the ledger does not have. Such a target was in a version of the map, and the
 * map no longer has it. A merged pull request of a repository of the map names it. One pull request closes
 * at most one target: the first target of its body that a map had. The first merge closes the target, and a bot closes
 * no target.
 *
 * A target of a kind also leaves the map when the kind is refused or retired. Thus such a target gives no record.
 */
export function newClosedTargets(input: LedgerInput): readonly ClosedTarget[] {
  const repositories = new Set(input.repositories.map((repository) => repository.toLowerCase()));
  const pulls = input.pulls.filter((pull) => !pull.bot && repositories.has(pull.repository.toLowerCase())).sort((a, b) => Date.parse(a.mergedAt) - Date.parse(b.mergedAt));
  const closed = new Map<string, ClosedTarget>();
  for (const pull of pulls) {
    const id = namesOf(pull.body).find((name) => name.kind === "target" && (input.present.has(name.id) || input.past.has(name.id)))?.id;
    if (id === undefined || input.present.has(id) || input.recorded.has(id) || closed.has(id)) continue;
    const past = input.past.get(id);
    if (past === undefined) continue;
    const { title, size, gap, home, target_kind: targetKind, proposer } = past.target.attrs;
    const state = targetKind === undefined ? "live" : input.kinds.get(targetKind);
    if (state === undefined || state === "refused") continue;
    closed.set(id, {
      target: id,
      title,
      size,
      gap,
      home,
      ...(targetKind === undefined ? {} : { targetKind }),
      ...(proposer === undefined ? {} : { proposer }),
      pr: pull.url,
      author: pull.author,
      association: ASSOCIATIONS.includes(pull.association) ? pull.association : "NONE",
      mergedAt: pull.mergedAt,
      left: past.left ?? input.change,
    });
  }
  return [...closed.values()];
}
