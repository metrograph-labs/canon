// The time gate of a record (roadmap C38). The field `observed_at` of a record tells when its author read the facts.
// The read comes after the commit that it reads, and before the head commit of the pull request that adds the record.
// The core is pure: the times of the commits come from the caller.
import { isRecord } from "@mark1russell7/optional/read";

/** The read of one record: its id, its time and the commit that it reads. */
export interface RecordRead {
  readonly id: string;
  /** The value of `envelope.observed_at`, or `undefined` when the record has no time of a read. */
  readonly observedAt: string | undefined;
  /** The commit that the record reads, from `attrs.commit`. */
  readonly commit: string | undefined;
  /** The repository of that commit, as `owner/name`. */
  readonly repository: string | undefined;
}

/** The times of the commits around a read, as ISO 8601 texts. */
export interface CommitTimes {
  /** The time of the head commit of the pull request. */
  readonly head: string;
  /** The time of the commit that the record reads, or `undefined` when the record reads no commit. */
  readonly read?: string | undefined;
}

const text = (value: unknown): string | undefined => (typeof value === "string" && value.length > 0 ? value : undefined);

/** This pattern matches the id of a repository record: `repository.<owner>.<name>`. A GitHub owner has no dot. */
const REPOSITORY_ID = /^repository\.([A-Za-z0-9][A-Za-z0-9-]*)\.([A-Za-z0-9._-]+)$/;

/**
 * This function gives the repository of the commit of a record. A result record names it in `attrs.repository`. Another
 * record names it with an edge `about` or `part-of` to a repository record.
 */
function repositoryOf(attrs: Record<string, unknown>, edges: unknown): string | undefined {
  const named = text(attrs["repository"]);
  if (named !== undefined) return named;
  if (!Array.isArray(edges)) return undefined;
  for (const edge of edges) {
    if (!isRecord(edge) || (edge["type"] !== "about" && edge["type"] !== "part-of")) continue;
    const match = REPOSITORY_ID.exec(text(edge["to"]) ?? "");
    if (match !== null) return `${match[1] ?? ""}/${match[2] ?? ""}`;
  }
  return undefined;
}

/** This function gives the read of the record `raw`, the parsed JSON of the file `file`. */
export function readOfRecord(raw: unknown, file: string): RecordRead {
  if (!isRecord(raw)) throw new Error(`${file}: the record is not a JSON object.`);
  const attrs = isRecord(raw["attrs"]) ? raw["attrs"] : {};
  const envelope = isRecord(raw["envelope"]) ? raw["envelope"] : {};
  const commit = text(attrs["commit"]);
  return {
    id: text(raw["id"]) ?? file,
    observedAt: text(envelope["observed_at"]),
    commit,
    repository: commit === undefined ? undefined : repositoryOf(attrs, raw["edges"]),
  };
}

/**
 * This function gives each problem of the time of the read `read`. The time is not later than the head commit of the
 * pull request, and not earlier than the commit that the record reads. A record with no time has no problem.
 */
export function timeProblems(read: RecordRead, times: CommitTimes): string[] {
  if (read.observedAt === undefined) return [];
  const observed = Date.parse(read.observedAt);
  if (Number.isNaN(observed)) return [`${read.id}: observed_at "${read.observedAt}" is not a time.`];
  const problems: string[] = [];
  if (observed > Date.parse(times.head)) {
    problems.push(`${read.id}: observed_at ${read.observedAt} is later than the head commit of the pull request (${times.head}). A read comes before the commit that adds it.`);
  }
  if (times.read !== undefined && observed < Date.parse(times.read)) {
    problems.push(`${read.id}: observed_at ${read.observedAt} is earlier than the commit ${read.commit ?? ""} that it reads (${times.read}).`);
  }
  return problems;
}
