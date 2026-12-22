import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { changedRecordsOf, checkPullRequest, KIND_FOLDER, readKnownIds, reportOf, roadmapIds, type KnownIds, type PullRequestFacts } from "./pr-target.ts";

const KNOWN: KnownIds = {
  targets: new Set(["target.find-copy.mark1russell7.algebra.random"]),
  items: new Set(["C8", "C10"]),
  proposals: new Set(["proposal.someone.weights"]),
  kinds: new Set(["target-kind.someone.entries"]),
};

/** This function tells if this computer lets the tests make a link. Windows refuses a link to a user with no right to make one. */
function canLink(): boolean {
  const folder = mkdtempSync(join(tmpdir(), "canon-gates-"));
  try {
    writeFileSync(join(folder, "file"), "");
    symlinkSync(join(folder, "file"), join(folder, "link"));
    return true;
  } catch {
    return false;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

function pr(body: string | null, more: Partial<PullRequestFacts> = {}): PullRequestFacts {
  return {
    body,
    author: "someone",
    authorType: "User",
    headRepo: "someone/canon",
    baseRepo: "metrograph-labs/canon",
    headRef: "close-a-target",
    ...more,
  };
}

describe("checkPullRequest", () => {
  it("passes a pull request that names a known target", () => {
    const result = checkPullRequest(pr("Target: target.find-copy.mark1russell7.algebra.random"), KNOWN);
    expect(result.verdict).toBe("named");
    expect(result.problems).toEqual([]);
  });

  it("passes a maintenance pull request that names a row of the roadmap", () => {
    expect(checkPullRequest(pr("Roadmap: C8"), KNOWN).verdict).toBe("named");
  });

  it("refuses a pull request that names nothing", () => {
    const result = checkPullRequest(pr("A good change."), KNOWN);
    expect(result.verdict).toBe("refused");
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toContain("Target: <id>");
  });

  it("refuses a target that is not a record, and a roadmap id that is not a row", () => {
    const result = checkPullRequest(pr("Target: target.made-up\nRoadmap: C99"), KNOWN);
    expect(result.verdict).toBe("refused");
    expect(result.problems).toEqual([
      "The target `target.made-up` is not a record of `ontology/target/` on the base branch, and no target kind of the base branch gives it.",
      "The roadmap item `C99` is not a row of `docs/ROADMAP.md` on the base branch.",
    ]);
  });

  it("refuses a roadmap id given as a target, because each kind has its own ids", () => {
    expect(checkPullRequest(pr("Target: C8"), KNOWN).verdict).toBe("refused");
  });

  it("refuses a new part of a split whose large target is not open on the base branch", () => {
    const base = mkdtempSync(join(tmpdir(), "canon-gates-"));
    const head = mkdtempSync(join(tmpdir(), "canon-gates-"));
    const write = (root: string, folder: string, id: string, attrs: object): void => {
      mkdirSync(join(root, folder), { recursive: true });
      writeFileSync(join(root, folder, `${id}.json`), JSON.stringify({ id, kind: id.split(".")[0], attrs }));
    };
    try {
      write(base, "ontology/target", "target.proposed.someone.large", {});
      write(head, "ontology/proposal", "proposal.someone.one", { splits: "target.proposed.someone.large" });
      write(head, "ontology/proposal", "proposal.someone.two", { splits: "target.proposed.someone.lagre" });
      write(head, "ontology/proposal", "proposal.someone.three", {});
      const result = checkPullRequest(pr("Proposal: proposal.someone.one"), readKnownIds(base, head));
      expect(result.verdict).toBe("refused");
      expect(result.problems).toEqual([
        "The proposal `proposal.someone.two` is a part of the target `target.proposed.someone.lagre`, which is not a record of `ontology/target/` on the base branch. Correct the attribute `splits`.",
      ]);
    } finally {
      for (const root of [base, head]) rmSync(root, { recursive: true, force: true });
    }
  });

  it("refuses when one of two names is not known", () => {
    expect(checkPullRequest(pr("Target: target.find-copy.mark1russell7.algebra.random\nTarget: target.x"), KNOWN).verdict).toBe(
      "refused",
    );
  });

  it("passes a proposal that the pull request adds, when its id names the author", () => {
    expect(checkPullRequest(pr("Proposal: proposal.someone.weights"), KNOWN).verdict).toBe("named");
    expect(checkPullRequest(pr("Proposal: proposal.someone.weights", { author: "SomeOne" }), KNOWN).verdict).toBe("named");
  });

  it("refuses a proposal of another author, a proposal that the pull request does not add, and a proposal with no read of the head", () => {
    const other = checkPullRequest(pr("Proposal: proposal.someone.weights", { author: "another" }), KNOWN);
    expect(other.problems).toEqual(["The proposal `proposal.someone.weights` is not a record that the pull request adds to `ontology/proposal/` with an id that starts with `proposal.another.`."]);
    expect(checkPullRequest(pr("Proposal: proposal.someone.ranks"), KNOWN).verdict).toBe("refused");
    expect(checkPullRequest(pr("Proposal: proposal.someone.weights"), { targets: KNOWN.targets, items: KNOWN.items }).verdict).toBe("refused");
  });

  it("passes a target kind that the pull request adds or changes, when its id names the author", () => {
    expect(checkPullRequest(pr("Kind: target-kind.someone.entries"), KNOWN).verdict).toBe("named");
  });

  it("refuses a target kind of another author, and a kind that the pull request does not add", () => {
    const other = checkPullRequest(pr("Kind: target-kind.someone.entries", { author: "another" }), KNOWN);
    expect(other.problems).toEqual(["The target kind `target-kind.someone.entries` is not a record that the pull request adds to or changes in `ontology/target-kind/` with an id that starts with `target-kind.another.`."]);
    expect(checkPullRequest(pr("Kind: target-kind.someone.sizes"), KNOWN).verdict).toBe("refused");
    expect(checkPullRequest(pr("Kind: target-kind.someone.entries"), { targets: KNOWN.targets, items: KNOWN.items }).verdict).toBe("refused");
  });

  it("exempts a bot", () => {
    const result = checkPullRequest(pr(null, { author: "renovate[bot]", authorType: "Bot" }), KNOWN);
    expect(result.verdict).toBe("exempt");
    expect(result.reason).toContain("renovate[bot]");
  });

  it("exempts a maintenance branch of this repository, but not the same branch name in a fork", () => {
    const own = { headRepo: "metrograph-labs/canon", headRef: "release-train/template" };
    expect(checkPullRequest(pr(null, own), KNOWN).verdict).toBe("exempt");
    expect(checkPullRequest(pr(null, { ...own, headRepo: "someone/canon" }), KNOWN).verdict).toBe("refused");
    expect(checkPullRequest(pr(null, { headRepo: "metrograph-labs/canon", headRef: "import/run-12" }), KNOWN).verdict).toBe("exempt");
  });

  it("refuses a change of the folders that only the import writes, and names at most three paths", () => {
    const named = "Target: target.find-copy.mark1russell7.algebra.random";
    expect(checkPullRequest(pr(named, { files: ["ontology/target-kind/someone.entries.json", "README.md"] }), KNOWN).verdict).toBe("named");
    const trial = checkPullRequest(pr(named, { files: ["ontology/trial/someone.entries.json"] }), KNOWN);
    expect(trial.verdict).toBe("refused");
    expect(trial.problems).toEqual(["The pull request changes `ontology/trial/someone.entries.json`. Only the daily import writes `ontology/trial/`, `ontology/count/` and `ontology/closed/`, so remove these changes from the pull request."]);
    const counts = ["ontology/count/2026-12-01.json", "ontology/count/2026-12-02.json", "ontology/count/2026-12-03.json", "ontology/count/2026-12-04.json", "ontology/count/2026-12-04.json"];
    expect(checkPullRequest(pr(named, { files: counts }), KNOWN).problems[0]).toContain("`ontology/count/2026-12-03.json` and 1 more.");
    // The old path of a renamed file counts too
    expect(checkPullRequest(pr(named, { files: ["ontology/target/x.json", "ontology/count/2026-12-01.json"] }), KNOWN).verdict).toBe("refused");
    expect(checkPullRequest(pr(null, { author: "canon-version[bot]", authorType: "Bot", files: counts }), KNOWN).verdict).toBe("exempt");
  });
});

describe("roadmapIds", () => {
  it("gives the first cell of each table row, and not the header or the rule", () => {
    const text = "| ID | Item |\n| --- | --- |\n| C1 | The repo |\n| C14 | Math |\ntext | C2 | no\n";
    expect([...roadmapIds(text)]).toEqual(["C1", "C14"]);
  });
});

describe("readKnownIds", () => {
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  });

  it("reads the id of each target record and each row of the roadmap", () => {
    const root = mkdtempSync(join(tmpdir(), "canon-gates-"));
    roots.push(root);
    mkdirSync(join(root, "ontology/target"), { recursive: true });
    mkdirSync(join(root, "docs"));
    writeFileSync(join(root, "ontology/target/a.json"), JSON.stringify({ id: "target.a", kind: "target" }));
    writeFileSync(join(root, "ontology/target/b.json"), JSON.stringify({ id: "area.b", kind: "area" }));
    writeFileSync(join(root, "docs/ROADMAP.md"), "| ID | Item |\n| --- | --- |\n| C8 | The gate |\n");
    expect(readKnownIds(root)).toEqual({ targets: new Set(["target.a"]), items: new Set(["C8"]) });
  });

  it("reads as proposals only the proposal records of the head that the base does not have", () => {
    const base = mkdtempSync(join(tmpdir(), "canon-gates-"));
    const head = mkdtempSync(join(tmpdir(), "canon-gates-"));
    roots.push(base, head);
    for (const root of [base, head]) mkdirSync(join(root, "ontology/proposal"), { recursive: true });
    writeFileSync(join(base, "ontology/proposal/someone.old.json"), JSON.stringify({ id: "proposal.someone.old", kind: "proposal" }));
    for (const name of ["old", "new"]) writeFileSync(join(head, `ontology/proposal/someone.${name}.json`), JSON.stringify({ id: `proposal.someone.${name}`, kind: "proposal" }));
    writeFileSync(join(head, "ontology/proposal/other.json"), JSON.stringify({ id: "target.other", kind: "target" }));
    expect(readKnownIds(base, head).proposals).toEqual(new Set(["proposal.someone.new"]));
    const empty = mkdtempSync(join(tmpdir(), "canon-gates-"));
    roots.push(empty);
    expect(readKnownIds(base, empty).proposals).toEqual(new Set());
  });

  it("reads as kinds the target kinds of the head that the base does not have with the same JSON", () => {
    const base = mkdtempSync(join(tmpdir(), "canon-gates-"));
    const head = mkdtempSync(join(tmpdir(), "canon-gates-"));
    roots.push(base, head);
    for (const root of [base, head]) mkdirSync(join(root, KIND_FOLDER), { recursive: true });
    const record = (name: string, program: string): string => JSON.stringify({ id: `target-kind.someone.${name}`, kind: "target-kind", attrs: { program } });
    writeFileSync(join(base, KIND_FOLDER, "someone.same.json"), record("same", "1"));
    writeFileSync(join(base, KIND_FOLDER, "someone.changed.json"), record("changed", "1"));
    writeFileSync(join(head, KIND_FOLDER, "someone.same.json"), record("same", "1"));
    writeFileSync(join(head, KIND_FOLDER, "someone.changed.json"), record("changed", "2"));
    writeFileSync(join(head, KIND_FOLDER, "someone.new.json"), record("new", "3"));
    expect(readKnownIds(base, head).kinds).toEqual(new Set(["target-kind.someone.changed", "target-kind.someone.new"]));
    expect(changedRecordsOf(base, head, KIND_FOLDER, "target-kind").map((kind) => kind.attrs)).toEqual([{ program: "2" }, { program: "3" }]);
  });

  it("reads no file of the head that is not a regular JSON object: a bad file gives no id and no error", () => {
    const base = mkdtempSync(join(tmpdir(), "canon-gates-"));
    const head = mkdtempSync(join(tmpdir(), "canon-gates-"));
    roots.push(base, head);
    mkdirSync(join(head, "ontology/proposal"), { recursive: true });
    writeFileSync(join(head, "ontology/proposal/someone.bad.json"), "{ not json: SECRET");
    writeFileSync(join(head, "ontology/proposal/someone.null.json"), "null");
    writeFileSync(join(head, "ontology/proposal/someone.good.json"), JSON.stringify({ id: "proposal.someone.good", kind: "proposal" }));
    expect(readKnownIds(base, head).proposals).toEqual(new Set(["proposal.someone.good"]));
  });

  // A link of a pull request could point at any file of the runner. Making a link on Windows needs a right that most users do not have.
  it.runIf(canLink())("reads no link of the head: not a link to a file, and not a link in place of the folder", () => {
    const base = mkdtempSync(join(tmpdir(), "canon-gates-"));
    const head = mkdtempSync(join(tmpdir(), "canon-gates-"));
    const outside = mkdtempSync(join(tmpdir(), "canon-gates-"));
    roots.push(base, head, outside);
    writeFileSync(join(outside, "record.json"), JSON.stringify({ id: "proposal.someone.outside", kind: "proposal" }));
    mkdirSync(join(head, "ontology/proposal"), { recursive: true });
    symlinkSync(join(outside, "record.json"), join(head, "ontology/proposal/someone.link.json"));
    expect(readKnownIds(base, head).proposals).toEqual(new Set());
    const folder = mkdtempSync(join(tmpdir(), "canon-gates-"));
    roots.push(folder);
    mkdirSync(join(folder, "ontology"));
    symlinkSync(outside, join(folder, "ontology/proposal"), "dir");
    expect(readKnownIds(base, folder).proposals).toEqual(new Set());
  });

  it("gives no ids for a repository with no targets and no roadmap", () => {
    const root = mkdtempSync(join(tmpdir(), "canon-gates-"));
    roots.push(root);
    expect(readKnownIds(root)).toEqual({ targets: new Set(), items: new Set() });
  });
});

describe("reportOf", () => {
  it("tells each name with its state, and each problem", () => {
    const report = reportOf(checkPullRequest(pr("Target: target.x"), KNOWN));
    expect(report).toContain("- Target `target.x`: not known");
    expect(report).toContain("is not a record");
  });

  it("tells the reason of an exemption", () => {
    expect(reportOf(checkPullRequest(pr(null, { author: "renovate[bot]", authorType: "Bot" }), KNOWN))).toContain("is a bot");
  });
});
