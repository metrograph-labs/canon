// The count of the targets of a target kind as a notice of the check run `Target named` (roadmap C118). The gate writes
// the notice, and a tool reads it with the REST API of GitHub. The two directions are here, so that the text has one
// owner. This module uses no API of Node.js.
import { arrayOf, numberOf, readArray, textOf } from "@mark1russell7/optional/read";
import { escapeWorkflowData, escapeWorkflowProperty } from "@mark1russell7/text";
import { KIND_ID_PATTERN } from "./kinds.ts";
import { ONTOLOGY_REPOSITORY } from "./targets.ts";

/** The name of the check run of the target gate. */
export const TARGET_CHECK = "Target named";

/** The title of the notice of one kind. A tool finds the notices of the counts by this title. */
export const KIND_NOTICE_TITLE = "Targets of a target kind";

/** The count of the targets of a kind that a pull request adds or changes, over the records of the base branch. */
export interface KindNotice {
  /** The id of the target kind. */
  readonly kind: string;
  /** The count of the targets that the kind gives. */
  readonly targets: number;
  /** The count of those targets whose home exists. */
  readonly homed: number;
}

/** The pattern of the text of a notice. */
const NOTICE_TEXT = /^(target-kind\.[a-z0-9.-]+) gives (\d{1,9}) targets over the records of the base branch, (\d{1,9}) with a home\.$/u;

/** This function gives the text of the notice of one kind. */
export function kindNoticeText(notice: KindNotice): string {
  return `${notice.kind} gives ${String(notice.targets)} targets over the records of the base branch, ${String(notice.homed)} with a home.`;
}

/**
 * This function gives the workflow command that writes the notice of one kind, or undefined when the id of the kind is
 * not valid. The id comes from a pull request, so an id with other text does not go into a command.
 */
export function kindNoticeCommand(notice: KindNotice): string | undefined {
  if (!KIND_ID_PATTERN.test(notice.kind)) return undefined;
  return `::notice title=${escapeWorkflowProperty(KIND_NOTICE_TITLE)}::${escapeWorkflowData(kindNoticeText(notice))}`;
}

/** This function reads the count of a kind from one annotation of a check run, or gives undefined for each other annotation. */
export function readKindNotice(annotation: unknown): KindNotice | undefined {
  if (textOf(annotation, "annotation_level") !== "notice" || textOf(annotation, "title") !== KIND_NOTICE_TITLE) return undefined;
  const [, kind = "", targets = "", homed = ""] = NOTICE_TEXT.exec(textOf(annotation, "message") ?? "") ?? [];
  return KIND_ID_PATTERN.test(kind) ? { kind, targets: Number(targets), homed: Number(homed) } : undefined;
}

/**
 * This function reads the counts of the kinds of a pull request from the newest check run of the target gate. The
 * function `get` gives the parsed body of the answer to a path of the REST API, and it throws when GitHub refuses the
 * read. The result is undefined when the gate did not complete at that commit.
 *
 * @remarks A workflow of a pull request can also write a check run with this name. Use a count as a fact for a reader,
 * not as the decision of a gate.
 *
 * @param sha - The commit at the head of the pull request.
 * @param get - The read of one path, for example `/repos/owner/name/check-runs/1/annotations`.
 * @param repository - The repository as owner/name. The default is the repository of the ontology.
 */
export async function readKindNotices(sha: string, get: (path: string) => Promise<unknown>, repository: string = ONTOLOGY_REPOSITORY): Promise<readonly KindNotice[] | undefined> {
  const query = new URLSearchParams({ check_name: TARGET_CHECK, status: "completed", filter: "latest" });
  const runs = arrayOf(await get(`/repos/${repository}/commits/${encodeURIComponent(sha)}/check-runs?${query.toString()}`), "check_runs", (run) => numberOf(run, "id")) ?? [];
  if (runs.length === 0) return undefined;
  const annotations = await get(`/repos/${repository}/check-runs/${String(Math.max(...runs))}/annotations?per_page=100`);
  return (readArray(annotations, (annotation) => annotation) ?? []).flatMap((annotation) => readKindNotice(annotation) ?? []);
}
