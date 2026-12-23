import { describe, expect, it } from "vitest";
import { closedByTeam, closedIdOf, closedRecord, closedTargetsOf, type LedgerInput, type MergedPull, newClosedTargets, type PastTarget, readClosed } from "./closed.ts";
import type { TargetRecord } from "./targets.ts";

const CHANGE = { commit: "c".repeat(40), at: "2026-12-22T07:40:00.000Z" };
const LEFT = { commit: "a".repeat(40), at: "2026-12-10T07:40:00.000Z" };

function past(id: string, attrs: Partial<TargetRecord["attrs"]> = {}, left?: PastTarget["left"]): readonly [string, PastTarget] {
  const target: TargetRecord = {
    id,
    kind: "target",
    attrs: { title: `Title of ${id}`, gap: "find-copy", home: "acme/rigor", size: "S", claimable: true, acceptance: { text: "Done.", checks: ["one"] }, why: "A gap.", ...attrs },
  };
  return [id, left === undefined ? { target } : { target, left }];
}

function pull(target: string, fields: Partial<MergedPull> = {}): MergedPull {
  return { repository: "acme/rigor", author: "octocat", bot: false, association: "CONTRIBUTOR", mergedAt: "2026-12-09T10:00:00Z", url: "https://github.com/acme/rigor/pull/4", body: `Target: ${target}\n\nThe work.`, ...fields };
}

function input(fields: Partial<LedgerInput>): LedgerInput {
  return { past: new Map([past("target.find-copy.a", {}, LEFT), past("target.find-copy.b")]), present: new Set(), recorded: new Set(), kinds: new Map(), repositories: ["Acme/Rigor"], pulls: [], change: CHANGE, ...fields };
}

describe("newClosedTargets", () => {
  it("keeps the size, the home, the pull request, the dates and the commit that took the target off the map", () => {
    expect(newClosedTargets(input({ pulls: [pull("target.find-copy.a")] }))).toEqual([
      { target: "target.find-copy.a", title: "Title of target.find-copy.a", size: "S", gap: "find-copy", home: "acme/rigor", pr: "https://github.com/acme/rigor/pull/4", author: "octocat", association: "CONTRIBUTOR", mergedAt: "2026-12-09T10:00:00Z", left: LEFT },
    ]);
  });

  it("gives the change of the read to a target that leaves the map in the read", () => {
    expect(newClosedTargets(input({ pulls: [pull("target.find-copy.b")] }))[0]?.left).toEqual(CHANGE);
  });

  it("gives the target to the first merge, also when the times have different forms", () => {
    const late = pull("target.find-copy.a", { author: "late", mergedAt: "2026-12-09T10:00:00Z" });
    const early = pull("target.find-copy.a", { author: "early", mergedAt: "2026-12-09T11:30:00+02:00" });
    expect(newClosedTargets(input({ pulls: [late, early] })).map((closed) => closed.author)).toEqual(["early"]);
  });

  it("gives no record for a target of the map, a target of the ledger, or a target that no map had", () => {
    const pulls = [pull("target.find-copy.a")];
    expect(newClosedTargets(input({ pulls, present: new Set(["target.find-copy.a"]) }))).toEqual([]);
    expect(newClosedTargets(input({ pulls, recorded: new Set(["target.find-copy.a"]) }))).toEqual([]);
    expect(newClosedTargets(input({ pulls: [pull("target.find-copy.made-up")] }))).toEqual([]);
  });

  it("gives no record for a bot or for a repository that the map does not have", () => {
    expect(newClosedTargets(input({ pulls: [pull("target.find-copy.a", { bot: true }), pull("target.find-copy.a", { repository: "someone/fork" })] }))).toEqual([]);
  });

  it("closes the first target of a body only, also when the map still has it", () => {
    const body = "Target: target.find-copy.b\nTarget: target.find-copy.a";
    expect(newClosedTargets(input({ pulls: [pull("", { body })] })).map((closed) => closed.target)).toEqual(["target.find-copy.b"]);
    expect(newClosedTargets(input({ pulls: [pull("", { body })], present: new Set(["target.find-copy.b"]) }))).toEqual([]);
  });

  it("gives a target of a kind only while the kind gives targets", () => {
    const id = "target.kind.octocat.entries.acme.rigor.median";
    const kind = "target-kind.octocat.entries";
    const facts = { past: new Map([past(id, { gap: "kind", target_kind: kind, proposer: "octocat" })]), pulls: [pull(id)] };
    expect(newClosedTargets(input({ ...facts, kinds: new Map([[kind, "live"]]) }))).toMatchObject([{ targetKind: kind, proposer: "octocat" }]);
    expect(newClosedTargets(input({ ...facts, kinds: new Map([[kind, "refused"]]) }))).toEqual([]);
    expect(newClosedTargets(input(facts))).toEqual([]);
  });
});

describe("the ledger record", () => {
  const [closed] = newClosedTargets(input({ pulls: [pull("target.find-copy.a")] }));
  if (closed === undefined) throw new Error("The fixture closes no target.");

  it("has the id of its target, and reads back as the same closed target", () => {
    const record = closedRecord(closed);
    expect(record.id).toBe("closed.find-copy.a");
    expect(closedIdOf(closed.target)).toBe(record.id);
    expect(readClosed(record)).toEqual(closed);
    const ofKind = { ...closed, targetKind: "target-kind.octocat.entries", proposer: "octocat" };
    expect(readClosed(closedRecord(ofKind))).toEqual(ofKind);
  });

  it("is not read when it has another kind, no commit or a wrong size", () => {
    const record = closedRecord(closed);
    expect(readClosed({ ...record, kind: "target" })).toBeUndefined();
    expect(readClosed({ ...record, attrs: { ...record.attrs, commit: undefined } })).toBeUndefined();
    expect(readClosed({ ...record, attrs: { ...record.attrs, size: "XXL" } })).toBeUndefined();
  });

  it("gives the closed targets in the order of their merges", () => {
    const later = closedRecord({ ...closed, target: "target.find-copy.0", mergedAt: "2026-12-11T00:00:00Z" });
    expect(closedTargetsOf([later, closedRecord(closed)]).map((one) => one.target)).toEqual(["target.find-copy.a", "target.find-copy.0"]);
  });

  it("counts for the team when the author is in the team or in the repository", () => {
    expect(closedByTeam(closed, ["keeper"])).toBe(false);
    expect(closedByTeam({ ...closed, author: "Keeper" }, ["keeper"])).toBe(true);
    expect(closedByTeam({ ...closed, association: "MEMBER" }, [])).toBe(true);
  });
});
