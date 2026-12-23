// The ledger of the closed targets (roadmap C75). This module joins the history of the targets on main, the targets of
// the map and the merged pull requests of GitHub, and gives the records that the ledger does not have.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  type ClosedTarget,
  closedRecord,
  closedTargetsOf,
  CLOSED_KIND,
  kindStatesOf,
  type MapChange,
  newClosedTargets,
  type Ontology,
  type PastTarget,
  planWrite,
  type PullSearch,
  readTargetIndex,
  targetsOf,
  type WritePlan,
} from "@mark1russell7/canon-ontology";
import { textOf } from "@mark1russell7/optional/read";
import { type Git, readPastTargets } from "./target-history.ts";

/** The inputs of the ledger. */
export interface LedgerReads {
  readonly ontology: Ontology;
  readonly git: Git;
  /** The search of the merged pull requests of the accounts of the map. */
  readonly search: PullSearch;
  /**
   * The folder of a target index of an earlier map. A target of a target kind has no file, so the history of git does not
   * have it. The index gives these targets.
   */
  readonly before?: string | undefined;
  /** The commit of main that the import read, and the time of the read. */
  readonly change: MapChange;
}

/** The plan of the ledger: the new closed targets and the changes of the files. */
export interface LedgerPlan {
  readonly closed: readonly ClosedTarget[];
  readonly plan: WritePlan;
}

/** This function gives the repositories of the map, as owner/name. */
export function mapRepositoriesOf(ontology: Ontology): readonly string[] {
  return ontology.records.flatMap(({ record }) => {
    const [owner, name] = [textOf(record.attrs, "owner"), textOf(record.attrs, "name")];
    return record.kind === "repository" && owner !== undefined && name !== undefined ? [`${owner}/${name}`] : [];
  });
}

/** This function gives the accounts of the repositories, in order and one time each. */
export function mapOwnersOf(repositories: readonly string[]): readonly string[] {
  return [...new Set(repositories.map((repository) => repository.slice(0, repository.indexOf("/"))))].sort();
}

/** This function reads the targets of the index in the folder `folder`. A folder with no index throws. */
async function indexTargets(folder: string): Promise<ReadonlyMap<string, PastTarget>> {
  const read = (path: string): Promise<string | undefined> => Promise.resolve(existsSync(join(folder, path)) ? readFileSync(join(folder, path), "utf8") : undefined);
  const { targets } = await readTargetIndex(read, {}, Number.POSITIVE_INFINITY);
  return new Map(targets.map((target) => [target.id, { target }]));
}

/**
 * This function plans the ledger. The plan keeps each record that the ledger has, and adds one record for each target
 * that closed. It removes nothing, so a target that comes back keeps its record.
 */
export async function planLedger(root: string, reads: LedgerReads): Promise<LedgerPlan> {
  const { ontology, change } = reads;
  const records = ontology.records.map(({ record }) => record);
  const history = await readPastTargets(reads.git);
  const earlier = reads.before === undefined ? new Map<string, PastTarget>() : await indexTargets(reads.before);
  const from = new Date(history.from ?? Date.parse(change.at)).toISOString();
  const closed = newClosedTargets({
    // The history has the commit that took a target away, so it wins over the index
    past: new Map([...earlier, ...history.targets]),
    present: new Set(targetsOf(ontology).map((target) => target.id)),
    recorded: new Set(closedTargetsOf(records).map((one) => one.target)),
    kinds: kindStatesOf(records),
    repositories: mapRepositoriesOf(ontology),
    pulls: await reads.search(from, change.at),
    change,
  });
  const old = records.filter((record) => record.kind === CLOSED_KIND);
  return { closed, plan: planWrite(root, [...old, ...closed.map(closedRecord)], ontology.records, (record) => record.kind === CLOSED_KIND) };
}
