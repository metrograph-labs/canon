import { closeRateOf, targetSpansOf } from "@mark1russell7/canon-ontology";
import { describe, expect, it } from "vitest";
import { blobsOf, type Git, readPastTargets, readTargetHistory } from "./target-history.ts";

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

describe("readPastTargets", () => {
  const target = (id: string, title: string): string => JSON.stringify({ id, kind: "target", attrs: { title, gap: "find-copy", home: "acme/rigor", size: "S", claimable: true } });
  const texts: Readonly<Record<string, string>> = { a1: target("target.find-copy.a", "Old"), a2: target("target.find-copy.a", "New"), b1: target("target.find-copy.b", "B"), c1: "not JSON" };
  const versions: Readonly<Record<string, readonly string[]>> = { one: ["a1", "b1", "c1"], two: ["a2"], three: ["a2", "b1"], four: ["b1"] };
  const git: Git = (args, input) => {
    if (args[0] === "rev-parse") return Promise.resolve("false\n");
    if (args[0] === "log") return Promise.resolve("one 86400\ntwo 172800\nthree 259200\nfour 345600\n");
    if (args[0] === "ls-tree") return Promise.resolve((versions[args[2] ?? ""] ?? []).map((id) => `100644 blob ${id}\tontology/target/${id}.json\n`).join(""));
    return Promise.resolve((input ?? "").trim().split("\n").map((id) => `${id} blob ${String(Buffer.byteLength(texts[id] ?? ""))}\n${texts[id] ?? ""}\n`).join(""));
  };

  it("gives the last version of each target, and the commit that took it away, also after it came back", async () => {
    const { targets, from } = await readPastTargets(git);
    expect(from).toBe(86_400_000);
    expect([...targets.keys()].sort()).toEqual(["target.find-copy.a", "target.find-copy.b"]);
    expect(targets.get("target.find-copy.a")).toMatchObject({ target: { attrs: { title: "New" } }, left: { commit: "four", at: "1970-01-05T00:00:00.000Z" } });
    expect(targets.get("target.find-copy.b")).not.toHaveProperty("left");
  });
});

describe("blobsOf", () => {
  it("throws for an object that git does not have", () => {
    expect(() => blobsOf("abc missing\n")).toThrow("no content for the object abc");
    expect(blobsOf("")).toEqual(new Map());
  });
});
