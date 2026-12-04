import { describe, expect, it } from "vitest";
import { namesOf } from "./names.ts";

describe("namesOf", () => {
  it("finds the target line and the roadmap line, in any case and with code font", () => {
    const body = "Some text.\n\nTarget: `target.a.b`\n- roadmap: C8\n> TARGET : target.c\nNo Target: here.";
    expect(namesOf(body)).toEqual([
      { kind: "target", id: "target.a.b" },
      { kind: "roadmap", id: "C8" },
      { kind: "target", id: "target.c" },
    ]);
  });

  it("finds the proposal line and the kind line", () => {
    expect(namesOf("Proposal: `proposal.someone.weights`\n- PROPOSAL: proposal.someone.ranks")).toEqual([
      { kind: "proposal", id: "proposal.someone.weights" },
      { kind: "proposal", id: "proposal.someone.ranks" },
    ]);
    expect(namesOf("Kind: `target-kind.someone.entries`")).toEqual([{ kind: "kind", id: "target-kind.someone.entries" }]);
  });

  it("finds no name in an empty body", () => {
    expect(namesOf(null)).toEqual([]);
    expect(namesOf("")).toEqual([]);
  });

  it("finds no name in a sentence that only tells about a target", () => {
    expect(namesOf("This closes the target: target.a and more.")).toEqual([]);
  });
});
