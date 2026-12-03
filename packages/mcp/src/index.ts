// The MCP server of canon: the targets, the claims, the rules and the check of the records as tools.
export { type Env, HELP, optionsOf, type ServerOptions, UsageError } from "./options.ts";
export { type CanonMcpServer, canonHostOptions, createMcpServer, INSTRUCTIONS, startMcpServer, type StartMcpOptions } from "./server.ts";
export { type CanonToolOptions, canonTools, LIST_LIMIT, PROBLEM_LIMIT, RULES_FILE, sectionsOf } from "./tools.ts";
export { SERVER_NAME, VERSION } from "./version.ts";
