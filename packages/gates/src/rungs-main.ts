// The rungs of the ontology (roadmap C115): the workflow `rungs.yml` starts this file in CI, never on a shared computer.
// - grow: it keeps the first rows of each fact set of a clone, and it adds seeded copies of the other records, for a goal
//   count of targets.
// - measure: it starts each step of the read path in a fresh process, some steps in rounds, and writes one line each.
//   A step with no time in the budget of the rung, or with too little disk, does not start. Its line has the reason.
// - page: it gives the line of the page from the lines of the timing run of the site.
// - table: it reads the lines of each rung and gives the table in Markdown.
// - laws: it fits the law of each cost over the count of targets, and it exits with 1 when the gate of the laws fails.
// - live: it tells if the limit of the live targets can go up, from the measures of the rungs.
// - site: it predicts the size of the site at ten times the targets of today, from the sizes of `data/site-size.json`. It
//   exits with 1 when the store of the site does not hold that size.
// - count: it makes rungs in memory and counts the files and the rows of each read. It exits with 1 when the gate fails.
// - shape: it writes the shape of the real ontology: the records, the relations, the claims and the lengths of the texts
//   of each kind, and of the targets of each rule.
// Usage: node packages/gates/src/rungs-main.ts grow <root> --goal <count> --seed <text> --out <file> [--no-kind]
//        node packages/gates/src/rungs-main.ts measure <root> --goal <count> --rounds <count> --out <file> [--minutes <count>]
//        node packages/gates/src/rungs-main.ts page <timing file> --goal <count> --out <file> [--fault <text>]
//        node packages/gates/src/rungs-main.ts table <folder> [--out <file>]
//        node packages/gates/src/rungs-main.ts laws <folder> [--goals <counts>] [--out <file>]
//        node packages/gates/src/rungs-main.ts live <folder> [--out <file>]
//        node packages/gates/src/rungs-main.ts site <root> [--out <file>]
//        node packages/gates/src/rungs-main.ts count <root> --goals <counts> [--seed <text>] [--out <file>]
//        node packages/gates/src/rungs-main.ts shape <root> --out <file>
import { appendFileSync, cpSync, createReadStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statfsSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";
import { type EntityRecord, LIVE_COUNT_LIMIT, pathOfId, readOntology, recordText } from "@mark1russell7/canon-ontology";
import { benchEnv, childLine, startProcess } from "@mark1russell7/rigor-bench/fresh";
import { errorMessage } from "@mark1russell7/text";
import { costLaws, HEAP_STEP, lawTable, LEAST_RUNGS, PROFILE_STEP } from "./rung-laws.ts";
import { busyMs, GC_TRACE, gcParts, gcProblems, gcRounds } from "./rung-gc.ts";
import { liveAnswer, liveText } from "./rung-live.ts";
import { BUILD_STEP, cutByBudget, faultReason, heapProblems, limitText, memoryStopText, runnerLimits, skipReason, STANDARD_RUNNER, stepArgv, usableMemoryMiB } from "./rung-limits.ts";
import { HEAP_FLAG } from "./rung-report.ts";
import { copyRecords, pageLine, RUNG_FORMAT, type RungLine, rungLineOf, rungParts, rungTable, startFiles } from "./rungs.ts";
import { RUNG_SEED, rungProcedures } from "./rung-procedures.ts";
import { runProcedure } from "./typed-procedure.ts";
import { ownTimes, profileFlags, profileText, readProfiles } from "./rung-profile.ts";
import { factProblems, readTable } from "./rung-reads.ts";
import { largestByPart, RUNS_FILE, siteDrift, type SiteSize, type SiteSizes, siteSizesOf, siteText, withRuns } from "./rung-site.ts";
import { type RungPredictions, scoreTable, timeTable } from "./rung-predictions.ts";

const USAGE = [
  "Usage: node packages/gates/src/rungs-main.ts grow <root> --goal <count> --seed <text> --out <file> [--no-kind]",
  "       node packages/gates/src/rungs-main.ts measure <root> --goal <count> --rounds <count> --out <file> [--minutes <count>]",
  "       node packages/gates/src/rungs-main.ts page <timing file> --goal <count> --out <file> [--fault <text>]",
  "       node packages/gates/src/rungs-main.ts table <folder> [--out <file>]",
  "       node packages/gates/src/rungs-main.ts laws <folder> [--goals <counts>] [--out <file>]",
  "       node packages/gates/src/rungs-main.ts live <folder> [--out <file>]",
  "       node packages/gates/src/rungs-main.ts site <root> [--out <file>]",
  "       node packages/gates/src/rungs-main.ts count <root> --goals <counts> [--seed <text>] [--out <file>]",
  "       node packages/gates/src/rungs-main.ts shape <root> --out <file>",
].join("\n");

const HERE = dirname(fileURLToPath(import.meta.url));
const REPORT = join(HERE, "rung-report.ts");
const STEP = join(HERE, "rung-step.ts");
/** The predictions of the counts, from before the first run. */
const PREDICTIONS = join(HERE, "..", "data", "rung-predictions.json");
/** The sizes of the site at some rungs, for the gate of each request. */
const SITE_SIZES = join(HERE, "..", "data", "site-size.json");
/** The root of this repository. The gate of the site counts the targets of today in it. */
const REPOSITORY = join(HERE, "..", "..", "..");
/** The longest time of one step: 30 minutes. A step at the time limit gives a line with a fault, and the run goes on. */
const STEP_TIME_MS = STANDARD_RUNNER.stepMs;
/** The most output of one step that the parent keeps. The large outputs go to a counter in the step. */
const STEP_OUTPUT = 64 * 2 ** 20;

/** This function writes one line of a rung to the file `out`, at once, so a stop keeps the lines before it. */
function writeLine(out: string, line: RungLine): void {
  appendFileSync(out, `${JSON.stringify(line)}\n`);
  if (line.skipped !== undefined) process.stdout.write(`${line.step} ${String(line.round)}: skipped, ${line.skipped}\n`);
  else process.stdout.write(`${line.step} ${String(line.round)}: ${line.wallMs === undefined ? "" : `${(line.wallMs / 1000).toFixed(2)} s`}${line.fault === undefined ? "" : ` (${line.fault})`}\n`);
}

/** The context of the steps of one rung. */
interface Rung {
  readonly root: string;
  readonly goal: number;
  readonly out: string;
  /** The folder of the report files of the steps. */
  readonly reports: string;
  /** The start of the rung, on the clock of `performance.now`. */
  readonly start: number;
  /** The time budget of the rung, in milliseconds. A step that has no time left gives a line with `skipped`. */
  readonly budgetMs: number;
  /** The time and the fault of the last round of each step. */
  readonly last: Map<string, { readonly wallMs: number; readonly fault: boolean }>;
}

/**
 * The settings of each commit of a rung. A commit of many files starts a `git gc` in the background, and the measured
 * `git gc` then fails on its lock.
 */
const AUTHOR: readonly string[] = ["-c", "user.name=rungs", "-c", "user.email=rungs@example.invalid", "-c", "maintenance.auto=false", "-c", "gc.auto=0"];

/** This function gives the free disk of the folder, in bytes. */
function freeDisk(folder: string): number {
  const disk = statfsSync(folder);
  return disk.bavail * disk.bsize;
}

/**
 * This function starts one step and writes its line. With `report`, the step starts with the reporter, and its line
 * has the time and the memory peak of its process and its facts. It gives the facts of the step. A step with no time
 * or disk left does not start, and its line has the reason. The option `needBytes` gives the disk that the step needs.
 * The option `plain` names the step that this step measures again. After a fault of that step, this step does not start.
 * The option `before` prepares a step that starts, outside its time. The option `after` gives more facts of its end, and it
 * runs after each end of the process.
 */
async function step(rung: Rung, name: string, round: number, argv: readonly string[], options: { readonly cwd?: string; readonly report?: boolean; readonly needBytes?: number; readonly flags?: readonly string[]; readonly plain?: string; readonly before?: () => void; readonly after?: () => Readonly<Record<string, number>> } = {}): Promise<Readonly<Record<string, number>>> {
  const plain = options.plain === undefined ? undefined : (rung.last.get(options.plain) ?? { wallMs: 0, fault: true });
  const last = rung.last.get(name) ?? plain;
  const elapsedMs = performance.now() - rung.start;
  const skipped = skipReason({ round, elapsedMs, budgetMs: rung.budgetMs, lastMs: last?.wallMs, lastFault: last?.fault, plainFault: plain?.fault, freeBytes: freeDisk(rung.root), needBytes: options.needBytes });
  if (skipped !== undefined) {
    writeLine(rung.out, { format: RUNG_FORMAT, rung: rung.goal, step: name, round, skipped });
    return {};
  }
  const report = options.report ?? true;
  const file = join(rung.reports, `${String(round)}-${name.replace(/[^a-z0-9]+/gi, "-")}.json`);
  rmSync(file, { force: true });
  process.env["RUNG_REPORT"] = report ? file : "";
  options.before?.();
  const start = performance.now();
  // The preparation used a part of the budget
  const leftMs = Math.max(1, rung.budgetMs - (start - rung.start));
  const exit = await startProcess(report ? stepArgv(REPORT, argv, usableMemoryMiB(), options.flags) : argv, { timeoutMs: Math.min(STEP_TIME_MS, leftMs), maxBuffer: STEP_OUTPUT, cwd: options.cwd ?? rung.root });
  const wallMs = performance.now() - start;
  const ended = options.after?.() ?? {};
  if (cutByBudget({ timedOut: exit.timedOut === true, measuresAgain: options.plain !== undefined, leftMs, stepMs: STEP_TIME_MS })) {
    writeLine(rung.out, { format: RUNG_FORMAT, rung: rung.goal, step: name, round, skipped: "the time budget of the rung ended in the step" });
    return {};
  }
  let fault = exit.timedOut === true ? "time limit" : exit.error;
  if (fault === undefined && exit.code !== 0) fault = `exit ${String(exit.code)}: ${faultReason(exit.stderr)}`;
  let facts: Readonly<Record<string, number>> = {};
  let peakMiB: number | undefined;
  if (report) {
    try {
      const child = childLine(existsSync(file) ? readFileSync(file, "utf8") : "");
      if (child.skipped === undefined) {
        peakMiB = child.peakRss === undefined ? undefined : child.peakRss / 2 ** 20;
        const extra = child.extra?.["facts"];
        if (typeof extra === "object" && extra !== null) facts = extra as Readonly<Record<string, number>>;
        facts = { ...facts, workMs: child.ms };
      }
    } catch (error) {
      fault ??= `no report: ${errorMessage(error)}`;
    }
  }
  facts = { ...facts, ...ended };
  rung.last.set(name, { wallMs, fault: fault !== undefined });
  writeLine(rung.out, {
    format: RUNG_FORMAT,
    rung: rung.goal,
    step: name,
    round,
    wallMs,
    ...(peakMiB === undefined ? {} : { peakMiB }),
    exit: exit.code,
    ...(fault === undefined ? {} : { fault }),
    facts,
  });
  return facts;
}

/** This function gives the stdout of a git command, or throws with its last error line. */
async function git(root: string, args: readonly string[]): Promise<string> {
  const exit = await startProcess(["git", ...args], { timeoutMs: STEP_TIME_MS, maxBuffer: STEP_OUTPUT, cwd: root });
  if (exit.code !== 0) throw new Error(`git ${args.join(" ")}: ${faultReason(exit.stderr)}`);
  return exit.stdout;
}

/** This function gives the count and the bytes of the files of a folder and its subfolders, and the disk that they use. */
function folderSize(folder: string): { readonly files: number; readonly bytes: number; readonly disk: number } {
  let files = 0;
  let bytes = 0;
  let disk = 0;
  for (const name of readdirSync(folder, { recursive: true, encoding: "utf8" })) {
    const stat = statSync(join(folder, name));
    if (!stat.isFile()) continue;
    files += 1;
    bytes += stat.size;
    // A block of `stat` has 512 bytes. A small file uses one page of the disk, which is more than its bytes.
    disk += stat.blocks * 512;
  }
  return { files, bytes, disk };
}

/** The command `grow`: the cut of the fact sets, the copies of the real records, and the target kind of the rung. */
async function grow(root: string, goal: number, seed: string, out: string, kind: boolean): Promise<void> {
  const start = performance.now();
  // The limits of this runner, from before the growth
  const { bavail, bsize, ffree } = statfsSync(root);
  const runner = { memoryMiB: usableMemoryMiB(), freeDiskBytes: bavail * bsize, freeFiles: ffree };
  const whole = readOntology(root);
  const { base, extra, keyedTo, plan, kindTargets } = rungParts(whole, goal, seed, kind);
  const folders = new Set<string>();
  let written = 0;
  const write = (record: EntityRecord): void => {
    const path = join(root, pathOfId(record.id));
    const folder = dirname(path);
    if (!folders.has(folder)) {
      mkdirSync(folder, { recursive: true });
      folders.add(folder);
    }
    writeFileSync(path, recordText(record));
    written += 1;
  };
  for (const [index, { record }] of base.records.entries()) if (record !== whole.records[index]?.record) write(record);
  for (const record of extra) write(record);
  for (const record of copyRecords(base.records.map((loaded) => loaded.record), plan.copies, seed, keyedTo)) write(record);
  const commit = (await git(root, ["rev-parse", "HEAD"])).trim();
  writeLine(out, {
    format: RUNG_FORMAT,
    rung: goal,
    step: "grow",
    round: 0,
    wallMs: performance.now() - start,
    facts: { ...plan, written, baseKindTargets: kindTargets, ...runner },
    seed,
    commit,
    env: { ...benchEnv() },
  });
}

/**
 * This function measures `git add`, `git commit` and `git gc` of the new records in rounds. The first round is the
 * repository of the rung, so the later steps have its commit. Each later round does the same work on a copy of the folder
 * `.git` from before the add. A copy of the loose objects is not an equal start: git removes copied files faster.
 * Then the same count of rounds measures `git gc` of a repository that is packed already: the cost of each later one.
 */
async function measureGit(rung: Rung, rounds: number): Promise<void> {
  // The folder is next to the repository, so the copies are on the same disk
  const folder = mkdtempSync(join(dirname(rung.root), "rung-git-"));
  const start = join(folder, "start");
  const copy = join(folder, "copy");
  const trace = join(folder, "trace.json");
  const repository = join(rung.root, ".git");
  cpSync(repository, start, { recursive: true });
  // Git writes a loose object for each record, and a small file uses one page of the disk
  const needBytes = folderSize(join(rung.root, "ontology")).disk;
  let busy = 0;
  const before = (): void => {
    rmSync(trace, { force: true });
    process.env[GC_TRACE] = trace;
    busy = busyMs();
  };
  const after = (): Readonly<Record<string, number>> => {
    const cpuMs = busyMs() - busy;
    Reflect.deleteProperty(process.env, GC_TRACE);
    return { ...(existsSync(trace) ? gcParts(readFileSync(trace, "utf8")) : {}), cpuMs };
  };
  for (let round = 1; round <= rounds; round += 1) {
    if (round > 1) cpSync(start, copy, { recursive: true });
    const at = ["git", `--git-dir=${round === 1 ? repository : copy}`, `--work-tree=${rung.root}`];
    await step(rung, "git add", round, [...at, "add", "-A", "ontology"], { report: false, needBytes });
    await step(rung, "git commit", round, [...at, ...AUTHOR, "commit", "-q", "--no-verify", "-m", "rung"], { report: false });
    await step(rung, "git gc", round, [...at, "gc", "-q"], { report: false, before, after });
    rmSync(copy, { recursive: true, force: true });
  }
  for (let round = 1; round <= rounds; round += 1) await step(rung, "git gc again", round, ["git", "gc", "-q"], { report: false, before, after });
  rmSync(folder, { recursive: true, force: true });
}

/** The read steps of each round: the canon CLI, the board, the MCP server and the status of git. */
const READ_STEPS: readonly (readonly [string, readonly string[]])[] = [
  ["check", ["cli", "check"]],
  ["targets --check", ["cli", "targets", "--check"]],
  ["targets --json", ["cli", "targets", "--json"]],
  ["count --json", ["cli", "count", "--json"]],
  ["results --json", ["cli", "results", "--json"]],
  ["index", ["cli", "index"]],
  ["engine", ["cli", "engine"]],
  ["board", ["board"]],
  ["mcp", ["mcp"]],
  ["reads", ["reads"]],
];

/** The step that writes a file for each target. */
const WRITE_STEP = "targets --write";

/** The read steps with no measure of their live heap: the step that only measures, and a step that does not read the targets. */
const NO_HEAP: readonly string[] = ["reads", "results --json"];

/** The command `measure`: the write of the targets, the commit, the reads in rounds, the clone, an edit and the site build. */
async function measure(root: string, goal: number, rounds: number, out: string, budgetMs: number): Promise<void> {
  const rung: Rung = { root, goal, out, reports: mkdtempSync(join(tmpdir(), "rung-reports-")), start: performance.now(), budgetMs, last: new Map() };
  await step(rung, WRITE_STEP, 1, [STEP, root, "cli", "targets", "--write"]);
  await measureGit(rung, gcRounds(rounds));

  let targets = 0;
  for (let round = 1; round <= rounds; round += 1) {
    for (const [name, args] of READ_STEPS) {
      const facts = await step(rung, name, round, [STEP, root, ...args]);
      if (name === "board" && typeof facts["targets"] === "number") targets = facts["targets"];
    }
    await step(rung, "git status", round, ["git", "status", "--porcelain"], { report: false });
  }

  const size = folderSize(join(root, "ontology"));
  const clones = mkdtempSync(join(tmpdir(), "rung-clones-"));
  for (let round = 1; round <= rounds; round += 1) {
    const target = join(clones, String(round));
    await step(rung, "git clone --depth 1", round, ["git", "clone", "-q", "--no-local", "--depth", "1", pathToFileURL(root).href, target], { report: false, cwd: clones, needBytes: size.disk });
    rmSync(target, { recursive: true, force: true });
  }

  // The count of the calls is the same in each round
  await step(rung, "calls", 1, [STEP, root, "calls"]);

  // An edit of one record: the status, the commit and the check of the ontology after one change.
  const edited = readdirSync(join(root, "ontology", "function")).sort()[0];
  if (edited !== undefined) {
    const path = join(root, "ontology", "function", edited);
    const before = readFileSync(path, "utf8");
    const record = JSON.parse(before) as EntityRecord;
    writeFileSync(path, recordText({ ...record, attrs: { ...record.attrs, summary: `${String(record.attrs["summary"] ?? "")} The rung changed this summary.`.trim() } }));
    await step(rung, "edit: git status", 1, ["git", "status", "--porcelain"], { report: false });
    await step(rung, "edit: git commit -a", 1, ["git", ...AUTHOR, "commit", "-qa", "--no-verify", "-m", "rung edit"], { report: false });
    await step(rung, "edit: check", 1, [STEP, root, "cli", "check"]);
    // The files of the targets agree with the records again, for the steps of the live heap at the end
    writeFileSync(path, before);
  }

  const pack = /size-pack: (\d+)/.exec(await git(root, ["count-objects", "-v"]))?.[1];
  const tree = await git(root, ["cat-file", "-s", "HEAD:ontology/target"]).catch(() => "");
  writeLine(out, {
    format: RUNG_FORMAT,
    rung: goal,
    step: "sizes",
    round: 0,
    facts: {
      ...(targets > 0 ? { targets } : {}),
      records: size.files,
      ontologyBytes: size.bytes,
      diskBytes: size.disk,
      freeDiskBytes: freeDisk(root),
      ...(pack === undefined ? {} : { packBytes: Number(pack) * 1024 }),
      ...(tree.trim() === "" ? {} : { targetTreeBytes: Number(tree.trim()) }),
    },
  });

  const site = join(root, "packages", "site");
  const vite = join(site, "node_modules", "vite", "bin", "vite.js");
  for (let round = 1; round <= rounds; round += 1) await step(rung, BUILD_STEP, round, [vite, "build"], { cwd: site });
  const dist = join(site, "dist");
  const index = join(dist, "data", "targets");
  // The gate of the target index: the index of the site is the index of the records (docs/STORAGE.md).
  if (existsSync(index)) await step(rung, "index --check", 1, [STEP, root, "cli", "index", "--check", index]);
  if (existsSync(join(dist, "index.html"))) writeLine(out, { format: RUNG_FORMAT, rung: goal, step: "payload", round: 0, facts: payloadFacts(dist) });

  // The profile of the build shows the function that grows, when the law of the build is over the limit. Its files go into
  // a folder of their own, so a fault of this step leaves the site for the timing of the page.
  const profiles = mkdtempSync(join(tmpdir(), "rung-profiles-"));
  await step(rung, `${PROFILE_STEP}${BUILD_STEP}`, 1, [vite, "build", "--outDir", join(profiles, "dist")], { cwd: site, flags: profileFlags(profiles), plain: BUILD_STEP });
  const read = readProfiles(profiles);
  rmSync(profiles, { recursive: true, force: true });
  const times = ownTimes(read.profiles);
  if (times.length > 0) writeFileSync(join(dirname(out), "site-build-profile.json"), `${JSON.stringify(times, null, 2)}\n`);
  process.stdout.write(`\n${profileText(read)}\n\n`);

  // The live heap of each read comes last: these steps only measure, so they get only the time that the steps of the read path leave
  const heapSteps: typeof READ_STEPS = [...READ_STEPS.filter(([name]) => !NO_HEAP.includes(name)), ...(existsSync(index) ? [["index --check", ["cli", "index", "--check", index]] as const] : [])];
  for (const [name, args] of heapSteps) await step(rung, `${HEAP_STEP}${name}`, 1, [STEP, root, ...args], { flags: [HEAP_FLAG], plain: name });
  // The build is the longest of these steps, so it comes after them. It writes to a folder of its own and leaves the site
  const built = mkdtempSync(join(tmpdir(), "rung-heap-"));
  await step(rung, `${HEAP_STEP}${BUILD_STEP}`, 1, [vite, "build", "--outDir", join(built, "dist")], { cwd: site, flags: [HEAP_FLAG], plain: BUILD_STEP, needBytes: existsSync(dist) ? folderSize(dist).disk : 0 });
  rmSync(built, { recursive: true, force: true });

  // The first write of the targets finds almost no files of targets, so this write starts with none of them. It makes the same files again
  const folder = join(root, "ontology", "target");
  const before = (): void => {
    rmSync(folder, { recursive: true, force: true });
    mkdirSync(folder);
  };
  await step(rung, `${HEAP_STEP}${WRITE_STEP}`, 1, [STEP, root, "cli", "targets", "--write"], { flags: [HEAP_FLAG], plain: WRITE_STEP, before });
}

/**
 * This function gives the sizes of the build of the site: all files, all scripts and the start files. It also gives the
 * largest file of the site and of each part. The start files also have their size with gzip.
 */
function payloadFacts(dist: string): Readonly<Record<string, number>> {
  const facts: Record<string, number> = {};
  let largest = 0;
  let scripts = 0;
  const files: { path: string; bytes: number }[] = [];
  for (const name of readdirSync(dist, { recursive: true, encoding: "utf8" })) {
    const stat = statSync(join(dist, name));
    if (!stat.isFile()) continue;
    largest = Math.max(largest, stat.size);
    files.push({ path: name, bytes: stat.size });
    if (name.endsWith(".js")) scripts += stat.size;
  }
  facts["distBytes"] = folderSize(dist).bytes;
  facts["largestFileBytes"] = largest;
  facts["scriptBytes"] = scripts;
  facts["runsBytes"] = files.find((file) => file.path === RUNS_FILE)?.bytes ?? 0;
  Object.assign(facts, largestByPart(files));
  for (const page of ["index.html", "map/index.html", "targets/index.html", "about/index.html"]) {
    const html = join(dist, page);
    if (!existsSync(html)) continue;
    let raw = 0;
    let gzip = 0;
    const folder = dirname(html);
    for (const file of startFiles(readFileSync(html, "utf8"))) {
      const path = file.startsWith("/") ? join(dist, file) : existsSync(join(dist, file)) ? join(dist, file) : join(folder, file);
      if (!existsSync(path)) continue;
      const bytes = readFileSync(path);
      raw += bytes.length;
      gzip += gzipSync(bytes).length;
    }
    const name = relative(dist, folder) === "" ? "home" : relative(dist, folder).replaceAll("\\", "/");
    facts[`${name} startBytes`] = raw;
    facts[`${name} startGzipBytes`] = gzip;
  }
  return facts;
}

/** This function reads each JSON line of a file, one line at a time. */
async function* jsonLines(file: string): AsyncGenerator<string, void, undefined> {
  for await (const row of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) yield row;
}

/** The command `page`: the facts of the page from the lines of the timing run, or a line with a fault for no timing file. */
async function page(timing: string, goal: number, out: string, fault: string | undefined): Promise<void> {
  const rows: string[] = [];
  if (existsSync(timing)) for await (const row of jsonLines(timing)) rows.push(row);
  writeLine(out, pageLine(goal, rows, fault));
}

/** This function gives the lines of each .jsonl file of a folder and its subfolders. */
async function linesOfFolder(folder: string): Promise<readonly RungLine[]> {
  const lines: RungLine[] = [];
  const files = readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".jsonl")).sort();
  for (const name of files) {
    for await (const row of jsonLines(join(folder, name))) {
      const line = rungLineOf(row);
      if (line !== undefined) lines.push(line);
    }
  }
  return lines;
}

/** This function writes a text to stdout, to the file `out` and to the summary of the job of CI. */
function publish(text: string, out: string | undefined): void {
  process.stdout.write(text);
  if (out !== undefined) writeFileSync(out, text);
  const summary = process.env["GITHUB_STEP_SUMMARY"];
  if (summary !== undefined && summary !== "") appendFileSync(summary, text);
}

/** The command `table`: the table of the lines of the rungs. */
async function table(folder: string, out: string | undefined): Promise<void> {
  const lines = await linesOfFolder(folder);
  const grows = lines.filter((line) => line.step === "grow");
  const head = grows.map((line) => `- ${line.rung.toLocaleString("en-US")} targets: seed ${line.seed ?? ""}, commit ${line.commit?.slice(0, 7) ?? ""}, ${String(line.facts?.["copies"] ?? "")} copies`).join("\n");
  publish(`## The rungs of the ontology\n\n${head}\n\n${rungTable(lines)}\n`, out);
}

/** The counts of targets at which the table of the laws gives each cost. */
const LAW_COUNTS: readonly number[] = [10_000, 100_000, 1_000_000];

/** The largest rung. The laws tell which step stops first at it. */
const LARGEST_RUNG = 1_000_000;

/**
 * This function starts the gate of the site and gives its text and its problems. With the sizes of a run, it also compares
 * them with the file of the sizes, which the gate of each request reads.
 */
async function siteGate(root: string, file: SiteSizes, run?: readonly SiteSize[]): Promise<{ readonly text: string; readonly problems: readonly string[] }> {
  const { today, read, problems } = await runProcedure(rungProcedures.site, { root, sizes: withRuns(run ?? file.sizes, file.runsBytes) });
  const all = [...problems, ...(run === undefined ? [] : siteDrift(file.sizes, run))];
  const prediction = read === undefined ? "" : `${siteText(read)}\n`;
  return { text: `The site has ${today.toLocaleString("en-US")} targets today.\n${prediction}`, problems: all };
}

/** This function reads the file of the sizes of the site. */
function siteSizesOfFile(): SiteSizes {
  return JSON.parse(readFileSync(SITE_SIZES, "utf8")) as SiteSizes;
}

/** The command `site`: the gate of the size of the site, from the file of the sizes. */
async function site(root: string, out: string | undefined): Promise<void> {
  const { text, problems } = await siteGate(root, siteSizesOfFile());
  const gate = problems.length === 0 ? "The gate of the site passes." : ["The gate of the site fails:", "", ...problems.map((problem) => `- ${problem}`)].join("\n");
  publish(`\n## The store of the site\n\n${gate}\n\n${text}`, out);
  if (problems.length > 0) process.exitCode = 1;
}

/** The command `laws`: the law of each cost. A problem of the gate of the laws, of the counts or of the site gives the exit code 1. */
async function laws(folder: string, goals: readonly number[], out: string | undefined): Promise<void> {
  const lines = await linesOfFolder(folder);
  const result = costLaws(lines, goals);
  const sizes = siteSizesOf(lines);
  // Fewer rungs give no law, so such a run does not decide the gate of the site. The gate of each request reads the file.
  const store = sizes.length < LEAST_RUNGS ? { text: `${String(sizes.length)} rungs have a size of the site, and the gate needs ${String(LEAST_RUNGS)}.\n`, problems: [] } : await siteGate(REPOSITORY, siteSizesOfFile(), sizes);
  const all = [...result.problems, ...factProblems(lines), ...gcProblems(lines), ...heapProblems(lines), ...store.problems];
  const problems = all.length === 0 ? "The gate of the laws passes." : ["The gate of the laws fails:", "", ...all.map((problem) => `- ${problem}`)].join("\n");
  publish(`\n## The law of each cost\n\n${problems}\n\n${lawTable(result, LAW_COUNTS)}\n\n## The rung of ${LARGEST_RUNG.toLocaleString("en-US")} targets\n\n${limitText(result.laws, LARGEST_RUNG, runnerLimits(lines))}\n\n## The count of targets that the memory holds\n\n${memoryStopText(result.laws, runnerLimits(lines))}\n\n## The store of the site\n\n${store.text}`, out);
  const times = timeTable(predictionsOfFile(), lines);
  if (times !== undefined) publish(`\n## The predicted times of the reads\n\n${times}\n`, undefined);
  if (all.length > 0) process.exitCode = 1;
}

/** This function reads the predictions of the counts and the times. */
function predictionsOfFile(): RungPredictions {
  return JSON.parse(readFileSync(PREDICTIONS, "utf8")) as RungPredictions;
}

/** The command `live`: the largest count of targets at which each reader holds, against the limit of the live targets. */
async function live(folder: string, out: string | undefined): Promise<void> {
  publish(`\n## The limit of the live targets\n\n${liveText(liveAnswer(await linesOfFolder(folder)), LIVE_COUNT_LIMIT)}\n`, out);
}

/** The command `count`: the counts of the reads at some rungs in memory, against the gate and the predictions. */
async function count(root: string, goals: readonly number[], seed: string, out: string | undefined): Promise<void> {
  const { rungs, problems } = await runProcedure(rungProcedures.count, { root, goals, seed });
  const gate = problems.length === 0 ? "The gate of the counts passes." : ["The gate of the counts fails:", "", ...problems.map((problem) => `- ${problem}`)].join("\n");
  publish(`\n## The rows of each read\n\n${gate}\n\n${readTable(rungs)}\n\n## The predictions\n\n${scoreTable(predictionsOfFile(), rungs)}\n`, out);
  if (problems.length > 0) process.exitCode = 1;
}

/** The command `shape`: the shape of the ontology as data, with the last commit of its records and the date of it. */
async function shape(root: string, out: string): Promise<void> {
  const { kinds, targets } = await runProcedure(rungProcedures.shape, { root });
  const [commit = "", date = ""] = (await git(root, ["log", "-1", "--format=%H %cs", "--", "ontology"])).trim().split(" ");
  writeFileSync(out, `${JSON.stringify({ commit, date, kinds, targets }, null, 2)}\n`);
}

/** This function reads a whole number of 1 or more, or throws with the usage. */
function countOf(text: string | undefined): number {
  const value = Number(text);
  if (!Number.isInteger(value) || value < 1) throw new Error(USAGE);
  return value;
}

/** This function reads a list of counts, with spaces or commas between them. */
function goalsOf(text = ""): readonly number[] {
  return text.split(/[\s,]+/).filter((part) => part !== "").map(countOf);
}

try {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: { goal: { type: "string" }, seed: { type: "string" }, out: { type: "string" }, rounds: { type: "string" }, "no-kind": { type: "boolean" }, fault: { type: "string" }, goals: { type: "string" }, minutes: { type: "string" } },
  });
  const [command, given] = positionals;
  if (given === undefined || positionals.length !== 2) throw new Error(USAGE);
  const path = resolve(given);
  const out = values.out;
  if (command === "grow" && out !== undefined && values.seed !== undefined) await grow(path, countOf(values.goal), values.seed, out, values["no-kind"] !== true);
  else if (command === "measure" && out !== undefined) await measure(path, countOf(values.goal), countOf(values.rounds), out, values.minutes === undefined ? STANDARD_RUNNER.jobMs : countOf(values.minutes) * 60_000);
  else if (command === "page" && out !== undefined) await page(path, countOf(values.goal), out, values.fault);
  else if (command === "table") await table(path, out);
  else if (command === "laws") await laws(path, goalsOf(values.goals), out);
  else if (command === "live") await live(path, out);
  else if (command === "site") await site(path, out);
  else if (command === "count") await count(path, goalsOf(values.goals), values.seed ?? RUNG_SEED, out);
  else if (command === "shape" && out !== undefined) await shape(path, out);
  else throw new Error(USAGE);
} catch (error) {
  process.stderr.write(`rungs: ${errorMessage(error)}\n`);
  process.exitCode = 1;
}

