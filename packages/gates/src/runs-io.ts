// The effects of the runs (roadmap C19): the client of GitHub, the read for the site, and the store of an export.
// The logic is in `runs.ts`.
import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { errorMessage } from "@mark1russell7/text";
import type { TracesExport } from "@mark1russell7/otel-ts/otlp";
import { arrayOf } from "@mark1russell7/optional/read";
import { createRestClient } from "@procedures/gh";
import { type ExportEffects, readRuns, type RunsClient, type RunsRead, RUNS_REPOSITORY } from "./runs.ts";
import { type CallCountSink, type MeteredClient, meteredClient, type MeterOptions } from "./runs-meter.ts";

/** The longest time of the read of the site, in milliseconds. */
export const SITE_READ_MS = 60_000;

/** The longest time of one request to the store, in milliseconds. */
export const STORE_REQUEST_MS = 10_000;

/** This function gives a client of the API of GitHub with a token. The client puts the token in no error text. */
export function githubClient(token: string, userAgent: string): RunsClient {
  return createRestClient({ token, userAgent });
}

/**
 * This function gives a client of the runs with a meter. The GraphQL calls count under the caller name `by`.
 * A budget under the floor stops the next call. The user agent of the requests is `by` too.
 */
export function meteredGithubClient(token: string, options: MeterOptions): MeteredClient {
  return meteredClient(createRestClient({ token, userAgent: options.by }), options);
}

/**
 * This function gives a count sink that appends each record as one JSON line to the file `path`. It makes the folder of the
 * file first. The format is the one that the count file of `@procedures/gh/conditional-get` has.
 */
export function fileCountSink(path: string): CallCountSink {
  return async (record) => {
    await mkdir(dirname(path), { recursive: true });
    await appendFile(path, `${JSON.stringify(record)}\n`);
  };
}

/**
 * This function gives the runs for a build of the site. With no `GITHUB_TOKEN`, or when GitHub refuses the read, it
 * gives no runs and a note. Thus a failed read does not stop the build, and the page tells why it has no runs.
 */
export async function siteRuns(env: Readonly<Record<string, string | undefined>>, now: () => number = Date.now): Promise<RunsRead> {
  const token = env["GITHUB_TOKEN"] ?? "";
  if (token === "") return { repository: RUNS_REPOSITORY, readAt: now(), runs: [], complete: false, note: "The build had no token of GitHub, so it read no runs." };
  try {
    // The build has no count file. The meter still stops the read under the floor, and the page tells it.
    return await readRuns(meteredGithubClient(token, { by: "canon-site" }), RUNS_REPOSITORY, { signal: AbortSignal.timeout(SITE_READ_MS), now });
  } catch (error) {
    return { repository: RUNS_REPOSITORY, readAt: now(), runs: [], complete: false, note: `The read of the runs failed: ${errorMessage(error)}` };
  }
}

/** This error tells that the store refused a request of an export. */
export class StoreError extends Error {
  override readonly name = "StoreError";
}

/**
 * This function gives the effects of an export to an otel-sink at `endpoint`, for example `http://127.0.0.1:4328`.
 * The query `GET /api/trace` tells if the sink has a trace, and `POST /v1/traces` sends a body of OTLP JSON.
 * The two paths come after the path of `endpoint`. An endpoint that is not a URL gives a `StoreError`.
 */
export function sinkOf(endpoint: string, fetcher: typeof fetch = fetch): Pick<ExportEffects, "has" | "send"> {
  // The URL API joins the paths in linear time. A regular expression for the last slashes took quadratic time.
  const root = endpoint.endsWith("/") ? endpoint : `${endpoint}/`;
  if (!URL.canParse(root)) throw new StoreError(`The endpoint ${endpoint} is not a URL, for example http://127.0.0.1:4328.`);
  const url = (path: string): string => new URL(path, root).href;
  return {
    async has(traceId) {
      const answer = await fetcher(url(`api/trace?id=${traceId}`), { signal: AbortSignal.timeout(STORE_REQUEST_MS) });
      if (!answer.ok) throw new StoreError(`The store refused the query of a trace with the status ${String(answer.status)}.`);
      return (arrayOf(await answer.json(), "spans", (span) => span) ?? []).length > 0;
    },
    async send(body: TracesExport) {
      const answer = await fetcher(url("v1/traces"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(STORE_REQUEST_MS),
      });
      if (!answer.ok) throw new StoreError(`The store refused the traces with the status ${String(answer.status)}.`);
    },
  };
}
