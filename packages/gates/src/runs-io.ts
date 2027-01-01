// The effects of the runs (roadmap C19): the client of GitHub, the read for the site, and the store of an export.
// The logic is in `runs.ts`.
import { setTimeout as pause } from "node:timers/promises";
import { errorMessage } from "@mark1russell7/text";
import type { TracesExport } from "@mark1russell7/otel-ts/otlp";
import { arrayOf, booleanOf, numberOf, textOf } from "@mark1russell7/optional/read";
import { createRestClient, RestRateError } from "@procedures/gh";
import { createGraphqlMeter, GraphqlFloorError, type GraphqlMeter, type GraphqlMeterOptions } from "@procedures/gh/graphql-meter";
import { type ExportEffects, readRuns, type RunsClient, type RunsRead, RunsReadError, RUNS_REPOSITORY } from "./runs.ts";

/** The longest time of the read of the site, in milliseconds. */
export const SITE_READ_MS = 60_000;

/** The most tries of the read of the site, when a try gets no answer of GitHub. */
export const SITE_READ_TRIES = 3;

/** The wait before the next try of the read of the site, in milliseconds. */
export const SITE_READ_WAIT_MS = 5_000;

/** The longest time of one request to the store, in milliseconds. */
export const STORE_REQUEST_MS = 10_000;

/** This function gives a client of the API of GitHub with a token. The client puts the token in no error text. */
export function githubClient(token: string, userAgent: string): RunsClient {
  return createRestClient({ token, userAgent });
}

/** A client of the runs with the counts of its meter. */
export type MeteredClient = RunsClient & Pick<GraphqlMeter, "stats" | "flush">;

/**
 * This function gives a client of the runs with the GraphQL meter of `@procedures/gh`. The GraphQL calls count under the
 * caller name `by`. A budget under the floor stops the next call. The user agent of the requests is `by` too.
 * The option `transport` sends the exchanges. Tests replace it.
 */
export function meteredGithubClient(token: string, options: GraphqlMeterOptions): MeteredClient {
  const meter = createGraphqlMeter(options);
  const client = createRestClient({ token, userAgent: options.by, transport: meter.transport });
  return { request: client.request, stats: meter.stats, flush: meter.flush };
}

/** This function gives the last good read of the runs, or `undefined` when there is none. It does not throw. */
export type LastGoodRuns = () => Promise<RunsRead | undefined>;

/** This function gives the address of a file of the deployed site of the repository `owner/name` on GitHub Pages. */
export function pagesUrlOf(repository: string, file: string): string {
  const [owner = "", name = ""] = repository.split("/");
  return `https://${owner.toLowerCase()}.github.io/${name}/${file}`;
}

/**
 * This function gives the last good read of the runs from the `runs.json` that the last deploy of the site serves at `url`.
 * A good read has the runs of `RUNS_REPOSITORY`, a time, and no note. A body with another form, a status that is not 200
 * and a failed fetch give `undefined`.
 */
export function lastGoodRunsAt(url: string, fetcher: typeof fetch = fetch): LastGoodRuns {
  return async () => {
    try {
      const answer = await fetcher(url, { signal: AbortSignal.timeout(STORE_REQUEST_MS) });
      if (!answer.ok) return undefined;
      const body: unknown = await answer.json();
      const runs = arrayOf(body, "runs", (run) => run);
      const readAt = numberOf(body, "readAt");
      if (textOf(body, "repository") !== RUNS_REPOSITORY || runs === undefined || runs.length === 0 || readAt === undefined || textOf(body, "note") !== undefined) return undefined;
      return { repository: RUNS_REPOSITORY, readAt, runs: runs as RunsRead["runs"], complete: booleanOf(body, "complete") ?? false };
    } catch {
      return undefined;
    }
  };
}

/** This function tells if GitHub gave an answer that refuses the read, or if the floor of the meter held it. */
function isRefusal(error: unknown): boolean {
  return error instanceof RunsReadError || error instanceof GraphqlFloorError || error instanceof RestRateError;
}

/**
 * This function gives the runs for a build of the site. With no `GITHUB_TOKEN`, or when GitHub refuses the read, it
 * gives no runs and a note. Thus a failed read does not stop the build, and the page tells why it has no runs.
 *
 * When the floor of the meter holds the read (GitHub has fewer than 1,000 GraphQL calls left), the build gives the
 * read from `lastGood` when it has one. That read keeps its own time, so the page tells how old the runs are. The site
 * check does not fail because the budget of the other sessions is low. `clientOf` gives the client from the token. Tests
 * replace it.
 *
 * A try with no answer of GitHub (a failed connection or a wrong address of the host) gets a new try after `wait`, up to
 * `SITE_READ_TRIES` tries. The limit `signal` (`SITE_READ_MS`) holds for all tries together. After a loopback address, one try
 * can use almost all of it. When the limit stops a later try, the note has the error of the try before it. When no try got
 * an answer, the build also gives the read from `lastGood`. A refusal of GitHub gets no new try and no old read, because the
 * owner must see it.
 */
export async function siteRuns(env: Readonly<Record<string, string | undefined>>, now: () => number = Date.now, lastGood?: LastGoodRuns, clientOf: (token: string) => RunsClient = (token) => meteredGithubClient(token, { by: "canon-site" }), wait: (ms: number) => Promise<unknown> = pause, signal: AbortSignal = AbortSignal.timeout(SITE_READ_MS)): Promise<RunsRead> {
  const token = env["GITHUB_TOKEN"] ?? "";
  if (token === "") return { repository: RUNS_REPOSITORY, readAt: now(), runs: [], complete: false, note: "The build had no token of GitHub, so it read no runs." };
  try {
    // The build has no count file. The meter still stops the read under the floor, and the page tells it.
    let last: unknown;
    for (let tries = 1; ; tries += 1) {
      try {
        return await readRuns(clientOf(token), RUNS_REPOSITORY, { signal, now });
      } catch (error) {
        if (isRefusal(error)) throw error;
        // A try that the limit stops tells only of the limit. The error of the try before it tells the cause.
        if (signal.aborted) throw last ?? error;
        if (tries >= SITE_READ_TRIES) throw error;
        last = error;
        await wait(SITE_READ_WAIT_MS);
      }
    }
  } catch (error) {
    if ((error instanceof GraphqlFloorError || !isRefusal(error)) && lastGood !== undefined) {
      const kept = await lastGood();
      if (kept !== undefined) return kept;
    }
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
