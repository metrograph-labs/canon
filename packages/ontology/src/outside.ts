// The use of canon from outside (roadmap C24): the stars, the pull requests in each home, the agents, the closed targets
// and the homes of other people. The reads go through the polite fetch of the import, and the counts are pure functions.
import { OWNERS } from "@mark1russell7/conventions";
import { numberOf, readArray, recordOf, textOf } from "@mark1russell7/optional/read";
import { closedByTeam, closedTargetsOf } from "./closed.ts";
import { GITHUB_API, LIVE_PAGE, LIVE_PAGES, type LiveItems, liveNumbersOf, type OutsideNumbers, readLive } from "./live.ts";
import type { UrlFetch } from "./polite.ts";
import { ONTOLOGY_REPOSITORY } from "./targets.ts";
import { TEAM, teamLogins } from "./team.ts";
import type { EntityRecord } from "./types.ts";

/** The apps that open pull requests in the homes for the team. Their pull requests are not a use of canon. */
const TEAM_APPS: readonly string[] = ["renovate", "dependabot", "github-actions"];

/** The use of canon by people who are not of the team. */
export interface OutsideUse {
  /** The logins of the people who gave the repository of canon a star, in order. */
  readonly stars: readonly string[];
  /** The counts of the pull requests from outside, in all repositories of the owners of the map. */
  readonly pulls: OutsideNumbers;
  /** The logins with a claim or a pull request on canon, in order. */
  readonly agents: readonly string[];
  /** The people who closed a target of the ledger, each login one time, in order. */
  readonly closers: readonly string[];
  /** This count is the targets of the ledger that people from outside closed. */
  readonly closed: number;
  /** The home repositories of the map with an owner who is not of the team, as owner/name. */
  readonly homes: readonly string[];
  /** This value is false when a list of GitHub was longer than the read, so a count can be low. */
  readonly complete: boolean;
}

/** The answers of GitHub for the counts. */
export interface OutsideReads {
  /** The people of the list of stars. */
  readonly stars: LiveItems;
  /** The items of the search of the pull requests. */
  readonly pulls: LiveItems;
  /** The issues of the target board. */
  readonly issues: LiveItems;
  /** The pull requests of canon. */
  readonly canonPulls: LiveItems;
}

/** This function gives the texts in order, each one time. */
function inOrder(texts: Iterable<string>): readonly string[] {
  return [...new Set(texts)].sort();
}

/** This function gives the words of the search of the pull requests that no account and no app of the team wrote. */
export function outsidePullQuery(): string {
  const owners = OWNERS.map((owner) => `user:${owner.login}`);
  const team = TEAM.map((account) => (account.kind === "app" ? `app/${account.login.replace(/\[bot\]$/u, "")}` : account.login));
  return ["is:pr", "is:public", ...owners, ...[...team, ...TEAM_APPS.map((name) => `app/${name}`)].map((author) => `-author:${author}`)].join(" ");
}

/** This function gives the use from outside, from the answers of GitHub and the records of the ontology. */
export function outsideUseOf(reads: OutsideReads, records: readonly EntityRecord[], team: readonly string[] = teamLogins()): OutsideUse {
  const isTeam = (login: string): boolean => team.some((one) => one.toLowerCase() === login.toLowerCase());
  const owners = new Set(OWNERS.map((owner) => owner.login.toLowerCase()));
  const closed = closedTargetsOf(records).filter((one) => !closedByTeam(one, team));
  // An item of the search has the time of its merge in `pull_request`, and an item of a list has it at the top
  const items = reads.pulls.items.map((item) => ({ ...(typeof item === "object" ? item : {}), merged_at: textOf(recordOf(item, "pull_request"), "merged_at") }));
  const canon = liveNumbersOf(reads.issues, reads.canonPulls, team);
  return {
    stars: inOrder(reads.stars.items.flatMap((user) => textOf(user, "login") ?? []).filter((login) => !isTeam(login))),
    pulls: liveNumbersOf({ items: [], complete: true }, { items, complete: true }, team).outside,
    agents: canon.agents,
    closers: inOrder(closed.map((one) => one.author)),
    closed: closed.length,
    homes: inOrder(
      records.flatMap((record) => {
        const { owner, name } = record.attrs;
        const isHome = record.kind === "repository" && (record.edges ?? []).some((edge) => edge.type === "home-of");
        return isHome && typeof owner === "string" && typeof name === "string" && !owners.has(owner.toLowerCase()) ? [`${owner}/${name}`] : [];
      }),
    ),
    complete: canon.complete && reads.stars.complete && reads.pulls.complete,
  };
}

/** This function reads the use from outside. It throws when GitHub refuses a read, because a part of the counts is not a valid read. */
export async function readOutsideUse(fetch: UrlFetch, records: readonly EntityRecord[]): Promise<OutsideUse> {
  const get = async (url: string): Promise<unknown> => {
    const answer = (await fetch([url])).get(url);
    if (answer === undefined || "error" in answer) throw new Error(`GitHub gave no answer for ${url}: ${answer?.error ?? "no answer"}`);
    return JSON.parse(answer.text) as unknown;
  };
  const pages = async (urlOf: (page: number) => string, read: (body: unknown) => { readonly items: readonly unknown[]; readonly total?: number | undefined }): Promise<LiveItems> => {
    const items: unknown[] = [];
    for (let page = 1; page <= LIVE_PAGES; page += 1) {
      const got = read(await get(urlOf(page)));
      items.push(...got.items);
      if (got.items.length < LIVE_PAGE) return { items, complete: got.total === undefined || items.length >= got.total };
    }
    return { items, complete: false };
  };
  const listOf = (body: unknown): readonly unknown[] => readArray(body, (item) => item) ?? [];
  const query = (page: number, more: Readonly<Record<string, string>> = {}): string => new URLSearchParams({ ...more, per_page: String(LIVE_PAGE), page: String(page) }).toString();
  return outsideUseOf(
    {
      stars: await pages((page) => `${GITHUB_API}/repos/${ONTOLOGY_REPOSITORY}/stargazers?${query(page)}`, (body) => ({ items: listOf(body) })),
      pulls: await pages(
        (page) => `${GITHUB_API}/search/issues?${query(page, { q: outsidePullQuery() })}`,
        (body) => ({ items: listOf(recordOf({ body }, "body")?.["items"]), total: numberOf(body, "total_count") }),
      ),
      issues: await readLive("issues", get),
      canonPulls: await readLive("pulls", get),
    },
    records,
  );
}

/** This function gives the words of the result: if somebody from outside opened a pull request. */
export function outsideWords(use: OutsideUse): string {
  const pulls = use.pulls.open + use.pulls.merged + use.pulls.closed;
  const low = use.complete ? "" : " A list of GitHub was longer than the read, so a count can be low.";
  return `${pulls === 0 ? "No person from outside opened a pull request. Examine the plan of the launch again." : `People from outside opened ${pulls.toLocaleString("en")} pull requests, and ${use.pulls.merged.toLocaleString("en")} of them merged.`}${low}`;
}
