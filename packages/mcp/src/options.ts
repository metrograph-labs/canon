// The options of the command canon-mcp, from the command line and the environment.
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { findRoot, GRAMMAR_FILE } from "@mark1russell7/canon-ontology";
import { VERSION } from "./version.ts";

/** The repository of canon. */
const CANON_URL = "https://github.com/metrograph-labs/canon";

/** The text of `canon-mcp --help`. */
export const HELP: string = `canon-mcp ${VERSION}: the MCP server of canon, on standard input and output.

Usage:
  canon-mcp [options]

The server gives seven tools: list_targets, get_target, get_problem, claim, rules, lanes and
check. Each tool reads a clone of ${CANON_URL}. The tool claim writes a comment on
GitHub, with the token of GITHUB_TOKEN or GH_TOKEN.

Options:
  --root <folder>   the root of the clone (or CANON_ROOT; default: the clone that has the working folder)
  --help, --version
`;

/** This error is a mistake in the command line. The exit code is 2. */
export class UsageError extends Error {}

/** The variables of the environment. */
export type Env = Readonly<Record<string, string | undefined>>;

/** The options of the server. */
export interface ServerOptions {
  /** The root folder of the clone. */
  readonly root: string;
  /** The GitHub token of the tool `claim`, or undefined. */
  readonly token: string | undefined;
}

/** This function gives the options of the server, or the text of `--help` or `--version`. A mistake gives a `UsageError`. */
export function optionsOf(args: readonly string[], env: Env, cwd: string): string | ServerOptions {
  let values: { root?: string | undefined; help?: boolean | undefined; version?: boolean | undefined };
  try {
    ({ values } = parseArgs({
      args: [...args],
      options: { root: { type: "string" }, help: { type: "boolean" }, version: { type: "boolean" } },
      strict: true,
      allowPositionals: false,
    }));
  } catch (error) {
    throw new UsageError((error as Error).message, { cause: error });
  }
  if (values.help === true) return HELP;
  if (values.version === true) return VERSION;
  const given = values.root ?? (env["CANON_ROOT"] || undefined);
  const root = findRoot(given === undefined ? cwd : resolve(cwd, given));
  if (root === undefined) {
    // An old clone from before the grammar also has no grammar file, so the text tells the two fixes
    const where = given === undefined ? "the working folder" : `the folder "${given}"`;
    throw new UsageError(
      `${where} is not in a clone of canon: no folder above it has ${GRAMMAR_FILE}. ` +
        `Pull an old clone, or clone ${CANON_URL}. Then give --root <the clone> or CANON_ROOT.`,
    );
  }
  return { root, token: env["GITHUB_TOKEN"] || env["GH_TOKEN"] || undefined };
}
