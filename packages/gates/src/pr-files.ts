// The paths that a pull request changes, from the REST API of GitHub. The target gate reads them, so that a pull request
// of a person does not change the folders that only the daily import writes.
import { readArray, textOf } from "@mark1russell7/optional/read";
import type { RestClient } from "@procedures/gh";

/** The most files that the API of GitHub lists for one pull request. */
export const FILES_MOST = 3_000;

/** The files of one page of the list. */
const PAGE = 100;

/** The result of the read of the files: the paths, or the reason that the read failed. */
export type FilesRead = { readonly ok: true; readonly paths: readonly string[] } | { readonly ok: false; readonly reason: string };

/**
 * This function reads the paths that the pull request `number` of the repository `repository` changes, with the old
 * path of each renamed file. The read fails when GitHub refuses a page, or lists fewer files than `expected`, the count
 * of the event. So a list that is not complete does not pass the gate.
 */
export async function readChangedFiles(client: Pick<RestClient, "request">, repository: string, number: number, expected: number, signal: AbortSignal): Promise<FilesRead> {
  if (expected > FILES_MOST) return { ok: false, reason: `The pull request changes ${String(expected)} files. The API of GitHub lists at most ${String(FILES_MOST)}, so the gate cannot read them.` };
  const paths: string[] = [];
  let files = 0;
  for (let page = 1; page <= FILES_MOST / PAGE; page += 1) {
    const answer = await client.request({ method: "GET", path: `/repos/${repository}/pulls/${String(number)}/files`, query: { per_page: String(PAGE), page: String(page) } }, signal);
    if (answer.status >= 400) return { ok: false, reason: `GitHub refused the list of the files of the pull request with the status ${String(answer.status)}.` };
    const items = readArray(answer.body, (item: unknown) => item) ?? [];
    for (const item of items) {
      const path = textOf(item, "filename");
      if (path === undefined) return { ok: false, reason: "GitHub listed a file of the pull request with no path." };
      files += 1;
      paths.push(path);
      const previous = textOf(item, "previous_filename");
      if (previous !== undefined) paths.push(previous);
    }
    if (items.length < PAGE) break;
  }
  if (files < expected) return { ok: false, reason: `GitHub listed ${String(files)} of the ${String(expected)} files of the pull request.` };
  return { ok: true, paths };
}
