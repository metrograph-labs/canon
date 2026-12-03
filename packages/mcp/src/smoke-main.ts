// The command of the smoke test (the workflow mcp-smoke.yml): it reads the server of the source and the published server
// of the same version, and fails on each difference. The version is the version of the source.
import { appendFileSync } from "node:fs";
import { findRoot } from "@mark1russell7/canon-ontology";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcpServer } from "./server.ts";
import { npxTransport, readServer, smokeLine, smokeProblems } from "./smoke.ts";
import { VERSION } from "./version.ts";

const main = async (): Promise<void> => {
  const root = findRoot(process.cwd());
  if (root === undefined) throw new Error("start the smoke test in a clone of canon");
  const server = createMcpServer({ root });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const source = await readServer(clientSide).finally(() => server.close());
  const published = await readServer(npxTransport(VERSION, root));
  const problems = smokeProblems(source, published, VERSION);
  const line = smokeLine(published, VERSION);
  const report = problems.length === 0 ? `The release agrees with the source. ${line}.` : `The release does not agree with the source: ${problems.join("; ")}. ${line}.`;
  process.stdout.write(`${report}\n`);
  const summary = process.env["GITHUB_STEP_SUMMARY"];
  if (summary !== undefined && summary !== "") appendFileSync(summary, `${report}\n`);
  if (problems.length > 0) process.exitCode = 1;
};

main().catch((error: unknown) => {
  process.stderr.write(`canon-mcp smoke: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
