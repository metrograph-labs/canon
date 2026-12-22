import { mulberry32 } from "@mark1russell7/rigor-generators";
import { describe, expect, it } from "vitest";
import { KIND_NOTICE_TITLE, kindNoticeCommand, kindNoticeText, readKindNotice, readKindNotices } from "./kind-notice.ts";

const notice = { kind: "target-kind.ann.entries", targets: 12, homed: 7 };
const annotationOf = (message: string, title = KIND_NOTICE_TITLE, level = "notice"): unknown => ({ path: ".github", start_line: 1, annotation_level: level, title, message });

describe("the notice of a kind", () => {
  it("is a workflow command with a title and the counts", () => {
    expect(kindNoticeCommand(notice)).toBe("::notice title=Targets of a target kind::target-kind.ann.entries gives 12 targets over the records of the base branch, 7 with a home.");
  });

  it("gives no command for an id that is not the id of a kind", () => {
    for (const kind of ["target-kind.ann", "target-kind.ann.a\n::notice::x", "target-kind.Ann.a", ""]) expect(kindNoticeCommand({ ...notice, kind })).toBeUndefined();
  });

  it("reads each count that it writes", () => {
    for (let seed = 0; seed < 60; seed += 1) {
      const random = mulberry32(seed);
      const targets = Math.floor(random() * 10 ** Math.floor(random() * 7));
      const one = { kind: `target-kind.a${String(seed)}.b-${String(seed)}`, targets, homed: Math.floor(random() * (targets + 1)) };
      expect(readKindNotice(annotationOf(kindNoticeText(one))), `seed ${String(seed)}`).toEqual(one);
    }
  });

  it("does not read another annotation", () => {
    expect(readKindNotice(annotationOf(kindNoticeText(notice), "Another title"))).toBeUndefined();
    expect(readKindNotice(annotationOf(kindNoticeText(notice), KIND_NOTICE_TITLE, "failure"))).toBeUndefined();
    expect(readKindNotice(annotationOf(`${kindNoticeText(notice)} More.`))).toBeUndefined();
    expect(readKindNotice(annotationOf(kindNoticeText({ ...notice, kind: "target-kind.ann" })))).toBeUndefined();
    expect(readKindNotice(undefined)).toBeUndefined();
  });
});

describe("readKindNotices", () => {
  it("reads the annotations of the newest check run of the gate", async () => {
    const paths: string[] = [];
    const counts = await readKindNotices("abc", (path) => {
      paths.push(path);
      return Promise.resolve(path.includes("/commits/") ? { check_runs: [{ id: 4 }, { id: 9 }] } : [annotationOf("Other.", "Other"), annotationOf(kindNoticeText(notice))]);
    }, "o/r");
    expect(counts).toEqual([notice]);
    expect(paths).toEqual(["/repos/o/r/commits/abc/check-runs?check_name=Target+named&status=completed&filter=latest", "/repos/o/r/check-runs/9/annotations?per_page=100"]);
  });

  it("gives undefined before the gate completes, and an empty list for a pull request with no kind", async () => {
    expect(await readKindNotices("abc", () => Promise.resolve({ check_runs: [] }))).toBeUndefined();
    expect(await readKindNotices("abc", (path) => Promise.resolve(path.includes("/commits/") ? { check_runs: [{ id: 4 }] } : []))).toEqual([]);
  });

  it("does not hide a refused read", async () => {
    await expect(readKindNotices("abc", () => Promise.reject(new Error("status 403")))).rejects.toThrow("status 403");
  });
});
