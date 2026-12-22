import { closeRateOf, targetSpansOf } from "@mark1russell7/canon-ontology";
import { describe, expect, it } from "vitest";
import { blobsOf, type Git, readTargetHistory } from "./target-history.ts";

/** A fake git with three versions of the targets. The object ids are `aa`, `bb` and `cc`. */
const blobs: Readonly<Record<string, string>> = {
  aa: JSON.stringify({ id: "target.find-copy.a", attrs: { claimable: true, title: "The é of a title\nhas two bytes" } }),
  bb: JSON.stringify({ id: "target.find-copy.b", attrs: { claimable: true } }),
  cc: JSON.stringify({ id: "target.find-copy.b", attrs: { claimable: false } }),
  dd: "not JSON",
};
const trees: Readonly<Record<string, readonly string[]>> = { one: ["aa", "bb", "dd"], two: ["aa", "cc"], three: ["cc"] };

function fakeGit(shallow = false): { readonly git: Git; readonly calls: string[] } {
  const calls: string[] = [];
  const git: Git = (args, input) => {
    calls.push(args.join(" "));
    if (args[0] === "rev-parse") return Promise.resolve(`${String(shallow)}\n`);
    if (args[0] === "log") return Promise.resolve("one 86400\ntwo 172800\nthree 259200\n");
    if (args[0] === "ls-tree") return Promise.resolve((trees[args[2] ?? ""] ?? []).map((id) => `100644 blob ${id}\tontology/target/${id}.json\n`).join(""));
    return Promise.resolve((input ?? "").trim().split("\n").map((id) => `${id} blob ${String(Buffer.byteLength(blobs[id] ?? ""))}\n${blobs[id] ?? ""}\n`).join(""));
  };
  return { git, calls };
}

describe("readTargetHistory", () => {
  it("gives the claimable targets of each version, and reads the content of each object one time", async () => {
    const { git, calls } = fakeGit();
    const history = await readTargetHistory(git, "main");
    expect(history).toEqual([
      { at: 86_400_000, claimable: ["target.find-copy.a", "target.find-copy.b"] },
      { at: 172_800_000, claimable: ["target.find-copy.a"] },
      { at: 259_200_000, claimable: [] },
    ]);
    expect(calls[1]).toBe("log --reverse --first-parent --format=%H %ct main -- ontology/target");
    expect(calls.filter((call) => call.startsWith("cat-file"))).toHaveLength(1);
    expect(closeRateOf(targetSpansOf(history), { now: 5 * 86_400_000, days: 2 })).toMatchObject({ targets: 2, closed: 2, window: { share: 1 } });
  });

  it("refuses a shallow clone", async () => {
    await expect(readTargetHistory(fakeGit(true).git)).rejects.toThrow("This clone is shallow");
  });
});

describe("blobsOf", () => {
  it("throws for an object that git does not have", () => {
    expect(() => blobsOf("abc missing\n")).toThrow("no content for the object abc");
    expect(blobsOf("")).toEqual(new Map());
  });
});
