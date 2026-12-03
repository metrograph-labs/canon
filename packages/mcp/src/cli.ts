#!/usr/bin/env node
// The command canon-mcp: the MCP server of canon on the standard input and output.
import { githubIssueApi, ONTOLOGY_REPOSITORY } from "@mark1russell7/canon-ontology";
import { createRestClient } from "@procedures/gh";
import { optionsOf, UsageError } from "./options.ts";
import { startMcpServer } from "./server.ts";

const main = async (): Promise<void> => {
  const parsed = optionsOf(process.argv.slice(2), process.env, process.cwd());
  if (typeof parsed === "string") {
    process.stdout.write(`${parsed}\n`);
    return;
  }
  const { root, token } = parsed;
  await startMcpServer({
    root,
    issues: token === undefined ? undefined : (signal) => githubIssueApi(createRestClient({ token, userAgent: "canon-mcp" }), ONTOLOGY_REPOSITORY, signal),
  });
};

main().catch((error: unknown) => {
  const usage = error instanceof UsageError;
  process.stderr.write(`canon-mcp: ${error instanceof Error ? error.message : String(error)}${usage ? " (canon-mcp --help lists the options)" : ""}\n`);
  process.exitCode = usage ? 2 : 1;
});
