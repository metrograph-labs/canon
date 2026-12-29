// The closes of the claimable targets of canon, with the class of the account that merged each one (roadmap C116). The
// measured share and a trial count a close by the same rule: a person who did not write the pull request merged it.
import { type MergedPull, mergeCloses, type MergerClass, mergerClassOf, namesOf, type PullSearch, type TargetClose, type TargetSpan } from "@mark1russell7/canon-ontology";

/** The class of a merger, or `unknown` when GitHub does not give the account. */
export type CloseClass = MergerClass | "unknown";

/** The closes of the targets of canon. */
export interface TargetCloses {
  /** The targets that a person closed. */
  readonly closed: ReadonlySet<string>;
  /** The count of the targets with a merged pull request, by the class of the merger. A target with two classes counts for the first that closes it. */
  readonly classes: Readonly<Record<CloseClass, number>>;
}

/** The reads of GitHub that the closes need. */
export interface CloseReads {
  readonly search: PullSearch;
  /** This function adds the merger to each close. */
  readonly mergers: (closes: readonly TargetClose[]) => Promise<readonly TargetClose[]>;
}

/** This function gives a close for each target of `left` that a pull request names. A bot closes no target. */
export function closesOfPull(pull: MergedPull, left: ReadonlySet<string>): readonly TargetClose[] {
  if (pull.bot) return [];
  const { repository, author, mergedAt, url } = pull;
  return namesOf(pull.body).flatMap(({ kind, id }) => (kind === "target" && left.has(id) ? [{ target: id, repository, author, mergedAt, url }] : []));
}

/** This function gives the class of the merger of a close. */
export function classOfClose({ author, mergedBy, repository }: Pick<TargetClose, "author" | "mergedBy" | "repository">): CloseClass {
  return mergerClassOf({ author, mergedBy, owner: repository.slice(0, repository.indexOf("/")) }) ?? "unknown";
}

/** This function reads the closes of the spans that have an end, up to the time `now`. */
export async function readTargetCloses(spans: readonly TargetSpan[], { search, mergers }: CloseReads, now: number): Promise<TargetCloses> {
  const left = new Set(spans.filter((span) => span.end !== undefined).map((span) => span.target));
  const first = spans.reduce((least, span) => Math.min(least, span.start), now);
  const pulls = await search(new Date(first).toISOString(), new Date(now).toISOString());
  const byTarget = new Map<string, CloseClass>();
  for (const close of await mergers(pulls.flatMap((pull) => closesOfPull(pull, left)))) {
    const merger = classOfClose(close);
    const old = byTarget.get(close.target);
    if (old === undefined || (!closes(old) && closes(merger))) byTarget.set(close.target, merger);
  }
  const classes: Record<CloseClass, number> = { owner: 0, person: 0, bot: 0, agent: 0, unknown: 0 };
  for (const merger of byTarget.values()) classes[merger] += 1;
  return { closed: new Set([...byTarget].filter(([, merger]) => closes(merger)).map(([target]) => target)), classes };
}

/** This function tells if a close of the class counts. */
function closes(merger: CloseClass): boolean {
  return merger !== "unknown" && mergeCloses(merger);
}
