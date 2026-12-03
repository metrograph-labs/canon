// The read of the live facts of the import: the public repositories of each owner, the facts of npm and the duplication atlas.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { type Home, type HomeAnswer, OWNERS } from "@mark1russell7/conventions";
import { ATLAS_URL, readAtlas } from "./atlas.ts";
import { githubRepositoryOf, type HomeFacts, type NpmFact, type PublicRepository } from "./homes.ts";
import { politeFetch, type UrlAnswers, type UrlFetch } from "./polite.ts";

/** The most pages of 100 repositories that the read asks for each owner. A full last page is an error. */
export const REPOSITORY_PAGES = 5;

/** This function gives the URLs of the pages of the public repositories of each owner. */
export function repositoryPageUrls(): readonly string[] {
  return OWNERS.flatMap((owner) =>
    Array.from({ length: REPOSITORY_PAGES }, (_, page) => `https://api.github.com/users/${owner.login}/repos?type=owner&per_page=100&page=${String(page + 1)}`),
  );
}

/** This function gives the URL of the latest version of an npm package in the registry. */
export function npmLatestUrl(name: string): string {
  return `https://registry.npmjs.org/${name.replaceAll("/", "%2f")}/latest`;
}

/** This function reads the public repositories of the answers of the pages. It throws when a page has no answer, or the last page is full. */
export function repositoriesOfPages(answers: UrlAnswers): readonly PublicRepository[] {
  const repositories: PublicRepository[] = [];
  for (const owner of OWNERS) {
    for (let page = 1; page <= REPOSITORY_PAGES; page += 1) {
      const url = `https://api.github.com/users/${owner.login}/repos?type=owner&per_page=100&page=${String(page)}`;
      const answer = answers.get(url);
      if (answer === undefined || "error" in answer) throw new Error(`GitHub gave no list of the repositories of ${owner.login}: ${answer?.error ?? "no answer"}`);
      const list = JSON.parse(answer.text) as readonly { name: string; owner: { login: string }; html_url: string; private: boolean; fork?: boolean; archived?: boolean; description?: string | null; default_branch?: string }[];
      if (page === REPOSITORY_PAGES && list.length === 100) throw new Error(`${owner.login} has more than ${String(REPOSITORY_PAGES * 100)} repositories: increase REPOSITORY_PAGES.`);
      for (const item of list) {
        if (!item.private) {
          repositories.push({ owner: item.owner.login, name: item.name, url: item.html_url, description: item.description ?? undefined, fork: item.fork === true, archived: item.archived === true, defaultBranch: item.default_branch });
        }
      }
      if (list.length < 100) break;
    }
  }
  return repositories;
}

/** This function reads the fact of npm for one package from the answer for its latest version. It throws on an error that is not 404. */
export function npmFactOf(name: string, answer: HomeAnswer | undefined): NpmFact {
  if (answer === undefined) throw new Error(`npm gave no answer for ${name}.`);
  if ("error" in answer) {
    if (answer.error === "HTTP 404") return { published: false };
    throw new Error(`npm gave an error for ${name}: ${answer.error}`);
  }
  const manifest = JSON.parse(answer.text) as { repository?: string | { url?: string } };
  const url = typeof manifest.repository === "string" ? manifest.repository : manifest.repository?.url;
  const repository = url === undefined ? undefined : githubRepositoryOf(url);
  return repository === undefined ? { published: true } : { published: true, repository };
}

/** This function gives the version of the installed `@mark1russell7/conventions`, which has the map. */
export function conventionsVersion(): string {
  const file = createRequire(import.meta.url).resolve("@mark1russell7/conventions/package.json");
  return (JSON.parse(readFileSync(file, "utf8")) as { version: string }).version;
}

/**
 * This function reads the live facts of the homes from GitHub, npm and the duplication atlas. The facts are the public
 * repositories of each owner, the latest version of each package of the map, and the atlas. The default fetch is
 * `politeFetch` with no token. Each request goes at the pace of its host.
 */
export async function readHomeFacts(homes: readonly Home[], fetch: UrlFetch = politeFetch()): Promise<HomeFacts> {
  const names = [...new Set(homes.flatMap((home) => [...home.packages, ...(home.pending ?? [])]))].sort();
  const answers = await fetch([...repositoryPageUrls(), ...names.map(npmLatestUrl), ATLAS_URL]);
  const npm = new Map(names.map((name) => [name, npmFactOf(name, answers.get(npmLatestUrl(name)))]));
  return { repositories: repositoriesOfPages(answers), npm, version: conventionsVersion(), atlas: readAtlas(answers.get(ATLAS_URL)) };
}
