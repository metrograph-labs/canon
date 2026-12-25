import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LIVE_COUNT_LIMIT } from "@mark1russell7/canon-ontology";
import { random } from "@mark1russell7/rigor-generators";
import { afterAll, describe, expect, it } from "vitest";
import { LIVE_LIMITS, LIVE_STEPS, liveAnswer, liveRung, liveText } from "./rung-live.ts";
import { RUNG_FORMAT, type RungLine } from "./rungs.ts";

/** This function gives the lines of a rung at which each reader holds. */
function good(rung: number, targets = rung): readonly RungLine[] {
  const base = { format: RUNG_FORMAT, rung } as const;
  return [
    ...LIVE_STEPS.map((step): RungLine => ({ ...base, step, round: 1, exit: 0, wallMs: 1000, peakMiB: 500 })),
    { ...base, step: "sizes", round: 0, facts: { targets } },
    { ...base, step: "payload", round: 0, facts: { distBytes: 1_000_000 } },
    { ...base, step: "page", round: 0, facts: { rounds: 1, errorRounds: 0 } },
  ];
}

/** This function gives the lines with a change of the lines of one step of one rung. */
function change(lines: readonly RungLine[], rung: number, step: string, next: Partial<RungLine>): readonly RungLine[] {
  return lines.map((line) => (line.rung === rung && line.step === step ? { ...line, ...next } : line));
}

const THREE = [...good(1000), ...good(10_000, 10_100), ...good(100_000, 99_800)];

describe("liveAnswer", () => {
  it("gives the largest rung that holds, and no more than its goal or its measured count", () => {
    expect(liveAnswer(THREE).holds).toBe(99_800);
    expect(liveAnswer([...good(1000), ...good(10_000, 10_100)]).holds).toBe(10_000);
    expect(liveAnswer([])).toEqual({ rungs: [], holds: undefined });
  });

  it.each([
    ["targets --json", { wallMs: LIVE_LIMITS.readMs + 1 }, "`targets --json` takes 60.00 s"],
    ["site build", { wallMs: LIVE_LIMITS.buildMs + 10 }, "`site build` takes"],
    ["mcp", { peakMiB: 5000 }, "`mcp` uses"],
    ["check", { fault: "exit 1: a text", exit: 1 }, "`check` has a fault: exit 1: a text"],
    ["git status", { exit: 128 }, "`git status` has a fault: exit 128"],
    ["payload", { facts: { distBytes: 2e9 } }, "the site has"],
    ["page", { facts: { errorRounds: 1 } }, "the page has an error in 1 rounds"],
    ["page", { fault: "the scene did not open in its time limit" }, "the page has a fault: the scene did not open"],
  ])("stops at the largest rung when %s is over its limit or has a fault", (step, next, reason) => {
    const answer = liveAnswer(change(THREE, 100_000, step, next));
    expect(answer.holds).toBe(10_000);
    expect(answer.rungs[2]?.stops.join()).toContain(reason);
  });

  it("gives the build of the site more time than a read", () => {
    expect(liveRung(change(THREE, 1000, "site build", { wallMs: LIVE_LIMITS.readMs * 2 }), 1000).stops).toEqual([]);
  });

  it("takes a missing measure as no answer, for each step, the site and the page", () => {
    for (const step of [...LIVE_STEPS, "payload", "page"]) {
      const answer = liveAnswer(THREE.filter((line) => line.rung !== 100_000 || line.step !== step));
      expect(answer.holds, step).toBe(10_000);
      expect(answer.rungs[2]?.missing, step).toHaveLength(1);
    }
    const skipped = THREE.map((line): RungLine => (line.rung === 100_000 && line.step === "mcp" ? { format: line.format, rung: line.rung, step: line.step, round: 1, skipped: "no time" } : line));
    expect(liveAnswer(skipped).rungs[2]?.missing).toEqual(["mcp"]);
  });

  it("holds a rung only when each smaller rung holds, for each seeded set of stops", () => {
    const rng = random("rung-live stops");
    const goals = [1000, 3000, 10_000, 30_000, 100_000];
    for (let index = 0; index < 40; index += 1) {
      const bad = goals.filter(() => rng.below(4) === 0);
      const lines = goals.flatMap((goal) => (bad.includes(goal) ? change(good(goal), goal, "board", { wallMs: 10 ** 6 }) : good(goal)));
      const first = goals.findIndex((goal) => bad.includes(goal));
      expect(liveAnswer(lines).holds).toBe(first === -1 ? 100_000 : goals[first - 1]);
    }
  });
});

describe("liveText", () => {
  it("tells that the limit can go up, that no measure lets it go up, or that the rungs do not hold it", () => {
    expect(liveText(liveAnswer(THREE), 10_000)).toContain("`LIVE_COUNT_LIMIT` is 10,000, and it can go up to 99,800");
    const stop = change(THREE, 100_000, "mcp", { peakMiB: 5000 });
    expect(liveText(liveAnswer(stop), 10_000)).toContain("no measure of this run lets it go up");
    expect(liveText(liveAnswer(stop), 10_000)).toMatch(/\| 99,800 \| stops \| `mcp` uses/);
    expect(liveText(liveAnswer(change(THREE, 1000, "mcp", { peakMiB: 5000 })), 10_000)).toContain("the rungs do not hold it");
    expect(liveText(liveAnswer(good(1000)), 10_000)).toContain("no measure of this run lets it go up");
    expect(liveText(liveAnswer([]), 10_000)).toBe("No rung has a line.");
  });
});

describe("the command live", () => {
  const folder = mkdtempSync(join(tmpdir(), "rung-live-"));
  afterAll(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  it("reads the lines of a folder and writes the answer against the limit of the ontology", () => {
    writeFileSync(join(folder, "lines.jsonl"), THREE.map((line) => JSON.stringify(line)).join("\n"));
    const out = join(folder, "live.md");
    const run = spawnSync(process.execPath, [join(import.meta.dirname, "rungs-main.ts"), "live", folder, "--out", out], { encoding: "utf8", env: { ...process.env, GITHUB_STEP_SUMMARY: "" } });
    expect(run.stderr).toBe("");
    expect(run.status).toBe(0);
    expect(readFileSync(out, "utf8")).toBe(run.stdout);
    expect(run.stdout).toContain(`\`LIVE_COUNT_LIMIT\` is ${LIVE_COUNT_LIMIT.toLocaleString("en-US")}, and it can go up to 99,800`);
  }, 30_000);
});

describe("the workflow of the rungs", () => {
  const text = readFileSync(join(import.meta.dirname, "..", "..", "..", ".github", "workflows", "rungs.yml"), "utf8");

  it("starts each scheduled set of rungs with values of its own, and gives the answer in the job of the table", () => {
    const crons = [...text.matchAll(/^ {4}- cron: "([^"]+)"/gm)].map((match) => match[1] ?? "");
    expect(crons).toHaveLength(2);
    for (const cron of crons) expect(text).toContain(`"${cron}") RUNGS=`);
    expect(text).toMatch(/RUNGS="1000 10000 30000 100000"/);
    expect(text).toMatch(/RUNGS="10000 100000 1000000"/);
    expect(text).toContain('rungs-main.ts live "$RUNNER_TEMP/rungs"');
  });
});
