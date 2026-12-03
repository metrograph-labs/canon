// The time gate of a record (roadmap C38). The field `observed_at` of a record tells when its author read the facts.
// The read comes after the commit that it reads, and before GitHub gets the pull request that adds the record.
// The client sets the date of a commit, so the upper bound is a time that GitHub sets. The core is pure: the times come
// from the caller.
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

/** The bounds of the time of a read, as ISO 8601 texts. */
export interface ReadBounds {
  /** The time that GitHub sets when it gets the head of the pull request: `updated_at` of the event. */
  readonly notAfter: string;
  /** The time of the commit that the record reads, or `undefined` when the record reads no commit. */
  readonly read?: string | undefined;
}

/** The difference of the clocks that the gate permits after `notAfter`: 2 minutes. */
export const CLOCK_SKEW_MS = 120_000;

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
 * This function gives each problem of the time of the read `read`. The time is not later than `notAfter` plus
 * `CLOCK_SKEW_MS`, and not earlier than the commit that the record reads. A record with no time has no problem.
 */
export function timeProblems(read: RecordRead, times: ReadBounds): string[] {
  if (read.observedAt === undefined) return [];
  const observed = Date.parse(read.observedAt);
  if (Number.isNaN(observed)) return [`${read.id}: observed_at "${read.observedAt}" is not a time.`];
  const problems: string[] = [];
  const notAfter = Date.parse(times.notAfter);
  if (Number.isNaN(notAfter)) throw new Error(`The upper bound "${times.notAfter}" is not a time.`);
  if (observed > notAfter + CLOCK_SKEW_MS) {
    problems.push(`${read.id}: observed_at ${read.observedAt} is later than the time when GitHub got the pull request (${times.notAfter}). A read comes before its push.`);
  }
  if (times.read !== undefined && observed < Date.parse(times.read)) {
    problems.push(`${read.id}: observed_at ${read.observedAt} is earlier than the commit ${read.commit ?? ""} that it reads (${times.read}).`);
  }
  return problems;
}
