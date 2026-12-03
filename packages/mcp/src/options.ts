// The options of the command canon-mcp, from the command line and the environment.
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { findRoot } from "@mark1russell7/canon-ontology";
import { VERSION } from "./version.ts";

/** The text of `canon-mcp --help`. */
export const HELP: string = `canon-mcp ${VERSION}: the MCP server of canon, on standard input and output.

Usage:
  canon-mcp [options]

The server gives five tools: list_targets, get_target, claim, rules and check. Each tool reads a
clone of https://github.com/metrograph-labs/canon. The tool claim writes a comment on GitHub, with
the token of GITHUB_TOKEN or GH_TOKEN.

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
    throw new UsageError(
      given === undefined
        ? "the working folder is not in a clone of canon: give --root <folder> or CANON_ROOT"
        : `the folder "${given}" is not in a clone of canon`,
    );
  }
  return { root, token: env["GITHUB_TOKEN"] || env["GH_TOKEN"] || undefined };
}
