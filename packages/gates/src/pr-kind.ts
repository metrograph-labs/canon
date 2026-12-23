// The gate of a target kind: the target gate evaluates each kind that a pull request adds or changes over the records of
// the base branch. A kind passes when it gives at least one target, fails at no record, and asks for no work twice.
import { type EntityRecord, factSubjectsOf, isFactSubject, isKindIn, isLive, type KindNotice, kindTargetId, kindTargetPrefix, kindTargetsOf, type Ontology, targetsOf, workKey } from "@mark1russell7/canon-ontology";
import { isPlainObject, textOf } from "@mark1russell7/optional/read";
import { listOf } from "@mark1russell7/text/english";
import type { FolderRecord, KnownIds } from "./pr-target.ts";

/** The time in milliseconds that the gate gives to the evaluation of one kind. */
export const KIND_BUDGET_MS = 20_000;

/** The most kinds that one pull request adds or changes. */
export const KINDS_PER_PULL_REQUEST = 1;

/** The most records that a problem names. */
export const KIND_SHOWN = 3;

/** The result of the gate for the kinds of one pull request. */
export interface KindVerdict {
  /** One line for each kind: its id and the count of its targets. */
  readonly lines: readonly string[];
  /** The counts of each kind. The gate writes them as notices of its check run, and a tool reads them there. */
  readonly counts: readonly KindNotice[];
  /** One sentence for each problem. */
  readonly problems: readonly string[];
}

/** The options of the gate of the kinds. */
export interface KindGateOptions {
  /** The time in milliseconds for each kind. The default is `KIND_BUDGET_MS`. */
  readonly budgetMs?: number;
  /** The clock, in milliseconds. */
  readonly clock?: () => number;
}

/** The start of the id of each target that a target kind makes. */
export const KIND_TARGET_PREFIX = "target.kind.";

/**
 * This function tells why no target kind of the ontology `base` gives the target `id`, in one or two sentences. The id
 * has the name of its kind and the name of its record. The first missing part is the reason: the kind, the record or
 * the gap. A refused kind gives no target, and a program can fail at the record.
 */
export function noKindTargetReason(base: Ontology, id: string): string {
  const records = base.records.map(({ record }) => record);
  const kind = records.find((record) => record.kind === "target-kind" && isLive(record) && id.startsWith(kindTargetPrefix(record.id)));
  if (kind === undefined) return "No target kind of the base branch has an id that agrees with it.";
  const subject = textOf(kind.attrs, "subject") ?? "";
  const facts = isFactSubject(subject);
  const subjects = facts ? factSubjectsOf(records.find((candidate) => candidate.id === subject), subject) : records.filter((candidate) => isLive(candidate) && isKindIn(base.grammar, candidate.kind, [subject]));
  if (typeof subjects === "string") return subjects;
  const record = subjects.find((candidate) => kindTargetId(kind.id, candidate.id) === id);
  if (record === undefined && facts) return `The target kind \`${kind.id}\` reads each row of \`${subject}\`, and no row agrees with the id. A row of work that is done is not in the set.`;
  if (record === undefined) return `The target kind \`${kind.id}\` reads each record of kind ${subject}, and no live record of that kind agrees with the id.`;
  const { targets, failures } = kindTargetsOf(base, { kinds: [kind], ignoreTrials: true, budgetMs: KIND_BUDGET_MS });
  if (targets.some((target) => target.id === id)) return `The target kind \`${kind.id}\` did not pass its trial, so none of its targets is open.`;
  const failure = failures.find((candidate) => candidate.subject === record.id || candidate.subject === undefined);
  if (failure !== undefined) return `The program of the target kind \`${kind.id}\` fails at the record \`${record.id}\`: ${failure.reason}`;
  return `The record \`${record.id}\` has no gap at this time: the program of the target kind \`${kind.id}\` gives false for it.`;
}

/**
 * This function adds the targets of the target kinds of the base ontology `base` to the known targets. These targets
 * have no file, so `readKnownIds` does not find them. For each id of `named` that no kind gives, it also adds the reason.
 */
export function withKindTargets(known: KnownIds, base: Ontology, named: readonly string[] = []): KnownIds {
  const derived = targetsOf(base).filter((target) => target.attrs.gap === "kind").map((target) => target.id);
  const targets = new Set([...known.targets, ...derived]);
  const missing = [...new Set(named)].filter((id) => id.startsWith(KIND_TARGET_PREFIX) && !targets.has(id));
  return { ...known, targets, reasons: new Map(missing.map((id) => [id, noKindTargetReason(base, id)])) };
}

/** This function gives the report of the kinds: one line for each kind, then each problem. */
export function kindReportOf(verdict: KindVerdict): string {
  return ["### The target kinds", "", ...verdict.lines, "", ...(verdict.problems.length === 0 ? ["Each kind passes."] : verdict.problems)].join("\n");
}

/** This function gives a record of a pull request as an entity record. A record with no object of attributes gets an empty one. */
function entityOf(record: FolderRecord): EntityRecord {
  return { id: record.id, kind: record.kind, attrs: isPlainObject(record.attrs) ? record.attrs : {} } as EntityRecord;
}

/** This function gives the first `KIND_SHOWN` parts of a list, and the count of the other parts. */
function shown(parts: readonly string[]): string {
  const rest = parts.length - KIND_SHOWN;
  return listOf(rest > 0 ? [...parts.slice(0, KIND_SHOWN), `${String(rest)} more`] : parts);
}

/**
 * This function examines the kinds that a pull request adds or changes, over the ontology `base` of the base branch.
 * The base ontology has the old version of a changed kind. The work of its old targets does not count as other work.
 * A new or changed kind starts in trial, so the gate counts the targets with a home, not the claimable targets.
 */
export function checkKinds(base: Ontology, kinds: readonly FolderRecord[], options: KindGateOptions = {}): KindVerdict {
  const lines: string[] = [];
  const counts: KindNotice[] = [];
  const problems: string[] = [];
  if (kinds.length > KINDS_PER_PULL_REQUEST) {
    problems.push(`The pull request adds or changes the target kinds ${listOf(kinds.map((kind) => kind.id))}. A pull request adds or changes one kind, so that the gate and the review read one query.`);
  }
  const changed = new Set(kinds.map((kind) => kind.id));
  const work = new Map<string, string>();
  for (const target of targetsOf(base)) if (target.attrs.target_kind === undefined || !changed.has(target.attrs.target_kind)) work.set(workKey(target.attrs.home, target.attrs.acceptance), target.id);
  for (const kind of kinds) {
    const { targets, failures } = kindTargetsOf(base, { kinds: [entityOf(kind)], ignoreTrials: true, budgetMs: options.budgetMs ?? KIND_BUDGET_MS, ...(options.clock === undefined ? {} : { clock: options.clock }) });
    const homed = targets.filter((target) => target.attrs.claimable).length;
    counts.push({ kind: kind.id, targets: targets.length, homed });
    lines.push(`- Kind \`${kind.id}\`: ${String(targets.length)} targets over the records of the base branch, ${String(homed)} with a home. The kind starts in trial, so only the samples that the daily import draws are claimable.`);
    const whole = failures.filter((failure) => failure.subject === undefined);
    const atRecords = failures.filter((failure) => failure.subject !== undefined);
    for (const failure of whole) problems.push(`The target kind \`${kind.id}\` is not valid: ${failure.reason}`);
    if (atRecords.length > 0) {
      problems.push(`The program of \`${kind.id}\` fails at ${String(atRecords.length)} records: ${shown(atRecords.map((failure) => `${failure.subject ?? ""} (${failure.reason})`))}. Give false for a record with no target, and use ifError for a field that a record can lack.`);
    }
    if (whole.length === 0 && atRecords.length === 0 && targets.length === 0) {
      problems.push(`The target kind \`${kind.id}\` gives no target over the records of the base branch. Propose a kind when its subject records have gaps.`);
    }
    const same: string[] = [];
    const own = new Map<string, string>();
    for (const target of targets) {
      const key = workKey(target.attrs.home, target.attrs.acceptance);
      const other = work.get(key) ?? own.get(key);
      if (other !== undefined) same.push(`${target.id} and ${other}`);
      own.set(key, target.id);
    }
    if (same.length > 0) {
      problems.push(`The target kind \`${kind.id}\` asks for the work of other targets: ${shown(same)}. The acceptance of each target names its record, so two targets do not have one key of work.`);
    }
  }
  return { lines, counts, problems };
}
