// The polite read of the URLs of the import: each request at the pace of its host, through polite-crawler/api.
import type { HomeAnswer } from "@mark1russell7/conventions";
import { errorMessage } from "@mark1russell7/text";
import { redactSecrets } from "@mark1russell7/text/redact";
import { fetchTransport, send, type Transport } from "polite-crawler/api";
import { HostScheduler, realClock } from "polite-crawler/politeness";

/** The answers for a list of URLs: the text of each URL, or the reason why there is no text. */
export type UrlAnswers = ReadonlyMap<string, HomeAnswer>;

/** A function that reads each URL and gives the answer for each URL. A fake of a test can give the answers at once. */
export type UrlFetch = (urls: readonly string[]) => UrlAnswers | Promise<UrlAnswers>;

/** The name of the client in each request. The repository is the contact. */
export const USER_AGENT = "canon-import/1 (+https://github.com/metrograph-labs/canon)";

/** The most requests in progress at one time. Each host has one request in progress at most. */
export const HOSTS_AT_ONCE = 4;

/** The name of each API in a message. Another host has its own name in the message. */
const SOURCES: Readonly<Record<string, string>> = { "api.github.com": "the GitHub API", "registry.npmjs.org": "the npm registry" };

/** The options of `politeFetch`. */
export interface PoliteFetchOptions {
  /** This value is a GitHub token. Only the requests to `api.github.com` send it, for the rate limit of a token. */
  readonly githubToken?: string | undefined;
  /** This function sends each request. The default is `fetchTransport` of `polite-crawler/api` with `USER_AGENT`. A test gives a fake. */
  readonly transport?: Transport | undefined;
}

/**
 * This function gives a fetch that reads each URL through `send` of `polite-crawler/api`. Each host has one request in
 * progress at most, and the policy of the crawler sets the rest between two requests of a host.
 *
 * - An answer 2xx gives its text. Another status gives the error `HTTP <status>`, as `githubFetch` of conventions does.
 *   The fetch follows no redirect.
 * - A request with no answer, or a stopped host, gives the text of the error. The text has no token.
 */
export function politeFetch(options: PoliteFetchOptions = {}): (urls: readonly string[]) => Promise<UrlAnswers> {
  const transport = options.transport ?? fetchTransport({ userAgent: USER_AGENT });
  const pace = { scheduler: new HostScheduler(realClock, HOSTS_AT_ONCE), now: realClock.now };
  const token = options.githubToken === undefined || options.githubToken === "" ? undefined : options.githubToken;
  const answerOf = async (url: string): Promise<HomeAnswer> => {
    const host = new URL(url).host;
    const secrets = host === "api.github.com" && token !== undefined ? [token] : [];
    const headers: Record<string, string> = secrets.length > 0 ? { accept: "application/vnd.github+json", authorization: `Bearer ${String(token)}` } : {};
    try {
      const { reply } = await send(pace, transport, {
        source: SOURCES[host] ?? host,
        host,
        what: url,
        exchange: { method: "GET", url, headers, body: null },
        secrets,
        redact: redactSecrets,
      });
      return reply.status >= 200 && reply.status < 300 ? { text: reply.body } : { error: `HTTP ${String(reply.status)}` };
    } catch (error) {
      return { error: redactSecrets(errorMessage(error), secrets) };
    }
  };
  return async (urls) => new Map(await Promise.all(urls.map(async (url) => [url, await answerOf(url)] as const)));
}
