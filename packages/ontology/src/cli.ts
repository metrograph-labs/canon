// The command line of the ontology: check the data, give the targets, and import the map of homes.
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { HOMES } from "@mark1russell7/conventions";
import { findFiles, findUp, toPosix } from "@mark1russell7/files";
import { staleGenerated, writeGenerated } from "@mark1russell7/ontology/node";
import type { Printer } from "@mark1russell7/text/print";
import { ATLAS_SOURCE_ID, ATLAS_URL, readAtlas, recordsFromAtlas } from "./atlas.ts";
import { applyBoard, type BoardAction, BOARD_LIMIT, claimCommandOf, decideClaim, isExpired, type IssueApi, planBoard, targetOfIssue } from "./board.ts";
import { checkOntology } from "./check.ts";
import { CLONE_FLOOR, cloneGroups, cloneReport } from "./clones.ts";
import { countRecord, countTargets, latestCount, nextGoal, sameCounts, type TargetCounts } from "./count.ts";
import { ENGINE_FOLDER, ENGINE_GENERATE_OPTIONS, engineRegistry, loadIntoEngine } from "./engine.ts";
import { CLONE_FACTS, cloneFactSet, computationFactSet, EXPORT_FACTS, EXPORT_FILES, EXPORT_SOURCE, exportFacts, exportFactSet, homeSlugsOf, SETTLING_KINDS, unsettledCloneSet } from "./fact-sources.ts";
import { FACT_SET_KIND, type FactRow, factSetProblems, type FactSetInput, nextFactSet, readFactRows } from "./fact-sets.ts";
import { readHomeFacts } from "./facts.ts";
import { isLive } from "./grammar.ts";
import { politeFetch, type UrlFetch } from "./polite.ts";
import { IMPORT_SOURCE_IDS, recordsFromHomes } from "./homes.ts";
import { GRAMMAR_FILE, pathOfId } from "./ids.ts";
import { writeJsonList } from "./json-list.ts";
import { CHECK_GUARDS, laneVerdicts } from "./lanes.ts";
import { readOntology } from "./load.ts";
import { type OutsideUse, outsideWords, readOutsideUse } from "./outside.ts";
import { PICK_TRIES, pickCandidates, pickTarget } from "./pick.ts";
import { claimFails, problemResultsOf, resultClaimsOf } from "./results.ts";
import { type Guard, guardGapsOf, importPolicyOf, resultTrustOf, spaceOfRepositories, spacesOf } from "./spaces.ts";
import { kindTargetsOf, ONTOLOGY_REPOSITORY, targetsOf } from "./targets.ts";
import { KIND_DRAFTS, kindRecordOf } from "./kind-drafts.ts";
import { kindTargetPrefix } from "./kinds.ts";
import { TARGET_INDEX_FILE, type TargetIndex, targetIndexDrift, type TargetIndexEntry, targetIndexFiles } from "./target-index.ts";
import { gateRepositoriesOf, readTestGates, withTestGates } from "./test-gates.ts";
import type { CloseSearch } from "./github.ts";
import { kindStatesOf, planTrial, programHashOf, readTrial, type SampleOutcome, type Trial, trialIdOf, trialRecord, trialStatusOf } from "./trials.ts";
import type { EntityRecord, Ontology } from "./types.ts";
import { applyPlan, isEmptyPlan, planWrite, recordText, type WritePlan } from "./write.ts";

/** The help text of the command line. */
export const USAGE: string = `Usage: canon <command> [--root <folder>]

Commands:
  check              Check the grammar and each record. Exit code 1 when there is a problem.
  targets            Show the targets of the target query, the claimable targets first.
  targets --json     Give the targets as JSON.
  targets --write    Write the targets to ontology/target/.
  targets --check    Exit code 1 when the files of ontology/target/ do not agree with the query.
  targets --pick [--seed <text>] [--json]
                     Give one random claimable target of size XS or S, with no claim and no open pull request.
                     The same seed gives the same target. Exit code 1 when no target is free.
  count              Show the count of the targets and of the claimable targets by gap, and the next goal.
  count --json       Give the count as JSON: in total, by gap and by size.
  count --write [--commit <sha>]
                     Write the count of the UTC date to ontology/count/, when the counts differ from the latest count.
  outside            Show the use of canon from outside: the stars, the pull requests, the agents and the homes.
                     GitHub gives the list of the stars only to a request with GITHUB_TOKEN.
  outside --json     Give the use from outside as JSON.
  index              Build the index of the targets, and show its source hash and its size.
  index --write <folder>
                     Write the index to an empty folder, or replace the index that the folder has.
  index --check <folder>
                     Build the index again, and compare each file. Exit code 1 when a file does not agree.
  kinds --draft <name> --proposer <login>
                     Give the record of a target kind that reads a fact set, as JSON. The names: ${Object.keys(KIND_DRAFTS).join(", ")}.
  facts              Show each fact set: its rows, its hash and its source.
  facts --homes      Show each home repository that exists, one owner/name on each line.
  facts --write [--exports <folder>]
                     Write the ranges with no result again, and remove each clone class that a proposal or a finding settles. With a folder of clones at <folder>/<owner>/<name>, also write the
                     exported functions with no property test.
  kinds              Show each target kind with its state, the count of its targets, and each record where its program fails.
                     Exit code 1 when a program fails.
  trials             Show the trial of each target kind: its state, its samples and the reason of the state.
  trials --write --commit <sha>
                     Plan the trial of each target kind, and write the records of ontology/trial/. The commit seeds the draws.
  results            Show each claim that needs a result record, and its state: checked, partial or not checked.
  results --problems Show each problem that has a result record, and the count of these problems.
  results --json     Give the claims as JSON.
  results --check    Exit code 1 when a claim is not checked, or a status claim is partial.
  spaces             Show each space, the guards that no read of a repository shows, and the trust of each result.
  spaces --json      Give the spaces, the gaps and the trust as JSON.
  spaces --lanes [--pull-request] [--approvals <n>] [--passed <guards>] [--json]
                     Show in which spaces a change merges, the strictest space first, and the guards that it does not have.
                     The guards have commas between them: ${CHECK_GUARDS.join(",")}.
  spaces --policy <owner/name>
                     Give the spaces as JSON for the option spaces of @mark1russell7/boundaries, for one repository.
  engine             Load each record into the ontology engine, and check the files of schema/engine/.
  engine --write     Write the files that the engine makes from the grammar to schema/engine/.
  import             Read the map of homes and the live facts, and write the records of the map.
  board              Show the changes that make the target board agree with the target query.
  board --apply      Make the changes: open, change and close the issues of the board.
  claim --issue <number> --user <login> --comment <text>
                     Decide a comment /claim or /unclaim on an issue of the board, and write the answer.
  clones [--floor <n>]
                     Read the duplication atlas, and show the cloned code that no home covers, as Markdown.
                     The report keeps a class with n or more copied syntax nodes (default ${String(CLONE_FLOOR)}).

The commands board, claim, trials --write and targets --pick read the token of GitHub from GITHUB_TOKEN. The commands import and clones
send it to the API of GitHub when it is set. They make each request at the pace of its host.

The root is the folder of ${GRAMMAR_FILE}: the current folder or a parent of it.`;

/** This function finds the root of the repository: the folder whose `schema` folder has the grammar. */
export function findRoot(from: string): string | undefined {
  const grammar = findUp(GRAMMAR_FILE, from);
  return grammar === null ? undefined : dirname(dirname(grammar));
}

/** This function tells if a record is one of the sources `sources`, or comes from one of them. */
function fromSources(record: EntityRecord, sources: readonly string[]): boolean {
  return sources.includes(record.id) || (record.envelope?.source_ids ?? []).some((id) => sources.includes(id));
}

/** This function writes the changes of a plan as lines. */
function showPlan(printer: Printer, plan: WritePlan): void {
  for (const path of plan.write.keys()) printer.line(`write ${path}`);
  for (const path of plan.remove) printer.line(`remove ${path}`);
  for (const path of plan.keep) printer.warn(`A person wrote ${path}, so the program keeps it.`);
}

/** This function writes the problems of the check. It gives the exit code: 0 with no problem, else 1. */
function check(printer: Printer, ontology: Ontology): number {
  const problems = checkOntology(ontology);
  for (const problem of problems) printer.status("fail", `${problem.path}: ${problem.message}`);
  if (problems.length > 0) return 1;
  printer.status("ok", `${String(ontology.records.length)} records agree with the grammar.`);
  return 0;
}

/**
 * This function does the command `engine` (roadmap C18). It loads each record into the ontology engine, and it compares the
 * files of the engine with a new generation. It gives the exit code: 0 when the engine keeps each value and the files agree.
 */
async function engine(printer: Printer, root: string, ontology: Ontology, flags: ReadonlySet<string>): Promise<number> {
  const registry = engineRegistry(ontology.grammar);
  const folder = join(root, ENGINE_FOLDER);
  if (flags.has("--write")) {
    for (const name of await writeGenerated(registry, folder, ENGINE_GENERATE_OPTIONS)) printer.line(`write ${ENGINE_FOLDER}/${name}`);
  }
  const load = loadIntoEngine(registry, ontology.records);
  for (const problem of load.problems) printer.status("fail", problem);
  const stale = await staleGenerated(registry, folder, ENGINE_GENERATE_OPTIONS);
  for (const name of stale) {
    printer.status("fail", `${ENGINE_FOLDER}/${name} does not agree with the grammar. Start \`pnpm canon engine --write\`, and commit the files.`);
  }
  if (load.problems.length > 0 || stale.length > 0) return 1;
  printer.status("ok", `The engine keeps each value of ${String(load.entities.length)} records and ${String(load.edges.length)} relations.`);
  return 0;
}

/** This function runs the command `results`. It gives the exit code. */
function results(printer: Printer, ontology: Ontology, flags: ReadonlySet<string>): number {
  if (flags.has("--problems")) {
    const problems = problemResultsOf(ontology);
    const held = problems.filter((entry) => entry.results.length > 0);
    if (flags.has("--json")) {
      printer.json(problems);
      return 0;
    }
    if (held.length > 0) printer.table(held.map((entry) => [entry.problem, entry.results.join(", ")]), { head: ["problem", "results"] });
    printer.status("info", `${String(held.length)} of ${String(problems.length)} problems have a result record. A result can hold a part of the statement only.`);
    return 0;
  }
  const claims = resultClaimsOf(ontology);
  if (flags.has("--json")) {
    printer.json(claims);
    return 0;
  }
  const open = claims.filter(claimFails);
  if (claims.length > 0) {
    printer.table(
      claims.map((claim) => [claim.state, claim.kind === "status" ? (claim.status ?? "") : `solved by ${claim.function ?? ""}`, claim.problem, claim.results.join(", ")]),
      { head: ["state", "claim", "problem", "results"] },
    );
  }
  const total = `${String(claims.length - open.length)} of ${String(claims.length)} claims have a result record of the necessary scope.`;
  if (flags.has("--check") && open.length > 0) {
    printer.status("fail", `${total} Add a result for each claim that is not checked. A status claim needs a result with the scope of its problem.`);
    return 1;
  }
  printer.status(open.length === 0 ? "ok" : "info", total);
  return 0;
}

/** This function runs the command `spaces --lanes`: the verdict of each lane for one change. It gives the exit code. */
function lanes(printer: Printer, ontology: Ontology, flags: ReadonlySet<string>, args: readonly string[]): number {
  const names = flags.has("--passed") ? (valueOf(args, "--passed") ?? "").split(",").map((name) => name.trim()) : [];
  const passed = names.filter((name): name is Guard => (CHECK_GUARDS as readonly string[]).includes(name));
  if (passed.length < names.length) {
    printer.status("fail", `--passed needs guards with commas between them. The guards are ${CHECK_GUARDS.join(", ")}.`);
    return 2;
  }
  const approvals = flags.has("--approvals") ? (valueOf(args, "--approvals") ?? "") : "0";
  if (!/^\d{1,4}$/.test(approvals)) {
    printer.status("fail", "--approvals needs the count of the persons who approved the pull request.");
    return 2;
  }
  const verdicts = laneVerdicts(ontology, { passed, pullRequest: flags.has("--pull-request"), approvals: Number(approvals) });
  if (flags.has("--json")) {
    printer.json(verdicts);
    return 0;
  }
  printer.table(verdicts.map((lane) => [lane.merges ? "yes" : "no", lane.space, lane.merge, lane.missing.join(", ") || "none"]), { head: ["merges", "space", "merge", "missing guards"] });
  return 0;
}

/** This function runs the command `spaces`. It gives the exit code. */
function spaces(printer: Printer, ontology: Ontology, flags: ReadonlySet<string>, args: readonly string[]): number {
  if (flags.has("--policy")) {
    const slug = valueOf(args, "--policy") ?? "";
    const policy = importPolicyOf(ontology, slug);
    if (policy === undefined) {
      printer.status("fail", `The repository ${slug === "" ? "(no name)" : slug} is in no space of canon. Give the name as owner/name.`);
      return 2;
    }
    printer.json(policy);
    return 0;
  }
  if (flags.has("--lanes")) return lanes(printer, ontology, flags, args);
  const members = [...spaceOfRepositories(ontology)];
  const rows = [...spacesOf(ontology).values()].map((space) => ({ ...space, repositories: members.filter(([, own]) => own.id === space.id).map(([id]) => id).sort() }));
  const gaps = guardGapsOf(ontology);
  const trust = resultTrustOf(ontology);
  if (flags.has("--json")) {
    printer.json({ spaces: rows, gaps, trust });
    return 0;
  }
  printer.table(rows.map((space) => [space.id, space.merge, space.guards.join(", "), space.accounts?.join(", ") ?? "each account", String(space.repositories.length)]), { head: ["space", "merge", "guards", "accounts", "repositories"] });
  if (trust.length > 0) printer.table(trust.map((row) => [row.result, row.guards.join(", ") || "none", row.spaces.join(", "), row.outside.join(", ")]), { head: ["result", "trust", "spaces", "in no space"] });
  for (const gap of gaps) printer.status("info", `${gap.repository}: ${gap.noRead ? "no read of" : "the last read does not show"} the guards ${gap.guards.join(", ")} of ${gap.space}.`);
  return 0;
}

/** This function runs the command `targets`. `derived` has the paths of the target files that the read left out. It gives the exit code. */
function targets(printer: Printer, root: string, ontology: Ontology, derived: readonly string[], flags: ReadonlySet<string>): number {
  const list = targetsOf(ontology);
  if (flags.has("--json")) {
    writeJsonList(printer, list);
    return 0;
  }
  if (flags.has("--write") || flags.has("--check")) {
    // The targets of the target kinds have no files: each reader of the targets derives them from the kinds.
    const files = list.filter((target) => target.attrs.gap !== "kind");
    const plan = planWrite(root, files, ontology.records, (record) => record.kind === "target", derived);
    if (flags.has("--write")) {
      applyPlan(root, plan);
      showPlan(printer, plan);
      printer.status("ok", `${String(files.length)} target files. The target kinds give ${String(list.length - files.length)} more targets with no file.`);
      return 0;
    }
    if (isEmptyPlan(plan)) {
      printer.status("ok", `The ${String(files.length)} files of ontology/target/ agree with the target query.`);
      return 0;
    }
    showPlan(printer, plan);
    printer.status("fail", "The files of ontology/target/ do not agree with the target query. Start `pnpm canon targets --write`, and commit the files.");
    return 1;
  }
  printer.table(
    list.map((target) => [target.attrs.claimable ? "yes" : "no", target.attrs.size, target.attrs.home, target.attrs.title]),
    { head: ["claimable", "size", "repository", "title"] },
  );
  printer.line(`${String(list.filter((target) => target.attrs.claimable).length)} of ${String(list.length)} targets are claimable.`);
  return 0;
}

/**
 * This function writes the count record of the UTC date, when the counts differ from the latest count record. A second
 * write on one day replaces the record of the day. It gives the exit code.
 */
function writeCount(printer: Printer, root: string, ontology: Ontology, counts: TargetCounts, args: readonly string[], options: CliOptions): number {
  const commit = valueOf(args, "--commit");
  if (commit !== undefined && !/^[0-9a-f]{40}$/.test(commit)) {
    printer.status("fail", `The value of --commit is not the SHA of a commit: ${commit === "" ? "it is empty" : commit}. Give 40 hex characters in lower case.`);
    return 2;
  }
  const date = new Date((options.now ?? Date.now)()).toISOString().slice(0, 10);
  const latest = latestCount(ontology.records.map(({ record }) => record));
  const latestDate = String(latest?.attrs["date"] ?? "");
  if (latest !== undefined && latestDate > date) {
    printer.status("fail", `The latest count ${latest.id} has a date after the UTC date ${date}. Examine the clock of this computer.`);
    return 1;
  }
  if (latest !== undefined && sameCounts(latest, counts)) {
    printer.status("ok", `The counts agree with ${latest.id}, so the command writes no file.`);
    return 0;
  }
  const record = countRecord(counts, { date, baseCommit: commit });
  const plan: WritePlan = { write: new Map([[pathOfId(record.id), recordText(record)]]), remove: [], keep: [] };
  applyPlan(root, plan);
  showPlan(printer, plan);
  printer.status("ok", `${String(counts.claimable)} of ${String(counts.total)} targets are claimable.`);
  return 0;
}

/** This function does the command `count`. It gives the exit code. */
function count(printer: Printer, root: string, ontology: Ontology, args: readonly string[], options: CliOptions): number {
  const flags = new Set(args);
  const counts = countTargets(targetsOf(ontology), kindStatesOf(ontology.records.map(({ record }) => record)));
  if (flags.has("--write")) return writeCount(printer, root, ontology, counts, args, options);
  if (flags.has("--json")) {
    printer.json(counts);
    return 0;
  }
  const rows = Object.entries(counts.byGap).flatMap(([gap, group]) => (group === undefined ? [] : [{ gap, ...group }]));
  rows.sort((a, b) => b.claimable - a.claimable || b.total - a.total || (a.gap < b.gap ? -1 : 1));
  printer.table(
    rows.map(({ gap, claimable, total }) => [gap, claimable, total]),
    { head: ["gap", "claimable", "targets"] },
  );
  const number = (value: number): string => value.toLocaleString("en-US");
  const goal = nextGoal(counts.claimable);
  const next = goal === undefined ? "Each goal is reached." : `The next goal is ${number(goal)} claimable targets: ${number(goal - counts.claimable)} more.`;
  printer.line(`${number(counts.claimable)} of ${number(counts.total)} targets are claimable. ${next}`);
  return 0;
}

/** This function gives the rows of the use from outside: the name of each count, the count and the logins. */
function outsideRows(use: OutsideUse): readonly (readonly [string, number, string])[] {
  const { pulls } = use;
  return [
    ["stars", use.stars.length, use.stars.join(", ")],
    ["open pull requests", pulls.open, pulls.authors.join(", ")],
    ["merged pull requests", pulls.merged, ""],
    ["closed pull requests with no merge", pulls.closed, ""],
    ["agents", use.agents.length, use.agents.join(", ")],
    ["closed targets", use.closed, use.closers.join(", ")],
    ["homes", use.homes.length, use.homes.join(", ")],
  ];
}

/** This function does the command `outside`. It gives the exit code. A refused read of GitHub throws. */
async function outside(printer: Printer, ontology: Ontology, flags: ReadonlySet<string>, options: CliOptions): Promise<number> {
  const use = await readOutsideUse(options.fetch ?? politeFetch(), ontology.records.map(({ record }) => record));
  if (flags.has("--json")) {
    printer.json(use);
    return 0;
  }
  printer.table(outsideRows(use), { head: ["from outside", "count", "who"] });
  printer.line(outsideWords(use));
  return 0;
}

/** This function gives the path of each file of a folder and its subfolders. An absent folder gives no path. */
function pathsOf(folder: string): ReadonlySet<string> {
  let names: string[];
  try {
    names = readdirSync(folder, { recursive: true, encoding: "utf8" }).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return new Set();
    throw error;
  }
  return new Set(names.filter((name) => statSync(join(folder, name)).isFile()).map((name) => toPosix(name)));
}

/** The count, the bytes and the first file of a build of the index. */
interface IndexTally {
  files: number;
  bytes: number;
  index?: TargetIndex;
}

/** This function gives each file of a build, and adds its size to the tally. */
function* tallied(built: Iterable<TargetIndexEntry>, tally: IndexTally): Generator<TargetIndexEntry, void, undefined> {
  for (const entry of built) {
    tally.files += 1;
    tally.bytes += Buffer.byteLength(entry[1]);
    if (entry[0] === TARGET_INDEX_FILE) tally.index = JSON.parse(entry[1]) as TargetIndex;
    yield entry;
  }
}

/** This function does the command `index`. It gives the exit code: 1 when the index of the folder does not agree with a new build. */
function targetIndex(printer: Printer, ontology: Ontology, args: readonly string[]): number {
  const [mode, folder] = args;
  if (mode !== undefined && ((mode !== "--write" && mode !== "--check") || folder === undefined || folder === "" || folder.startsWith("--"))) {
    printer.status("fail", "Give --write <folder> or --check <folder>.");
    return 2;
  }
  // Each file of the build goes away before the next one comes, so the memory does not hold the index
  const tally: IndexTally = { files: 0, bytes: 0 };
  const built = tallied(targetIndexFiles(ontology), tally);
  const facts = (): string => `${String(tally.index?.targets)} targets in ${String(tally.files)} files of ${String(tally.bytes)} bytes, from the source ${String(tally.index?.source)}.`;
  if (mode === undefined || folder === undefined) {
    for (const _ of built);
    printer.status("ok", facts());
    return 0;
  }
  const found = pathsOf(folder);
  const foundText = (path: string): string | undefined => (found.has(path) ? readFileSync(join(folder, path), "utf8") : undefined);
  if (mode === "--check") {
    const drift = targetIndexDrift({ keys: () => found, get: foundText }, built);
    for (const line of drift) printer.status("fail", line);
    if (drift.length === 0) printer.status("ok", facts());
    return drift.length === 0 ? 0 : 1;
  }
  // A folder with other files is not an index, so the command removes nothing from it.
  if (found.size > 0 && !found.has(TARGET_INDEX_FILE)) {
    printer.status("fail", `The folder ${folder} has files and no index. Give an empty folder.`);
    return 2;
  }
  const old = Object.keys((JSON.parse(foundText(TARGET_INDEX_FILE) ?? "{}") as Partial<TargetIndex>).files ?? {});
  const written = new Set<string>();
  for (const [path, text] of built) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
    written.add(path);
  }
  for (const path of old) if (found.has(path) && !written.has(path)) rmSync(join(folder, path));
  printer.status("ok", facts());
  return 0;
}

/** This function gives the time of the clock as the text of an envelope: UTC with no milliseconds. */
function observedAt(options: CliOptions): string {
  return `${new Date((options.now ?? Date.now)()).toISOString().slice(0, 19)}Z`;
}

/** This function gives the record of a fact set. The old record of the ontology stays when its rows do not change. */
function factRecord(ontology: Ontology, input: FactSetInput): EntityRecord {
  return nextFactSet(ontology.records.find(({ record }) => record.id === `${FACT_SET_KIND}.${input.name}`)?.record, input);
}

/** This function gives the rows of each home repository that has a clone at `<folder>/<owner>/<name>`. */
function readExports(folder: string, homes: readonly string[]): ReadonlyMap<string, readonly FactRow[]> {
  const reads = new Map<string, readonly FactRow[]>();
  for (const slug of homes) {
    const root = join(folder, ...slug.split("/"));
    if (!(statSync(root, { throwIfNoEntry: false })?.isDirectory() ?? false)) continue;
    const paths = findFiles({ root, include: [...EXPORT_FILES] }).map((file) => toPosix(relative(root, file)));
    reads.set(slug, exportFacts(slug, paths, (path) => readFileSync(join(root, path), "utf8")));
  }
  return reads;
}

/** This function does the command `facts`. It gives the exit code: 1 when a fact set has a problem. */
function facts(printer: Printer, root: string, ontology: Ontology, args: readonly string[], options: CliOptions): number {
  const records = ontology.records.map(({ record }) => record);
  const homes = homeSlugsOf(records);
  if (args.includes("--homes")) {
    for (const slug of homes) printer.line(slug);
    return 0;
  }
  if (!args.includes("--write")) {
    const sets = records.filter((record) => record.kind === FACT_SET_KIND);
    if (sets.length === 0) printer.status("info", "No fact set. Start `pnpm canon facts --write`.");
    else printer.table(sets.map((set) => [set.id, (set.attrs["rows"] as readonly unknown[]).length, String(set.attrs["sha256"]).slice(0, 12), (set.envelope?.source_ids ?? []).join(", "), set.envelope?.observed_at ?? ""]), { head: ["fact set", "rows", "hash", "source", "read at"] });
    const problems = sets.flatMap((set) => factSetProblems(set).map((problem) => `${set.id}: ${problem}`));
    for (const problem of problems) printer.status("fail", problem);
    return problems.length === 0 ? 0 : 1;
  }
  const next: EntityRecord[] = [factRecord(ontology, computationFactSet(records, observedAt(options)))];
  const clones = records.find((record) => record.id === `${FACT_SET_KIND}.${CLONE_FACTS}`);
  if (clones !== undefined) {
    const input = unsettledCloneSet(clones, records);
    if (typeof input === "string") printer.warn(`The clone classes stay. ${input}`);
    else next.push(factRecord(ontology, input));
  }
  if (args.includes("--exports")) {
    const folder = valueOf(args, "--exports");
    if (folder === undefined || folder === "" || folder.startsWith("--")) {
      printer.status("fail", "Give --exports <folder>: the folder of the clones.");
      return 2;
    }
    const reads = readExports(folder, homes);
    for (const slug of homes) if (!reads.has(slug)) printer.warn(`The folder has no clone of ${slug}, so its rows stay.`);
    if (reads.size === 0) {
      printer.status("fail", `The folder ${folder} has no clone of a home. The clone of a home is at <owner>/<name>.`);
      return 1;
    }
    const old = records.find((record) => record.id === `${FACT_SET_KIND}.${EXPORT_FACTS}`);
    const earlier = old === undefined ? [] : readFactRows(old);
    next.push(EXPORT_SOURCE, factRecord(ontology, exportFactSet(reads, typeof earlier === "string" ? [] : earlier, observedAt(options))));
  }
  const ids = new Set(next.map((record) => record.id));
  const plan = planWrite(root, next, ontology.records, (record) => ids.has(record.id));
  applyPlan(root, plan);
  showPlan(printer, plan);
  for (const set of next.filter((record) => record.kind === FACT_SET_KIND)) printer.status("ok", `${set.id} has ${String((set.attrs["rows"] as readonly unknown[]).length)} rows.`);
  return 0;
}

/** This function gives the record of a target kind from a draft, as JSON. It gives the exit code. */
function kindDraft(printer: Printer, args: readonly string[]): number {
  const name = valueOf(args, "--draft") ?? "";
  const proposer = valueOf(args, "--proposer") ?? "";
  if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/u.test(proposer)) {
    printer.status("fail", "Give --proposer <login>: the GitHub login of the contributor who proposes the kind.");
    return 2;
  }
  const record = kindRecordOf(name, proposer);
  if (record === undefined) {
    printer.status("fail", `${name === "" ? "The option --draft has no name" : `${name} is not a draft`}. The drafts are ${Object.keys(KIND_DRAFTS).join(", ")}.`);
    return 2;
  }
  printer.json(record);
  return 0;
}

/** The most failures that the command `kinds` shows for one kind. */
const KIND_FAILURES_SHOWN = 5;

/** This function does the command `kinds`. It gives the exit code: 1 when a program fails. */
function kinds(printer: Printer, ontology: Ontology): number {
  const { targets, failures } = kindTargetsOf(ontology, { ignoreTrials: true });
  const claimable = new Set(targetsOf(ontology).filter((target) => target.attrs.gap === "kind" && target.attrs.claimable).map((target) => target.id));
  const states = kindStatesOf(ontology.records.map(({ record }) => record));
  const ids = ontology.records.filter(({ record }) => record.kind === "target-kind").map(({ record }) => record.id);
  if (ids.length === 0) {
    printer.status("info", "No target kind. AGENTS.md tells how to propose one.");
    return 0;
  }
  printer.table(
    ids.map((id) => {
      const own = targets.filter((target) => target.attrs.target_kind === id);
      return [id, states.get(id) ?? "trial", own.filter((target) => claimable.has(target.id)).length, own.length, failures.filter((failure) => failure.kind === id).length];
    }),
    { head: ["kind", "state", "claimable", "targets", "failures"] },
  );
  for (const id of ids) {
    const own = failures.filter((failure) => failure.kind === id);
    for (const failure of own.slice(0, KIND_FAILURES_SHOWN)) printer.status("fail", `${id}${failure.subject === undefined ? "" : ` at ${failure.subject}`}: ${failure.reason}`);
    if (own.length > KIND_FAILURES_SHOWN) printer.line(`${String(own.length - KIND_FAILURES_SHOWN)} more failures of ${id}.`);
  }
  return failures.length === 0 ? 0 : 1;
}

/** This function gives the count of each outcome of the samples of a trial, in one line. */
function samplesLine(trial: Trial): string {
  const count = (outcome: SampleOutcome): number => trial.samples.filter((sample) => sample.outcome === outcome).length;
  return `${String(count("pending"))} open, ${String(count("closed"))} closed, ${String(count("time"))} timed out, ${String(count("gone"))} gone`;
}

/**
 * This function does the command `trials`. It gives the exit code. With `--write`, it plans the trial of each live
 * target kind and writes the trial records. It reads the closes of the open samples from GitHub, and a failed read
 * stops the command with no write.
 */
async function trials(printer: Printer, root: string, ontology: Ontology, args: readonly string[], options: CliOptions): Promise<number> {
  const records = ontology.records.map(({ record }) => record);
  const kinds = records.filter((record) => record.kind === "target-kind" && isLive(record)).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const old = new Map(records.filter((record) => record.kind === "trial").map((record) => [record.id, readTrial(record)]));
  if (!args.includes("--write")) {
    if (kinds.length === 0) {
      printer.status("info", "No target kind. AGENTS.md tells how to propose one.");
      return 0;
    }
    printer.table(
      kinds.map((kind) => {
        const trial = old.get(trialIdOf(kind.id));
        const current = trial !== undefined && trial.kind === kind.id && trial.programHash === programHashOf(kind) ? trial : undefined;
        if (current === undefined) return [kind.id, "trial", "no samples", "The next import starts the trial of this version of the program."];
        return [kind.id, trialStatusOf(kind, current).state, samplesLine(current), current.reason];
      }),
      { head: ["kind", "state", "samples", "reason"] },
    );
    return 0;
  }
  const commit = valueOf(args, "--commit");
  if (commit === undefined || !/^[0-9a-f]{40}$/.test(commit)) {
    printer.status("fail", "Give --commit <sha>: the commit of main that seeds the draws, as 40 hex characters in lower case.");
    return 2;
  }
  const date = new Date((options.now ?? Date.now)()).toISOString().slice(0, 10);
  const all = targetsOf(ontology);
  const { targets: own, failures } = kindTargetsOf(ontology, { ignoreTrials: true });
  const next: EntityRecord[] = [];
  for (const kind of kinds) {
    const trial = old.get(trialIdOf(kind.id));
    const current = trial !== undefined && trial.state === "trial" && trial.programHash === programHashOf(kind) ? trial : undefined;
    const pending = new Set((current?.samples ?? []).filter((sample) => sample.outcome === "pending").map((sample) => sample.target));
    if (pending.size > 0 && options.closes === undefined) {
      printer.status("fail", `The trial of ${kind.id} has open samples, and their closes need the API of GitHub. Set GITHUB_TOKEN.`);
      return 2;
    }
    const closes = pending.size > 0 && options.closes !== undefined ? await options.closes(kindTargetPrefix(kind.id), pending) : [];
    const targets = own.filter((target) => target.attrs.target_kind === kind.id).map((target) => ({ id: target.id, home: target.attrs.home, homeExists: target.attrs.claimable }));
    const others = all.filter((target) => target.attrs.target_kind !== kind.id).length;
    next.push(trialRecord(planTrial({ kind, trial, targets, failures: failures.filter((failure) => failure.kind === kind.id).length, closes, others, date, commit })));
  }
  const plan = planWrite(root, next, ontology.records, (record) => record.kind === "trial");
  applyPlan(root, plan);
  showPlan(printer, plan);
  printer.status("ok", `${String(next.length)} trials: ${String(plan.write.size)} files written, ${String(plan.remove.length)} removed.`);
  return 0;
}

/**
 * This function runs the command `import`. It gives the exit code. When the read of the duplication atlas fails, the
 * import does not own the records of the atlas, so the old candidates stay.
 */
async function importHomes(printer: Printer, root: string, ontology: Ontology, options: CliOptions): Promise<number> {
  const fetch = options.fetch ?? politeFetch();
  const facts = await readHomeFacts(HOMES, fetch);
  const result = recordsFromHomes(HOMES, facts);
  const gates = await readTestGates(gateRepositoriesOf(result.records, facts.repositories), fetch, options.now);
  const homes = withTestGates(result.records, gates, ontology.records);
  const atlas = facts.atlas !== undefined && "atlas" in facts.atlas ? recordsFromAtlas(facts.atlas.atlas, facts.repositories, result.records) : undefined;
  const sources = atlas === undefined ? IMPORT_SOURCE_IDS : [...IMPORT_SOURCE_IDS, ATLAS_SOURCE_ID];
  // The set of the clone classes comes from the same read of the atlas as the candidates.
  const all = [...homes, ...(atlas?.records ?? [])];
  const settling = ontology.records.map(({ record }) => record).filter((record) => SETTLING_KINDS.includes(record.kind));
  const clones = facts.atlas !== undefined && "atlas" in facts.atlas ? [factRecord(ontology, cloneFactSet(facts.atlas.atlas, [...all, ...settling], observedAt(options)))] : [];
  const records = [...all, ...clones];
  const plan = planWrite(root, records, ontology.records, (record) => fromSources(record, sources));
  applyPlan(root, plan);
  showPlan(printer, plan);
  for (const text of [...result.skipped, ...(atlas?.skipped ?? [])]) printer.warn(text);
  for (const [id, read] of gates) {
    const reasons = [...new Set(Object.values(read.gates).flatMap((gate) => (gate.no_read === undefined ? [] : [gate.no_read])))];
    if (reasons.length > 0) printer.warn(`The test gates of ${id} have no full read. ${reasons.join(" ")}`);
  }
  if (facts.atlas !== undefined && "error" in facts.atlas) printer.warn(`The import keeps the old candidates. ${facts.atlas.error}`);
  printer.status("ok", `${String(records.length)} records of the map of homes, of the lists of GitHub and of the duplication atlas.`);
  return 0;
}

/** The services of the commands that read or change GitHub. A test gives fakes. */
export interface CliOptions {
  /** This function gives the API of the issues of the board. It throws when there is no token. */
  readonly issues?: (() => IssueApi) | undefined;
  /** This function gives the current time, in milliseconds since 1970. The default is `Date.now`. */
  readonly now?: (() => number) | undefined;
  /** This function reads the URLs of the commands `import` and `clones`. The default is `politeFetch` with no token. */
  readonly fetch?: UrlFetch | undefined;
  /** This function gives the merged pull requests that name the open samples of a kind, for the command `trials --write`. */
  readonly closes?: CloseSearch | undefined;
}

/** This function gives the value after the option `name`, or undefined. */
function valueOf(args: readonly string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index < 0 ? undefined : args[index + 1];
}

/** This function writes a step of the board as a line. */
function actionLine(action: BoardAction): string {
  if (action.kind === "create") return `open    ${action.target}`;
  if (action.kind === "update") return `${action.reopen ? "reopen " : "change "} #${String(action.number)} ${action.target}`;
  if (action.kind === "close") return `close   #${String(action.number)} ${action.target} (${action.reason})`;
  return `release #${String(action.number)} ${action.target} (${action.users.join(", ")})`;
}

/** This function runs the command `clones`. It gives the exit code: 1 when the read of the atlas fails. */
async function clones(printer: Printer, ontology: Ontology, args: readonly string[], options: CliOptions): Promise<number> {
  const floorText = valueOf(args, "--floor");
  const floor = floorText === undefined ? CLONE_FLOOR : Number(floorText);
  if (!Number.isInteger(floor) || floor < 0) {
    printer.status("fail", `The floor ${floorText ?? ""} is not a whole number of 0 or more.`);
    return 2;
  }
  const read = readAtlas((await (options.fetch ?? politeFetch())([ATLAS_URL])).get(ATLAS_URL));
  if ("error" in read) {
    printer.status("fail", read.error);
    return 1;
  }
  const records = ontology.records.map((loaded) => loaded.record);
  printer.line(cloneReport(cloneGroups(read.atlas, records, floor), records, floor));
  return 0;
}

/** This function gives the API of the issues, or writes why there is none. */
function issueApi(printer: Printer, options: CliOptions): IssueApi | undefined {
  if (options.issues === undefined) {
    printer.status("fail", "This command needs the API of GitHub. Set GITHUB_TOKEN.");
    return undefined;
  }
  return options.issues();
}

/** This function runs the command `board`. It gives the exit code. */
async function board(printer: Printer, ontology: Ontology, args: readonly string[], options: CliOptions): Promise<number> {
  const limitText = valueOf(args, "--limit");
  const limit = limitText === undefined ? BOARD_LIMIT : Number(limitText);
  if (!Number.isSafeInteger(limit) || limit < 0) {
    printer.status("fail", `The limit ${String(limitText)} is not a whole number of 0 or more.`);
    return 2;
  }
  const api = issueApi(printer, options);
  if (api === undefined) return 2;
  const now = (options.now ?? Date.now)();
  const issues = await api.issues();
  const pulls = new Set<string>();
  for (const issue of issues.filter((candidate) => candidate.state === "open" && isExpired(candidate, now))) {
    const id = targetOfIssue(issue.body);
    if (id !== undefined && (await api.hasOpenPull(id))) pulls.add(id);
  }
  const actions = planBoard({ targets: targetsOf(ontology), issues, now, pulls, limit });
  for (const action of actions) printer.line(actionLine(action));
  if (!args.includes("--apply")) {
    printer.status("info", `${String(actions.length)} changes. Give --apply to make them.`);
    return 0;
  }
  const created = await applyBoard(api, actions);
  printer.status("ok", `${String(actions.length)} changes, ${String(created.length)} new issues.`);
  return 0;
}

/**
 * This function does the command `targets --pick` (roadmap C71). It gives the exit code: 1 when no target is free. With
 * no token, the pick reads only the list, and it tells the agent to look for a claim before the work.
 */
async function pick(printer: Printer, ontology: Ontology, args: readonly string[], options: CliOptions): Promise<number> {
  const now = (options.now ?? Date.now)();
  const seed = valueOf(args, "--seed") ?? String(now);
  const api = options.issues?.();
  const issues = api === undefined ? [] : await api.issues();
  const candidates = pickCandidates(targetsOf(ontology), issues, now);
  const result = await pickTarget(candidates, issues, seed, (id) => (api === undefined ? Promise.resolve(false) : api.hasOpenPull(id)));
  const { target, issue } = result;
  if (args.includes("--json")) {
    const picked = target === undefined ? null : { id: target.id, title: target.attrs.title, size: target.attrs.size, home: target.attrs.home };
    printer.json({ seed, claimsRead: api !== undefined, candidates: result.candidates, skipped: result.skipped, target: picked, issue: issue ?? null });
    return target === undefined ? 1 : 0;
  }
  if (api === undefined) printer.warn("GITHUB_TOKEN is not set, so the pick did not read the claims and the pull requests. Do section 2 of AGENTS.md before the work.");
  for (const id of result.skipped) printer.status("info", `An open pull request names ${id}.`);
  if (target === undefined) {
    const tried = Math.min(PICK_TRIES, result.candidates);
    printer.status("fail", `No target of size XS or S is free: ${String(tried)} tried of ${String(result.candidates)}. Start \`pnpm canon targets\`, and choose one.`);
    return 1;
  }
  printer.line(target.id);
  printer.line(target.attrs.title);
  printer.line(`size ${target.attrs.size}, home ${target.attrs.home}`);
  printer.line(issue === undefined ? "No issue: the pull request is the claim." : `Claim issue #${String(issue)}: https://github.com/${ONTOLOGY_REPOSITORY}/issues/${String(issue)}`);
  printer.status("ok", `One of ${String(result.candidates)} free targets, from the seed ${seed}. Give --seed ${seed} to get it again.`);
  return 0;
}

/** This function runs the command `claim`. It gives the exit code. */
async function claim(printer: Printer, ontology: Ontology, args: readonly string[], options: CliOptions): Promise<number> {
  const number = Number(valueOf(args, "--issue"));
  const user = valueOf(args, "--user") ?? "";
  const command = claimCommandOf(valueOf(args, "--comment") ?? "");
  if (!Number.isSafeInteger(number) || number < 1 || user === "") {
    printer.status("fail", "Give --issue <number>, --user <login> and --comment <text>.");
    return 2;
  }
  if (command === undefined) {
    printer.status("info", "The comment is not /claim or /unclaim. No change.");
    return 0;
  }
  const api = issueApi(printer, options);
  if (api === undefined) return 2;
  const issues = await api.issues();
  const issue = issues.find((candidate) => candidate.number === number);
  if (issue === undefined) {
    printer.status("info", `The issue #${String(number)} is not an issue of the board. No change.`);
    return 0;
  }
  const id = targetOfIssue(issue.body);
  const target = targetsOf(ontology).find((candidate) => candidate.id === id);
  const decision = decideClaim({ command, user, issue, target, issues, now: (options.now ?? Date.now)() });
  if (decision.kind === "set") {
    const after = await api.update(number, { assignees: decision.assignees });
    if (command === "claim" && !after.assignees.includes(user)) {
      await api.comment(number, `GitHub did not assign \`${user}\`, so the claim did not start. Write the comment \`/claim\` again.`);
      printer.status("fail", `GitHub did not assign ${user} to #${String(number)}.`);
      return 1;
    }
  }
  await api.comment(number, decision.comment);
  printer.status(decision.kind === "set" ? "ok" : "info", decision.comment);
  return 0;
}

/**
 * The commands that use only the target query, so they hold no record of a target file. The write and the check of the
 * target files need only the path of each file. They compare its text with the text of the target.
 */
const TARGET_QUERY_COMMANDS: ReadonlySet<string> = new Set(["targets", "count", "index", "board", "claim"]);

/**
 * This function runs the command line with the arguments `args`, and gives the exit code. It writes only to `printer`.
 * The folder `cwd` is the start of the search for the root. The commands `board` and `claim` use `options.issues`.
 */
export async function runCli(args: readonly string[], printer: Printer, cwd: string, options: CliOptions = {}): Promise<number> {
  const rootIndex = args.indexOf("--root");
  const rootArg = rootIndex < 0 ? undefined : args[rootIndex + 1];
  const rest = rootIndex < 0 ? args : [...args.slice(0, rootIndex), ...args.slice(rootIndex + 2)];
  const [command, ...flagList] = rest;
  const flags = new Set(flagList);
  if (command === undefined || command === "--help" || command === "help") {
    printer.line(USAGE);
    return command === undefined ? 2 : 0;
  }
  // A draft reads no record. The shell makes the file of `kinds --draft ... > <file>` first, and an empty record stops the read.
  if (command === "kinds" && flags.has("--draft")) return kindDraft(printer, flagList);
  const root = rootArg ?? findRoot(cwd);
  if (root === undefined) {
    printer.status("fail", `No ${GRAMMAR_FILE} in ${cwd} or a parent folder. In an old clone of canon, start git pull or clone again. Else, give --root <folder>.`);
    return 2;
  }
  try {
    const derived: string[] = [];
    const ontology = readOntology(root, { derivedTargets: !TARGET_QUERY_COMMANDS.has(command), onDerivedTarget: (path) => derived.push(path) });
    if (command === "check") return check(printer, ontology);
    if (command === "targets" && flags.has("--pick")) return await pick(printer, ontology, flagList, options);
    if (command === "targets") return targets(printer, root, ontology, derived, flags);
    if (command === "count") return count(printer, root, ontology, flagList, options);
    if (command === "outside") return await outside(printer, ontology, flags, options);
    if (command === "index") return targetIndex(printer, ontology, flagList);
    if (command === "kinds") return kinds(printer, ontology);
    if (command === "facts") return facts(printer, root, ontology, flagList, options);
    if (command === "trials") return await trials(printer, root, ontology, flagList, options);
    if (command === "results") return results(printer, ontology, flags);
    if (command === "spaces") return spaces(printer, ontology, flags, args);
    if (command === "engine") return await engine(printer, root, ontology, flags);
    if (command === "import") return await importHomes(printer, root, ontology, options);
    if (command === "board") return await board(printer, ontology, flagList, options);
    if (command === "claim") return await claim(printer, ontology, flagList, options);
    if (command === "clones") return await clones(printer, ontology, flagList, options);
  } catch (error) {
    printer.error(error);
    return 1;
  }
  printer.status("fail", `The command ${command} is not a command of canon.`);
  printer.line(USAGE);
  return 2;
}
