import { rmSync } from "node:fs";
import { createPrinter } from "@mark1russell7/text/print";
import { afterAll, describe, expect, it } from "vitest";
import { type BoardIssue, CLAIM_HOURS, type IssueApi, issueText } from "./board.ts";
import { findRoot, runCli } from "./cli.ts";
import { PICK_TRIES, pickCandidates, pickTarget } from "./pick.ts";
import { smallOntology } from "./fixtures/small-ontology.ts";
import type { Size, TargetRecord } from "./targets.ts";

const HOUR = 3_600_000;
const NOW = Date.parse("2026-12-03T12:00:00Z");

function target(name: string, size: Size = "S", claimable = true): TargetRecord {
  return {
    id: `target.find-copy.acme.${name}`,
    kind: "target",
    attrs: { title: `Find the copy of ${name}`, gap: "find-copy", home: "metrograph-labs/canon", size, claimable, acceptance: { text: "No copy is left.", checks: ["The check passes."] }, why: `The map tells ${name}.` },
  };
}

function issueOf(record: TargetRecord, number: number, fields: Partial<BoardIssue> = {}): BoardIssue {
  const text = issueText(record);
  return { number, title: text.title, body: text.body, labels: text.labels, state: "open", assignees: [], ...fields };
}

/** This function gives the ids of a list of targets. */
const ids = (list: readonly (TargetRecord | undefined)[]): (string | undefined)[] => list.map((record) => record?.id);

describe("pickCandidates", () => {
  const [a, b, c, d, e, f] = [target("a", "XS"), target("b"), target("c", "M"), target("d", "S", false), target("e"), target("f")];

  it("keeps each claimable target of size XS or S with no live claim", () => {
    const issues = [
      issueOf(b, 1, { assignees: ["ada"], claimedAt: NOW - HOUR }),
      issueOf(e, 2, { assignees: ["bob"], claimedAt: NOW - CLAIM_HOURS * HOUR }),
      issueOf(f, 3, { state: "closed", assignees: ["cy"], claimedAt: NOW - HOUR }),
    ];
    expect(ids(pickCandidates([a, b, c, d, e, f], issues, NOW))).toEqual([a.id, e.id, f.id]);
  });

  it("keeps a claim with no known start as live", () => {
    expect(ids(pickCandidates([a, b], [issueOf(a, 1, { assignees: ["ada"] })], NOW))).toEqual([b.id]);
  });
});

describe("pickTarget", () => {
  const list = Array.from({ length: 12 }, (_, index) => target(`t${String(index)}`));
  const none = (): Promise<boolean> => Promise.resolve(false);

  it("gives the same target for the same seed, and other targets for other seeds", async () => {
    const first = await pickTarget(list, [], "seed-1", none);
    expect((await pickTarget(list, [], "seed-1", none)).target?.id).toBe(first.target?.id);
    const picks = new Set<string | undefined>();
    for (let seed = 0; seed < 40; seed += 1) picks.add((await pickTarget(list, [], String(seed), none)).target?.id);
    expect(picks.size).toBeGreaterThan(6);
  });

  it("gives each candidate with about the same probability", async () => {
    const three = list.slice(0, 3);
    const counts = new Map<string, number>();
    for (let seed = 0; seed < 600; seed += 1) {
      const id = (await pickTarget(three, [], `s${String(seed)}`, none)).target?.id ?? "";
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    expect([...counts.keys()].sort()).toEqual(ids(three).sort());
    for (const count of counts.values()) expect(count).toBeGreaterThan(140);
  });

  it("skips each target that an open pull request names, and asks about no more than PICK_TRIES", async () => {
    const asked: string[] = [];
    const busy = async (id: string): Promise<boolean> => {
      asked.push(id);
      return Promise.resolve(true);
    };
    const result = await pickTarget(list, [], "seed-1", busy);
    expect(result.target).toBeUndefined();
    expect(asked).toHaveLength(PICK_TRIES);
    expect(result.skipped).toEqual(asked);
    expect(result.candidates).toBe(list.length);
  });

  it("gives the second target of the order when an open pull request names the first", async () => {
    const order = await pickTarget(list, [], "seed-2", none);
    const first = order.target?.id ?? "";
    const result = await pickTarget(list, [], "seed-2", (id) => Promise.resolve(id === first));
    expect(result.skipped).toEqual([first]);
    expect(result.target?.id).not.toBe(first);
  });

  it("gives the number of the open issue of the target", async () => {
    const one = list.slice(0, 1);
    const record = one[0] ?? target("x");
    expect((await pickTarget(one, [issueOf(record, 7)], "s", none)).issue).toBe(7);
    expect((await pickTarget(one, [issueOf(record, 7, { state: "closed" })], "s", none)).issue).toBeUndefined();
  });
});

describe("runCli targets --pick", () => {
  const root = smallOntology(findRoot(import.meta.dirname) ?? ".", "canon-pick");
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  /** A fake API of the issues: it has no issue, and it tells that no pull request is open. */
  const api: IssueApi = {
    issues: () => Promise.resolve([]),
    hasOpenPull: () => Promise.resolve(false),
    ensureLabels: () => Promise.reject(new Error("The pick changes nothing.")),
    create: () => Promise.reject(new Error("The pick changes nothing.")),
    update: () => Promise.reject(new Error("The pick changes nothing.")),
    comment: () => Promise.reject(new Error("The pick changes nothing.")),
  };

  async function run(withApi: boolean, ...args: readonly string[]): Promise<{ readonly code: number; readonly out: string }> {
    let out = "";
    const sink = { write: (text: string) => (out += text) };
    const code = await runCli(args, createPrinter({ out: sink, err: sink }), root, { ...(withApi ? { issues: () => api } : {}), now: () => NOW });
    return { code, out };
  }

  it("gives one small claimable target of the repository as JSON, the same for the same seed", async () => {
    const first = await run(true, "targets", "--pick", "--seed", "canon", "--json");
    expect(first.code).toBe(0);
    const pick = JSON.parse(first.out) as { seed: string; claimsRead: boolean; target: { id: string; size: string } };
    expect(pick.seed).toBe("canon");
    expect(pick.claimsRead).toBe(true);
    expect(["XS", "S"]).toContain(pick.target.size);
    expect((await run(true, "targets", "--pick", "--seed", "canon", "--json")).out).toBe(first.out);
  });

  it("gives the target and the seed as text, and with no token it tells that it did not read the claims", async () => {
    const { code, out } = await run(false, "targets", "--pick", "--seed", "canon");
    expect(code).toBe(0);
    expect(out).toMatch(/^target\./m);
    expect(out).toContain("No issue: the pull request is the claim.");
    expect(out).toContain("Give --seed canon to get it again.");
    expect(out).toContain("GITHUB_TOKEN is not set");
  });
});
