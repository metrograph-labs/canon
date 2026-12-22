import { describe, expect, it } from "vitest";
import { workText } from "./work.ts";

describe("workText", () => {
  it("ignores case, the spaces between words and the stops at the end", () => {
    expect(workText("  The Proof\n has  no `sorry`?!. ")).toBe("the proof has no `sorry`");
    expect(workText("e.g. a! b")).toBe("e.g. a! b");
    expect(workText("...")).toBe("");
    expect(workText("")).toBe("");
  });

  it("reads a long line of stops in the middle of a text in a short time", () => {
    // A pattern that starts again at each stop needs more than 5 seconds for this text, and the test then ends with an error
    const text = `${"!".repeat(400_000)}a`;
    expect(workText(text)).toBe(text);
  });
});
