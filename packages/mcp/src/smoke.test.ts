// The tests of the smoke check: the read of a server through the SDK client, and each problem of a release that does not
// agree with its source.
import { rmSync } from "node:fs";
import { findRoot, targetId } from "@mark1russell7/canon-ontology";
import { FIXTURE_PROPOSAL, proposalOntology } from "@mark1russell7/canon-ontology/fixtures";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterAll, describe, expect, it } from "vitest";
import { createMcpServer } from "./server.ts";
import { readServer, type ServerRead, smokeLine, smokeProblems } from "./smoke.ts";
import { SERVER_NAME, VERSION } from "./version.ts";

// An ontology with one target: the test is of the read, not of the count of the targets.
const one = proposalOntology(findRoot(import.meta.dirname) ?? ".", "canon-smoke");
afterAll(() => rmSync(one, { recursive: true, force: true }));

const source: ServerRead = { name: SERVER_NAME, version: VERSION, tools: ["check", "claim", "list_targets"], targets: 3, first: "a", firstRead: true };

describe("the smoke check of a release", () => {
  it("reads the server of the source: its name, its version, its tools and its first target", async () => {
    const server = createMcpServer({ root: one });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    try {
      const read = await readServer(clientSide, 10_000);
      expect(read).toMatchObject({ name: SERVER_NAME, version: VERSION, firstRead: true });
      expect(read.tools).toEqual([...read.tools].sort());
      expect(read.tools).toContain("list_targets");
      expect(read).toMatchObject({ targets: 1, first: targetId("proposed", FIXTURE_PROPOSAL.id) });
      expect(smokeProblems(read, read, VERSION)).toEqual([]);
    } finally {
      await server.close();
    }
  });

  it("gives no problem when the release agrees with the source", () => {
    expect(smokeProblems(source, source, VERSION)).toEqual([]);
  });

  it("gives a problem for each difference of the published server", () => {
    const published: ServerRead = { name: "other", version: "0.0.1", tools: ["check", "list_targets", "old_tool"], targets: 2, first: "a", firstRead: false };
    expect(smokeProblems(source, published, VERSION)).toEqual([
      `the published server has the name "other", not "${SERVER_NAME}"`,
      `the published server has the version "0.0.1", not ${VERSION}`,
      "the published server does not give the tools claim of the source",
      "the published server gives the tools old_tool that the source does not give",
      "list_targets of the published server gives 2 targets, and the source gives 3",
      "get_target of the published server cannot read the target a",
    ]);
  });

  it("gives a problem when list_targets gives no target", () => {
    expect(smokeProblems(source, { ...source, targets: 0, first: undefined, firstRead: false }, VERSION)).toEqual(["list_targets of the published server gives no target"]);
  });

  it("gives the line of the result", () => {
    expect(smokeLine(source, "1.2.3")).toBe("@mark1russell7/canon-mcp@1.2.3 by npx: 3 tools (check, claim, list_targets), list_targets gives 3 targets");
  });
});
