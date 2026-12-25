// The MCP server of canon: the seven tools on the shared MCP host of `@procedures/mcp-server`.
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { defineModule, tracingInterceptor } from "@procedures/client";
import type { McpHost, McpHostOptions } from "@procedures/mcp-server";
import { createMcpHost } from "@procedures/mcp-server";
import { type CanonToolOptions, canonTools } from "./tools.ts";
import { SERVER_NAME, VERSION } from "./version.ts";

/** The instructions of the server, as the MCP client gives them to the agent. */
export const INSTRUCTIONS: string = [
  "canon is a public catalog of the gaps of open-source code. Each target is one gap as a unit of work.",
  "1. Read the rules with the tool rules.",
  "2. Find a claimable target with list_targets, and read it with get_target.",
  "3. Claim it with claim, and read the answer of the bot on the issue.",
  "4. Do the work in the home repository of the target. Start check after you change a record of canon.",
  "5. Open the pull request with the line \"Target: <id>\" in the body.",
  "An agent of a proof board gives the full Lean name of its statement, for example Erdos242.erdos_242, to get_problem.",
  "It gives the verified computations about the statement. A computation is not a proof.",
].join("\n");

/** This is an MCP server with the seven tools, before it has a transport. */
export interface CanonMcpServer {
  /** This method connects the server to a transport and starts it. A server connects one time. */
  connect(transport: Transport): Promise<void>;
  /** This method stops the server. A second close does nothing. */
  close(): Promise<void>;
  /** This value is the MCP host of the server after `connect`, else undefined. */
  readonly host: McpHost | undefined;
}

/** This function gives the options of the MCP host: the procedures in the namespace `canon`, and the tool names. */
export function canonHostOptions(options: CanonToolOptions): McpHostOptions {
  return {
    modules: [defineModule("canon", canonTools(options))],
    surface: { namespaces: ["canon"] },
    // Each call gets a span when the program has an OpenTelemetry SDK. The API has the spans, so the host keeps none.
    interceptors: [tracingInterceptor({ onSpan: () => undefined })],
    // the tools have short names: list_targets, not canon_list_targets
    toolName: (path) => path.slice(1).join("_"),
    name: SERVER_NAME,
    version: VERSION,
    instructions: INSTRUCTIONS,
    json: "compact",
  };
}

/** This function makes an MCP server with the seven tools. The server does not connect to a transport: `connect` does. */
export function createMcpServer(options: CanonToolOptions): CanonMcpServer {
  let host: McpHost | undefined;
  return {
    get host() {
      return host;
    },
    async connect(transport) {
      if (host !== undefined) throw new Error("this MCP server has a transport: make a new server");
      host = createMcpHost({ ...canonHostOptions(options), faces: { sdk: transport } });
      await host.start();
    },
    async close() {
      await host?.stop();
    },
  };
}

/** The options of the server on the standard input and output. */
export interface StartMcpOptions extends CanonToolOptions {
  /** This function writes the messages of the server. The default writes them to the standard error. */
  readonly log?: ((line: string) => void) | undefined;
}

/** This function starts the MCP server on the standard input and output. It stops at the end of the input, or at `SIGINT` or `SIGTERM`. */
export async function startMcpServer(options: StartMcpOptions): Promise<void> {
  const { log = (line: string) => void process.stderr.write(`${line}\n`), ...tools } = options;
  const host = createMcpHost({ ...canonHostOptions(tools), faces: { stdio: { stopOnEnd: false } } });
  log(`canon-mcp ${VERSION}: MCP server on standard input and output, clone ${tools.root}`);
  if (tools.issues === undefined) log("canon-mcp: no GitHub token, so the tool claim gives an error");
  let stopping: Promise<void> | undefined;
  const exit = (): void => {
    stopping ??= host.stop();
    void stopping.finally(() => process.exit(0));
  };
  process.once("SIGINT", exit);
  process.once("SIGTERM", exit);
  process.stdin.once("end", exit);
  await host.start();
}
