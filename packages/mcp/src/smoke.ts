// The smoke test of a release: an agent starts the published server with the one line of the README, and the answers
// agree with the source of the same commit. This file has the read of one server and the pure check of the reads.
import { tmpdir } from "node:os";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { SERVER_NAME, VERSION } from "./version.ts";

/** This is what one server gives to a new client: its name and version, its tools and its first target. */
export interface ServerRead {
  /** This value is the name of the server, from the answer to `initialize`. */
  readonly name: string;
  /** This value is the version of the server, from the answer to `initialize`. */
  readonly version: string;
  /** These values are the names of the tools, sorted. */
  readonly tools: readonly string[];
  /** This value is the count of targets that `list_targets` gives with no filter. */
  readonly targets: number;
  /** This value is the id of the first target of `list_targets`, or undefined when the list is empty. */
  readonly first: string | undefined;
  /** This value is true when `get_target` reads the first target with no tool error. */
  readonly firstRead: boolean;
}

/** This is the time that each request of the smoke test can take. The first request includes the download of npx. */
export const REQUEST_TIMEOUT_MS = 180_000;

/** This function reads one server through a transport, and closes the client after the read. */
export async function readServer(transport: Transport, timeout: number = REQUEST_TIMEOUT_MS): Promise<ServerRead> {
  const client = new Client({ name: "canon-smoke", version: VERSION });
  await client.connect(transport, { timeout });
  try {
    const info = client.getServerVersion();
    const { tools } = await client.listTools(undefined, { timeout });
    const list = await client.callTool({ name: "list_targets", arguments: { limit: 1 } }, undefined, { timeout });
    const answer = (list.isError === true ? {} : (list.structuredContent ?? {})) as { total?: unknown; targets?: readonly { id?: unknown }[] };
    const first = typeof answer.targets?.[0]?.id === "string" ? answer.targets[0].id : undefined;
    const read = first === undefined ? undefined : await client.callTool({ name: "get_target", arguments: { id: first } }, undefined, { timeout });
    return {
      name: info?.name ?? "",
      version: info?.version ?? "",
      tools: tools.map((tool) => tool.name).sort(),
      targets: typeof answer.total === "number" ? answer.total : 0,
      first,
      firstRead: read !== undefined && read.isError !== true,
    };
  } finally {
    await client.close();
  }
}

/**
 * This function gives the transport that starts the published server, as the README tells an agent. The command
 * `npx` starts in a folder outside the clone. Thus it takes the package from npm, not from the workspace.
 */
export function npxTransport(version: string, root: string, cwd: string = tmpdir()): StdioClientTransport {
  return new StdioClientTransport({ command: "npx", args: ["-y", `@mark1russell7/canon-mcp@${version}`, "--root", root], cwd, stderr: "inherit" });
}

/**
 * This function compares the read of the published server with the read of the source. It gives one problem for each
 * difference, and no problem when the release agrees with the source.
 */
export function smokeProblems(source: ServerRead, published: ServerRead, version: string): string[] {
  const problems: string[] = [];
  if (published.name !== SERVER_NAME) problems.push(`the published server has the name "${published.name}", not "${SERVER_NAME}"`);
  if (published.version !== version) problems.push(`the published server has the version "${published.version}", not ${version}`);
  const missing = source.tools.filter((tool) => !published.tools.includes(tool));
  const extra = published.tools.filter((tool) => !source.tools.includes(tool));
  if (missing.length > 0) problems.push(`the published server does not give the tools ${missing.join(", ")} of the source`);
  if (extra.length > 0) problems.push(`the published server gives the tools ${extra.join(", ")} that the source does not give`);
  if (published.targets === 0) problems.push("list_targets of the published server gives no target");
  else if (published.targets !== source.targets) problems.push(`list_targets of the published server gives ${String(published.targets)} targets, and the source gives ${String(source.targets)}`);
  if (published.first !== undefined && !published.firstRead) problems.push(`get_target of the published server cannot read the target ${published.first}`);
  return problems;
}

/** This function gives the line of the result: the version, the count of tools and their names, and the count of targets. */
export function smokeLine(published: ServerRead, version: string): string {
  return `@mark1russell7/canon-mcp@${version} by npx: ${String(published.tools.length)} tools (${published.tools.join(", ")}), list_targets gives ${String(published.targets)} targets`;
}
