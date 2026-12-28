// The tests of the snapshot: the tools read the records one time while no file changes, and each change shows at the
// next call.
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import * as canon from "@mark1russell7/canon-ontology";
import { SETTLE_MS } from "@mark1russell7/canon-ontology";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMcpServer } from "./server.ts";
import { ontologySnapshot } from "./snapshot.ts";

vi.mock("@mark1russell7/canon-ontology", async (original) => {
  const real = await original<typeof canon>();
  return { ...real, ontologyReader: vi.fn(real.ontologyReader), targetsOf: vi.fn(real.targetsOf) };
});

const root = canon.findRoot(import.meta.dirname) ?? ".";
const readers = vi.mocked(canon.ontologyReader);
const queries = vi.mocked(canon.targetsOf);
const closers: (() => Promise<void> | void)[] = [];
let clone = "";

/** This function writes a proposal into the clone, and gives its id. */
function propose(name: string, title: string): string {
  const id = `proposal.octocat.${name}`;
  const attrs = {
    title,
    home: "metrograph-labs/canon",
    size: "S",
    acceptance: { text: "The ontology has it.", checks: ["A test compares two values."] },
    why: "Two repositories calculate it.",
    proposer: "octocat",
  };
  const file = join(clone, canon.pathOfId(id));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ id, kind: "proposal", attrs }));
  return id;
}

/** This function waits until the last change of the clone is old enough for a snapshot. */
const settle = (): Promise<void> => sleep(SETTLE_MS + 50);

/** This function gives the titles of the targets of a snapshot. */
const titles = (snapshot: { readonly targets: () => readonly canon.TargetRecord[] }): readonly string[] =>
  snapshot.targets().map(({ attrs }) => attrs.title);

beforeEach(() => {
  clone = mkdtempSync(join(tmpdir(), "canon-snapshot-"));
  closers.push(() => rmSync(clone, { recursive: true, force: true }));
  for (const file of [canon.GRAMMAR_FILE, canon.RECORD_SCHEMA_FILE]) {
    mkdirSync(dirname(join(clone, file)), { recursive: true });
    copyFileSync(join(root, file), join(clone, file));
  }
  readers.mockClear();
  queries.mockClear();
});

afterEach(async () => {
  for (const close of closers.splice(0).reverse()) await close();
});

describe("the snapshot of the ontology", () => {
  it("reads the records and starts the query one time for the calls of all tools", async () => {
    const id = canon.targetId("proposed", propose("one", "The first"));
    await settle();
    const server = createMcpServer({ root: clone });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    const client = new Client({ name: "test", version: "0" });
    await client.connect(clientSide);
    closers.push(() => server.close(), () => client.close());
    for (const [name, args] of [["list_targets", {}], ["get_target", { id }], ["list_targets", { claimable: true }], ["check", {}]] as const) {
      const answer = await client.callTool({ name, arguments: args });
      expect(answer.isError, JSON.stringify(answer.content)).not.toBe(true);
    }
    expect(readers).toHaveBeenCalledTimes(1);
    expect(queries).toHaveBeenCalledTimes(1);
  });

  it("shows a new record, a changed record and a removed record at the next call", async () => {
    propose("one", "The first");
    await settle();
    const snapshot = ontologySnapshot(clone);
    expect(titles(snapshot)).toEqual([expect.stringContaining("The first")]);
    const second = propose("two", "The second");
    expect(titles(snapshot)).toHaveLength(2);
    await settle();
    expect(titles(snapshot)).toHaveLength(2);
    // The new text has the same size as the old text
    const file = join(clone, canon.pathOfId(second));
    const { size } = statSync(file);
    propose("two", "The sEcond");
    expect(statSync(file).size).toBe(size);
    expect(titles(snapshot).join()).toContain("The sEcond");
    await settle();
    expect(titles(snapshot)).toHaveLength(2);
    rmSync(file);
    expect(titles(snapshot)).toEqual([expect.stringContaining("The first")]);
  });

  it("does not keep a read that comes immediately after a change", () => {
    propose("one", "The first");
    // Each file settles alone, and the grammar is the oldest file, so the clock comes from its change
    const oldest = Math.floor(statSync(join(clone, canon.GRAMMAR_FILE)).ctimeMs);
    const now = vi.spyOn(Date, "now").mockReturnValue(oldest + SETTLE_MS - 1);
    closers.push(() => now.mockRestore());
    const reads: number[] = [];
    const snapshot = ontologySnapshot(clone, { onRead: (filesRead) => reads.push(filesRead) });
    snapshot.targets();
    snapshot.targets();
    // The grammar, the schema and the record are new, so no look keeps them
    expect(reads).toEqual([3, 3]);
    now.mockReturnValue(canon.ontologyStamp(clone).changedMs + SETTLE_MS);
    snapshot.targets();
    snapshot.targets();
    expect(reads).toEqual([3, 3, 3, 0]);
    expect(queries).toHaveBeenCalledTimes(3);
  });

  it("gets the contents of one file after a change of one record, for each count of records", async () => {
    for (let at = 0; at < 40; at += 1) propose(`many-${String(at)}`, `The proposal ${String(at)}`);
    await settle();
    const reads: number[] = [];
    const snapshot = ontologySnapshot(clone, { onRead: (filesRead) => reads.push(filesRead) });
    expect(titles(snapshot)).toHaveLength(40);
    const id = canon.targetId("proposed", propose("many-7", "Another title"));
    await settle();
    expect(snapshot.target(id)?.attrs.title).toContain("Another title");
    expect(snapshot.target("target.proposed.octocat.no-such-target")).toBeUndefined();
    expect(reads).toEqual([42, 1, 0]);
    expect(titles(snapshot)).toEqual(canon.targetsOf(canon.readOntology(clone)).map(({ attrs }) => attrs.title));
  });

  it("gives the error of a broken record at each call, and the ontology again after the correction", async () => {
    propose("one", "The first");
    await settle();
    const snapshot = ontologySnapshot(clone);
    snapshot.ontology();
    const file = join(clone, canon.pathOfId("proposal.octocat.one"));
    writeFileSync(file, "{");
    expect(() => snapshot.ontology()).toThrow(canon.OntologyReadError);
    await settle();
    expect(() => snapshot.ontology()).toThrow(canon.OntologyReadError);
    propose("one", "The first");
    expect(snapshot.ontology().records).toHaveLength(1);
  });
});
