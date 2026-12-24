import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { applyPlan, buildTargetIndex, checkOntology, closedIdOf, type MergedPull, type Ontology, pathOfId, readOntology, type TargetRecord, targetsOf } from "@mark1russell7/canon-ontology";
import { describe, expect, it, onTestFinished } from "vitest";
import { mapOwnersOf, mapRepositoriesOf, planLedger } from "./ledger.ts";
import type { Git } from "./target-history.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const live = readOntology(root);
/** The live map with no ledger. The daily import writes the live ledger, and each test makes its own. */
const real: Ontology = { ...live, records: live.records.filter(({ record }) => record.kind !== "closed") };
const change = { commit: "c".repeat(40), at: "2026-12-22T07:40:00.000Z" };
const home = mapRepositoriesOf(real)[0] ?? "";

const gone: TargetRecord = {
  id: "target.find-copy.gone",
  kind: "target",
  attrs: { title: "A gap of the past", gap: "find-copy", home, size: "S", claimable: true, acceptance: { text: "Done.", checks: ["one"] }, why: "A gap." },
};

/** A git whose history has the target `gone` in its first version only. */
const git: Git = (args) => {
  if (args[0] === "rev-parse") return Promise.resolve("false\n");
  if (args[0] === "log") return Promise.resolve(`${"a".repeat(40)} 1764547200\n${"b".repeat(40)} 1764633600\n`);
  if (args[0] === "ls-tree") return Promise.resolve(args[2]?.startsWith("a") === true ? "100644 blob aa\tontology/target/gone.json\n" : "");
  const text = JSON.stringify(gone);
  return Promise.resolve(`aa blob ${String(Buffer.byteLength(text))}\n${text}\n`);
};

function pull(target: string): MergedPull {
  return { repository: home, author: "octocat", bot: false, association: "NONE", mergedAt: "2026-12-09T10:00:00Z", url: `https://github.com/${home}/pull/4`, body: `Target: ${target}` };
}

function folder(): string {
  const path = mkdtempSync(join(tmpdir(), "canon-ledger-"));
  onTestFinished(() => rmSync(path, { recursive: true, force: true }));
  return path;
}

describe("planLedger", () => {
  it("writes one record that the check of the ontology accepts, and does not write it again", async () => {
    const into = folder();
    const times: string[] = [];
    const search = (from: string, to: string): Promise<readonly MergedPull[]> => {
      times.push(from, to);
      return Promise.resolve([pull(gone.id)]);
    };
    const { closed, plan } = await planLedger(into, { ontology: real, git, search, change });
    expect(times).toEqual(["2025-12-01T00:00:00.000Z", change.at]);
    expect(closed).toMatchObject([{ target: gone.id, size: "S", left: { commit: "b".repeat(40) } }]);
    expect([...plan.write.keys()]).toEqual(["ontology/closed/find-copy.gone.json"]);
    expect(plan.remove).toEqual([]);
    applyPlan(into, plan);
    const path = pathOfId(closedIdOf(gone.id));
    const next: Ontology = { ...real, records: [...real.records, { path, record: JSON.parse(plan.write.get(path) ?? "") as TargetRecord }] };
    expect(checkOntology(next)).toEqual(checkOntology(real));
    const again = await planLedger(into, { ontology: next, git, search, change });
    expect(again.closed).toEqual([]);
    expect(again.plan.write.size).toBe(0);
    expect(again.plan.remove).toEqual([]);
  });

  it("finds a target with no file in the index of an earlier map", async () => {
    const before = folder();
    for (const [path, text] of buildTargetIndex(real)) {
      mkdirSync(dirname(join(before, path)), { recursive: true });
      writeFileSync(join(before, path), text);
    }
    const lost = targetsOf(real)[0];
    if (lost === undefined) throw new Error("The map has no target.");
    // The later map has no record, so it has no target
    const repository = real.records.filter(({ record }) => record.kind === "repository" && `${String(record.attrs["owner"])}/${String(record.attrs["name"])}` === home);
    const later: Ontology = { ...real, records: repository };
    const search = (): Promise<readonly MergedPull[]> => Promise.resolve([pull(lost.id)]);
    expect((await planLedger(before, { ontology: later, git, search, before, change })).closed).toMatchObject([{ target: lost.id, left: change }]);
    expect((await planLedger(before, { ontology: later, git, search, change })).closed).toEqual([]);
    await expect(planLedger(before, { ontology: later, git, search, before: folder(), change })).rejects.toThrow("has no file");
  });

  it("gives each account of the map one time", () => {
    expect(mapOwnersOf(["b/x", "a/y", "b/z"])).toEqual(["a", "b"]);
  });
});
