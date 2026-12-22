// The meter of the GraphQL reads of the runs: a caller name, a count of the calls, and a floor of the budget.
// The reads of the runs go to `POST /graphql`. The count of GitHub for that resource is not the count of the REST reads, so a
// loop that reads many pages can use the budget of the other sessions. The meter counts each call under the caller name, and it
// refuses the next call when the budget of the GraphQL resource is under the floor. The home of this logic is the entry
// `@procedures/gh/conditional-get`: its record, its floor and its hold have these shapes. That entry serves only GET reads
// of the core resource, so this module covers the GraphQL calls until the home does. The shapes here match the home.
import { numberOf, recordOf } from "@mark1russell7/optional/read";
import type { RestClient } from "@procedures/gh";

/** The default floor: under 1,000 calls left in the window, the meter makes no more GraphQL calls. */
export const GRAPHQL_FLOOR = 1000;

/** The default time between two count records: one minute. */
export const COUNT_EVERY_MS = 60_000;

/** The count of the calls of one caller name in a time span. A meter adds `calls` for each `by`. */
export interface CallCountRecord {
  /** This time is the start of the span, as an ISO text. */
  readonly from: string;
  /** This time is the end of the span, as an ISO text. */
  readonly at: string;
  readonly by: string;
  readonly calls: number;
  /** This count is always 0 for GraphQL, which has no answer 304. The field keeps the format of the count file. */
  readonly notModified: number;
}

/** A sink takes each count record. A failed write does not stop a read. */
export type CallCountSink = (record: CallCountRecord) => void | Promise<void>;

/** The record of a call that the floor held back. */
export interface GraphqlHold {
  readonly by: string;
  readonly remaining: number;
  readonly floor: number;
  /** This time is the end of the window, as an ISO text, or `null` when the budget gave none. */
  readonly reset: string | null;
}

/** This error tells that the floor held back a GraphQL call. The call did not start. */
export class GraphqlFloorError extends Error {
  override readonly name = "GraphqlFloorError";
  readonly hold: GraphqlHold;
  constructor(hold: GraphqlHold) {
    const until = hold.reset === null ? "" : ` until ${hold.reset}`;
    super(`The GitHub GraphQL budget has ${String(hold.remaining)} calls left${until}, under the floor of ${String(hold.floor)}. The next read of ${hold.by} waits.`);
    this.hold = hold;
  }
}

/** The budget of the GraphQL resource: the calls left, and the end of the window in epoch seconds. */
export interface GraphqlBudget {
  readonly remaining: number;
  readonly reset: number | null;
}

/** This function reads the GraphQL budget from the body of `GET /rate_limit`, or gives `undefined` for a body with no budget. */
export function graphqlBudgetOf(body: unknown): GraphqlBudget | undefined {
  const graphql = recordOf(recordOf(body, "resources"), "graphql");
  const remaining = numberOf(graphql, "remaining");
  if (remaining === undefined || !Number.isSafeInteger(remaining) || remaining < 0) return undefined;
  const reset = numberOf(graphql, "reset");
  return { remaining, reset: reset !== undefined && Number.isSafeInteger(reset) && reset > 0 ? reset : null };
}

/** The part of a REST client that the meter needs: the requests, and the counts of the client. */
export type MeterableClient = Pick<RestClient, "request" | "state">;

/** The options of `meteredClient`. */
export interface MeterOptions {
  /** This text is the caller name. The count records and the holds carry it. */
  readonly by: string;
  /** This count is the floor of the GraphQL budget. The default is `GRAPHQL_FLOOR`, and 0 turns the guard off. */
  readonly floor?: number | undefined;
  /** This sink gets the count records. With no sink, the meter only counts. */
  readonly sink?: CallCountSink | undefined;
  /** This time is the span of one count record, in milliseconds. The default is `COUNT_EVERY_MS`. */
  readonly countEveryMs?: number | undefined;
  /** This function gets each hold of the floor before the error. */
  readonly onHold?: ((hold: GraphqlHold) => void) | undefined;
  /** This clock gives the time in milliseconds. The default is `Date.now`. */
  readonly now?: (() => number) | undefined;
}

/** The counts of a metered client since its start. */
export interface MeterStats {
  /** This count is the GraphQL exchanges that the client sent. */
  readonly calls: number;
  /** This count is the calls that the floor held back. */
  readonly holds: number;
  /** This count is the last GraphQL budget that the meter knows, or `null` before the first read. */
  readonly remaining: number | null;
}

/** A client of the runs with a meter. It has the method of the runs client, and the counts. */
export interface MeteredClient extends Pick<RestClient, "request"> {
  /** This method gives the counts of the meter. */
  stats(): MeterStats;
  /** This method writes the count record of the open span to the sink, if the span has a call. */
  flush(): Promise<CallCountRecord | null>;
}

const iso = (ms: number): string => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

/**
 * This function wraps a client of GitHub with a meter for its `POST /graphql` requests. Other requests pass through with
 * no count. Before the first GraphQL call, the meter reads `GET /rate_limit`, which GitHub does not count. A failed read of
 * the budget turns the floor off until the first answer gives the calls left. Use `flush` after the reads.
 * It throws a `TypeError` or a `RangeError` for options that are not valid.
 */
export function meteredClient(client: MeterableClient, options: MeterOptions): MeteredClient {
  const by = options.by;
  if (typeof by !== "string" || by.trim() === "" || /[\r\n]/.test(by)) throw new TypeError("The caller name of a meter is not a text on one line.");
  const floor = options.floor ?? GRAPHQL_FLOOR;
  const countEveryMs = options.countEveryMs ?? COUNT_EVERY_MS;
  for (const [name, value] of [["floor", floor], ["count span", countEveryMs]] as const) {
    if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`The ${name} of a meter is not a whole number of 0 or more.`);
  }
  const now = options.now ?? Date.now;
  let budget: GraphqlBudget | undefined;
  let budgetRead = false;
  let calls = 0;
  let holds = 0;
  let span = { from: now(), calls: 0 };

  const write = async (): Promise<CallCountRecord | null> => {
    const open = span;
    const at = now();
    span = { from: at, calls: 0 };
    if (open.calls === 0) return null;
    const record: CallCountRecord = { from: iso(open.from), at: iso(at), by, calls: open.calls, notModified: 0 };
    try {
      await options.sink?.(record);
    } catch {
      // A failed count write does not stop a read.
    }
    return record;
  };

  const readBudget = async (signal: AbortSignal): Promise<void> => {
    budgetRead = true;
    try {
      const answer = await client.request({ method: "GET", path: "/rate_limit" }, signal);
      if (answer.status === 200) budget = graphqlBudgetOf(answer.body);
    } catch {
      // With no read of the budget, the first answer of a GraphQL call gives the calls left.
    }
  };

  /** This function gives the hold of the floor, or `undefined` when the call can start. */
  const holdOf = (): GraphqlHold | undefined => {
    if (floor === 0 || budget === undefined) return undefined;
    // A window that ended has a new budget. The next answer tells it.
    if (budget.reset !== null && budget.reset * 1000 <= now()) return undefined;
    if (budget.remaining >= floor) return undefined;
    return { by, remaining: budget.remaining, floor, reset: budget.reset === null ? null : iso(budget.reset * 1000) };
  };

  return {
    async request(request, signal) {
      if (request.method !== "POST" || request.path !== "/graphql") return client.request(request, signal);
      if (!budgetRead) await readBudget(signal);
      const hold = holdOf();
      if (hold !== undefined) {
        holds += 1;
        try {
          options.onHold?.(hold);
        } catch {
          // The hold works without its record.
        }
        throw new GraphqlFloorError(hold);
      }
      const before = client.state().sent;
      try {
        return await client.request(request, signal);
      } finally {
        // The client counts an exchange when it sends it, also when the exchange gets no answer.
        const state = client.state();
        const sent = Math.max(0, state.sent - before);
        calls += sent;
        span.calls += sent;
        // The last answer of this client is the GraphQL answer, so its `x-ratelimit-remaining` is the GraphQL budget.
        if (sent > 0 && state.remaining !== null) {
          const reset = budget?.reset ?? null;
          budget = { remaining: state.remaining, reset: reset !== null && reset * 1000 > now() ? reset : null };
        }
        if (options.sink !== undefined && now() - span.from >= countEveryMs) await write();
      }
    },
    stats: () => ({ calls, holds, remaining: budget?.remaining ?? null }),
    flush: write,
  };
}
