// The entry of the command line `canon`. Start it with `pnpm canon <command>` from the root of the repository.
import { createPrinter } from "@mark1russell7/text/print";
import { createRestClient } from "@procedures/gh";
import { runCli } from "./cli.ts";
import { githubCloseSearch, githubIssueApi } from "./github.ts";
import { politeFetch } from "./polite.ts";
import { ONTOLOGY_REPOSITORY } from "./targets.ts";

/** The longest time of a command that reads or changes GitHub: 10 minutes. */
const GITHUB_TIME_MS = 600_000;

const token = process.env["GITHUB_TOKEN"] ?? "";
const issues = token === "" ? undefined : () => githubIssueApi(createRestClient({ token, userAgent: "canon-board" }), ONTOLOGY_REPOSITORY, AbortSignal.timeout(GITHUB_TIME_MS));
const closes = token === "" ? undefined : githubCloseSearch(createRestClient({ token, userAgent: "canon-board" }), AbortSignal.timeout(GITHUB_TIME_MS));

process.exitCode = await runCli(process.argv.slice(2), createPrinter({ out: process.stdout, err: process.stderr }), process.cwd(), { issues, closes, fetch: politeFetch({ githubToken: token }) });
