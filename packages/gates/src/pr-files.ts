// The paths that a pull request changes, from the REST API of GitHub. The target gate reads them, so that a pull request
// of a person does not change the folders that only the daily import writes.
import { readArray, textOf } from "@mark1russell7/optional/read";
import { diagnostics } from "@mark1russell7/otel-ts/log";
import { type Clock, retry } from "@mark1russell7/service";
import { errorMessage } from "@mark1russell7/text";
import { type RestAnswer, type RestClient, RestRateError } from "@procedures/gh";

const log = diagnostics("@canon/gates");

/** The most files that the API of GitHub lists for one pull request. */
export const FILES_MOST = 3_000;

/** The files of one page of the list. */
const PAGE = 100;

/** The most tries of one page, when a try gets no answer of GitHub. */
export const FILES_TRIES = 3;

/** The wait before the second try of a page, in milliseconds. The wait before the third try is two times as long. */
export const FILES_WAIT_MS = 5_000;

/**
 * The time limit of the read of the files, in milliseconds. After a loopback address, the client looks the name of the host up
 * again for at most 30 seconds in each try. Three such tries and the two waits take at most 105 seconds. Thus the gate tells
 * the wrong address, and not a time-out.
 */
export const FILES_TIME_MS = 120_000;

/** The result of the read of the files: the paths, or the reason that the read failed. */
export type FilesRead = { readonly ok: true; readonly paths: readonly string[] } | { readonly ok: false; readonly reason: string };

/**
 * This function reads the paths that the pull request `number` of the repository `repository` changes, with the old
 * path of each renamed file. The read fails when GitHub refuses a page, or lists fewer files than `expected`, the count
 * of the event. So a list that is not complete does not pass the gate.
 *
 * A try with no answer of GitHub (a failed connection or a wrong address of the host) gets a new try, up to `FILES_TRIES`
 * tries for each page. A refusal of GitHub and the rate limit get no new try. Each failed try gives a log record, so
 * a fault that a new try hides stays visible. Tests replace the clock.
 */
export async function readChangedFiles(client: Pick<RestClient, "request">, repository: string, number: number, expected: number, signal: AbortSignal, clock?: Clock): Promise<FilesRead> {
  if (expected > FILES_MOST) return { ok: false, reason: `The pull request changes ${String(expected)} files. The API of GitHub lists at most ${String(FILES_MOST)}, so the gate cannot read them.` };
  const paths: string[] = [];
  let files = 0;
  for (let page = 1; page <= FILES_MOST / PAGE; page += 1) {
    const ask = async (attempt: number): Promise<RestAnswer> => {
      try {
        return await client.request({ method: "GET", path: `/repos/${repository}/pulls/${String(number)}/files`, query: { per_page: String(PAGE), page: String(page) } }, signal);
      } catch (error) {
        log.warn("a try of the list of the files got no answer", { page, attempt, error: errorMessage(error) });
        throw error;
      }
    };
    const answer = await retry(ask, {
      tries: FILES_TRIES,
      base: FILES_WAIT_MS,
      retryable: (error) => !(error instanceof RestRateError),
      signal,
      clock,
    });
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
