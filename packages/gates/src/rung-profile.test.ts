import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type CpuProfile, ownTimes, profileFile, profileFlags, profileTable, profileText, readProfiles } from "./rung-profile.ts";

const frame = (id: number, functionName: string, url: string): CpuProfile["nodes"][number] => ({ id, callFrame: { functionName, url } });

describe("the profile of a step", () => {
  it("gives a function one name at each build, with no number of the bundler", () => {
    expect(profileFile("file:///w/site/node_modules/.vite-temp/vite.config.ts.timestamp-1798577678913-f5594dc8587e4.mjs")).toBe(".vite-temp/vite.config.ts.mjs");
    expect(profileFile("file:///w/ontology/src/load.ts")).toBe("src/load.ts");
    expect(profileFile("")).toBe("");
  });

  it("adds the own time of a function over its calls and its threads, and leaves the idle time out", () => {
    const one: CpuProfile = { nodes: [frame(1, "slow", "file:///a/src/x.ts"), frame(2, "slow", "file:///a/src/x.ts"), frame(3, "(idle)", ""), frame(4, "", "file:///a/src/x.ts")], samples: [1, 2, 3, 4], timeDeltas: [1000, 2000, 90_000, 500] };
    const two: CpuProfile = { nodes: [frame(1, "slow", "file:///a/src/x.ts"), frame(2, "slow", "file:///a/src/y.ts")], samples: [1, 2, 9], timeDeltas: [4000, 100, 70] };
    const times = ownTimes([one, two]);
    expect(times).toEqual([
      { name: "slow", file: "src/x.ts", ms: 7 },
      { name: "(anonymous)", file: "src/x.ts", ms: 0.5 },
      { name: "slow", file: "src/y.ts", ms: 0.1 },
    ]);
    expect(ownTimes([one, two], 1)).toEqual(times.slice(0, 1));
    expect(profileTable(times.slice(0, 1))).toContain("| `slow` | `src/x.ts` | 0.01 s |");
  });

  it("reads the file that Node.js writes with the flags", () => {
    const folder = mkdtempSync(join(tmpdir(), "rung-profile-"));
    try {
      const script = join(folder, "busy.mjs");
      writeFileSync(script, "function busy() { const end = performance.now() + 60; while (performance.now() < end); }\nbusy();\n");
      const none = readProfiles(folder);
      expect(none).toEqual({ profiles: [], broken: [] });
      expect(profileText(none)).toBe("The profile has no time of a function, so the rung has no profile file.");
      execFileSync(process.execPath, [...profileFlags(folder), script]);
      expect(ownTimes(readProfiles(folder).profiles).find((time) => time.name === "busy")?.ms).toBeGreaterThan(0);
      // A step that stops leaves half of a file. The other profiles still count.
      writeFileSync(join(folder, "half.cpuprofile"), '{"nodes":[');
      const read = readProfiles(folder);
      expect(read.broken).toEqual(["half.cpuprofile"]);
      expect(profileText(read)).toContain("| `busy` |");
      expect(profileText(read)).toContain("The file half.cpuprofile is not a full profile.");
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
