// The gate of a target kind: the target gate evaluates each kind that a pull request adds or changes over the records of
// the base branch. A kind passes when it gives at least one target, fails at no record, and asks for no work twice.
import { type EntityRecord, kindTargetsOf, type Ontology, pathOfId, readFacts, readFactSet, targetsOf, workKey } from "@mark1russell7/canon-ontology";
import { isPlainObject } from "@mark1russell7/optional/read";
import { listOf } from "@mark1russell7/text/english";
import { changedRecordsOf, type FolderRecord, type KnownIds } from "./pr-target.ts";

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
 * This function adds the targets of the target kinds of the base ontology `base` to the known targets. These targets
 * have no file, so `readKnownIds` does not find them.
 */
export function withKindTargets(known: KnownIds, base: Ontology): KnownIds {
  const derived = targetsOf(base).filter((target) => target.attrs.gap === "kind").map((target) => target.id);
  return { ...known, targets: new Set([...known.targets, ...derived]) };
}

/** This function gives the report of the kinds: one line for each kind, then each problem. */
export function kindReportOf(verdict: KindVerdict): string {
  return ["### The target kinds", "", ...verdict.lines, "", ...(verdict.problems.length === 0 ? ["Each kind passes."] : verdict.problems)].join("\n");
}

/** This function gives a record of a pull request as an entity record. A record with no object of attributes gets an empty one. */
function entityOf(record: FolderRecord): EntityRecord {
  const envelope = (record as { readonly envelope?: unknown }).envelope;
  return { id: record.id, kind: record.kind, attrs: isPlainObject(record.attrs) ? record.attrs : {}, ...(isPlainObject(envelope) ? { envelope } : {}) } as EntityRecord;
}

/** The folder of the records of the fact sets, relative to the root of the repository. */
export const FACT_SET_FOLDER = "ontology/fact-set";

/**
 * This function gives the ontology of the base branch with the rows of its fact sets, and with the fact sets of the
 * pull request. A set that the checkout `head` adds or changes replaces the set of the base, with the rows of its file
 * in `head`. Thus a pull request can add a kind and the fact set that the kind reads.
 */
export async function withHeadFacts(base: Ontology, root: string, head: string | undefined): Promise<Ontology> {
  const facts = new Map(await readFacts(root, base.records));
  const sets = head === undefined ? [] : changedRecordsOf(root, head, FACT_SET_FOLDER, "fact-set").map(entityOf);
  if (head === undefined || sets.length === 0) return { ...base, facts };
  const ids = new Set(sets.map((set) => set.id));
  for (const set of sets) facts.set(set.id, await readFactSet(head, set));
  const records = [...base.records.filter(({ record }) => !ids.has(record.id)), ...sets.map((record) => ({ path: pathOfId(record.id), record }))];
  return { ...base, records, facts };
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
  return { lines, problems };
}
