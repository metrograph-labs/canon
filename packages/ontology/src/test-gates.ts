// The read of the test gates of each home repository from public data of GitHub: the tree of the default branch, the
// workflow files and the package files of that tree, and the rules of the branch.
import { utcText } from "@mark1russell7/algebra/clock";
import type { HomeAnswer } from "@mark1russell7/conventions";
import { arrayOf, booleanOf, isRecord, numberOf, readText, recordOf, textOf } from "@mark1russell7/optional/read";
import { parse } from "yaml";
import type { PublicRepository } from "./homes.ts";
import { repositoryId } from "./ids.ts";
import { politeFetch, type UrlFetch } from "./polite.ts";
import type { BranchMergeRule, EntityRecord, GateFact, GateName, LoadedRecord, TestGates } from "./types.ts";

/** The test gates of the read, in the order of the records. */
export const GATE_NAMES: readonly GateName[] = ["mutation", "property", "speed", "rigs"];

/** The lane file of the mutation tests, when the caller of the workflow gives no input `lane`. */
export const MUTATION_LANE = "mutation.json";

/** The file of the rig records of a repository. */
export const RIGS_FILE = "docs/rigs.json";

/** The packages of property tests. A package file that names one of them in its dependencies has property tests. */
export const PROPERTY_PACKAGES: readonly string[] = ["fast-check", "@mark1russell7/rigor-testkit"];

/** The package of the speed gates. */
export const BENCH_PACKAGE = "@mark1russell7/rigor-bench";

/** The most rules of a branch that the read asks for. A full page is a no read. */
export const RULES_PAGE = 100;

/** A home repository and the branch that the read examines. */
export interface GateRepository {
  readonly owner: string;
  readonly name: string;
  readonly branch: string;
}

/** This function gives the path of a branch in a URL: each part of the name, encoded. */
function branchPath(branch: string): string {
  return branch.split("/").map(encodeURIComponent).join("/");
}

/** This function gives the URL of the full tree of the branch of a repository: one request for each repository. */
export function treeUrl(repository: GateRepository): string {
  return `https://api.github.com/repos/${repository.owner}/${repository.name}/git/trees/${branchPath(repository.branch)}?recursive=1`;
}

/** This function gives the URL of the rules of the branch of a repository. GitHub gives them with no token. */
export function rulesUrl(repository: GateRepository): string {
  return `https://api.github.com/repos/${repository.owner}/${repository.name}/rules/branches/${branchPath(repository.branch)}?per_page=${String(RULES_PAGE)}`;
}

/**
 * This function gives the URL of the branch of a repository. Its answer has the classic protection of the branch, with
 * its necessary checks. GitHub gives it with no token.
 */
export function branchUrl(repository: GateRepository): string {
  return `https://api.github.com/repos/${repository.owner}/${repository.name}/branches/${branchPath(repository.branch)}`;
}

/** This function gives the URL of the text of one file of the branch. The host of raw files is not the API. */
export function fileUrl(repository: GateRepository, path: string): string {
  return `https://raw.githubusercontent.com/${repository.owner}/${repository.name}/${branchPath(repository.branch)}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** The files of a tree: the id of the content of each file, by its path. */
export interface Tree {
  readonly files: ReadonlyMap<string, string>;
}

/** A read that cannot tell the facts, and its reason. */
export interface NoRead {
  readonly no_read: string;
}

/** This function gives the text of the answer, or the reason why there is no text. */
function textOrReason(answer: HomeAnswer | undefined, what: string): { readonly text: string } | NoRead {
  if (answer === undefined) return { no_read: `GitHub gave no answer for ${what}.` };
  if ("error" in answer) return { no_read: `GitHub gave ${answer.error} for ${what}.` };
  return { text: answer.text };
}

/** This function reads JSON. It gives undefined when the text is not JSON. */
function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * This function reads the answer for a tree. A tree that GitHub truncated is a no read, because a missing file of such a
 * tree does not show that the file is absent. A 404 and each other error are a no read too.
 */
export function treeOf(answer: HomeAnswer | undefined): Tree | NoRead {
  const read = textOrReason(answer, "the tree of the branch");
  if ("no_read" in read) return read;
  const body = jsonOf(read.text);
  if (booleanOf(body, "truncated") === true) return { no_read: "GitHub gave a truncated tree, so the read cannot see each file." };
  const items = arrayOf(body, "tree", (item) => (isRecord(item) ? item : undefined));
  if (items === undefined) return { no_read: "The answer for the tree has no list of files." };
  const files = new Map<string, string>();
  for (const item of items) {
    const path = textOf(item, "path");
    const sha = textOf(item, "sha");
    if (textOf(item, "type") === "blob" && path !== undefined && sha !== undefined) files.set(path, sha);
  }
  return { files };
}

/** This function reads the list of the rules from the answer for the rules of a branch. */
function rulesOf(answer: HomeAnswer | undefined): readonly unknown[] | NoRead {
  const read = textOrReason(answer, "the rules of the branch");
  if ("no_read" in read) return read;
  const rules = jsonOf(read.text);
  if (!Array.isArray(rules)) return { no_read: "The answer for the rules of the branch is not a list." };
  if (rules.length >= RULES_PAGE) return { no_read: `The branch has ${String(RULES_PAGE)} rules or more, and the read asks for one page.` };
  return rules as readonly unknown[];
}

/**
 * This function reads the merge rule of a branch from the answers for its rules and for the branch (roadmap C50). More
 * than one ruleset can hold the branch, so the rule has the largest count of approvals.
 *
 * GitHub shows the classic protection of a branch with no token, but not its rule for a pull request. Thus a branch with
 * classic protection and no rule for a pull request in its rulesets gives a no read, and not an open branch.
 */
export function mergeRuleOf(rules: HomeAnswer | undefined, branch: HomeAnswer | undefined): BranchMergeRule | NoRead {
  const list = rulesOf(rules);
  if ("no_read" in list) return list;
  const pulls = list.filter((rule) => textOf(rule, "type") === "pull_request");
  if (pulls.length > 0) {
    const counts = pulls.map((rule) => numberOf(recordOf(rule, "parameters"), "required_approving_review_count") ?? 0);
    return { pull_request: true, approvals: Math.max(...counts) };
  }
  const read = textOrReason(branch, "the branch");
  if ("no_read" in read) return read;
  const enabled = booleanOf(recordOf(jsonOf(read.text), "protection"), "enabled");
  if (enabled === undefined) return { no_read: "The answer for the branch does not tell if it has classic protection." };
  if (enabled) return { no_read: "The branch has classic protection, and its public read does not show a rule for a pull request." };
  return { pull_request: false, approvals: 0 };
}

/** This function reads the names of the necessary checks from the answer for the rules of a branch. */
export function necessaryChecksOf(answer: HomeAnswer | undefined): { readonly checks: readonly string[] } | NoRead {
  const rules = rulesOf(answer);
  if ("no_read" in rules) return rules;
  const checks = new Set<string>();
  for (const rule of rules) {
    if (textOf(rule, "type") !== "required_status_checks") continue;
    const parameters = recordOf(rule, "parameters");
    for (const check of arrayOf(parameters, "required_status_checks", (item) => textOf(item, "context")) ?? []) checks.add(check);
  }
  return { checks: [...checks].sort() };
}

/**
 * This function reads the names of the necessary checks of the classic protection from the answer for a branch. A
 * branch with no classic protection, or with checks that are not enforced, gives no check.
 */
export function classicChecksOf(answer: HomeAnswer | undefined): { readonly checks: readonly string[] } | NoRead {
  const read = textOrReason(answer, "the branch");
  if ("no_read" in read) return read;
  const branch = jsonOf(read.text);
  if (!isRecord(branch)) return { no_read: "The answer for the branch is not a JSON object." };
  const protection = recordOf(branch, "protection");
  const required = recordOf(protection, "required_status_checks");
  if (booleanOf(protection, "enabled") !== true || required === undefined || textOf(required, "enforcement_level") === "off") return { checks: [] };
  const contexts = arrayOf(required, "contexts", readText) ?? [];
  const checks = arrayOf(required, "checks", (item) => textOf(item, "context")) ?? [];
  return { checks: [...new Set([...contexts, ...checks])].sort() };
}

/**
 * This function gives the necessary checks of a branch: the checks of its rulesets and of its classic protection. A
 * no read of one of the two is a no read, because the missing part can make a check necessary.
 */
export function branchChecksOf(rules: { readonly checks: readonly string[] } | NoRead, classic: { readonly checks: readonly string[] } | NoRead): { readonly checks: readonly string[] } | NoRead {
  if ("no_read" in rules) return rules;
  if ("no_read" in classic) return classic;
  return { checks: [...new Set([...rules.checks, ...classic.checks])].sort() };
}

/** This function tells if a path is a workflow of GitHub Actions. GitHub reads only the files at the top of the folder. */
export function isWorkflowPath(path: string): boolean {
  return /^\.github\/workflows\/[^/]+\.ya?ml$/.test(path);
}

/** This function tells if a path is a package file of the repository: not in `node_modules` and not in a fixture folder. */
export function isPackagePath(path: string): boolean {
  const parts = path.split("/");
  return parts.at(-1) === "package.json" && !parts.some((part) => part === "node_modules" || /^(__)?fixtures?(__)?$/.test(part));
}

/** This function gives the paths of the files that the read needs from a tree: each workflow and each package file. */
export function filesToRead(tree: Tree): readonly string[] {
  return [...tree.files.keys()].filter((path) => isWorkflowPath(path) || isPackagePath(path)).sort();
}

/** A step of a job of a workflow. */
interface Step {
  readonly uses?: string | undefined;
  readonly run?: string | undefined;
  /** The inputs of the action that the step uses. */
  readonly with?: Readonly<Record<string, unknown>> | undefined;
}

/** A job of a workflow. */
interface Job {
  readonly id: string;
  /** The name of the check of the job: the name of the job, or its id. */
  readonly name: string;
  /** The reusable workflow that the job calls. */
  readonly uses?: string | undefined;
  /** The inputs of the reusable workflow. */
  readonly with?: Readonly<Record<string, unknown>> | undefined;
  readonly needs: readonly string[];
  readonly steps: readonly Step[];
}

/** A workflow file and its jobs. */
interface Workflow {
  readonly path: string;
  readonly jobs: readonly Job[];
}

/** This function reads the jobs of a workflow file. It gives a no read when the text is not a workflow. */
function workflowOf(path: string, text: string): Workflow | NoRead {
  let document: unknown;
  try {
    document = parse(text) as unknown;
  } catch {
    return { no_read: `The workflow ${path} is not valid YAML.` };
  }
  const jobs = recordOf(document, "jobs");
  if (jobs === undefined) return { no_read: `The workflow ${path} has no jobs.` };
  return {
    path,
    jobs: Object.entries(jobs).map(([id, job]): Job => {
      const needs = isRecord(job) ? job["needs"] : undefined;
      return {
        id,
        name: textOf(job, "name") ?? id,
        uses: textOf(job, "uses"),
        with: recordOf(job, "with"),
        needs: typeof needs === "string" ? [needs] : (arrayOf(job, "needs", readText) ?? []),
        steps: arrayOf(job, "steps", (step) => (isRecord(step) ? { uses: textOf(step, "uses"), run: textOf(step, "run"), with: recordOf(step, "with") } : undefined)) ?? [],
      };
    }),
  };
}

/** This function tells if a job uses the reusable workflow `file` of the template, or the copy of the template itself. */
function callsTemplate(job: Job, file: string): boolean {
  const uses = job.uses ?? "";
  return (uses.startsWith("mark1russell7/template/") || uses.startsWith("./")) && new RegExp(`(^|/)\\.github/workflows/${file.replaceAll(".", "\\.")}(@|$)`).test(uses);
}

/** The paths of the action `gate-summary`: in the template, and in the copy of the template itself. */
const GATE_SUMMARY = ["mark1russell7/template/.github/actions/gate-summary", "./.github/actions/gate-summary"];

/** This function tells if a step uses the action `gate-summary` of the template, at a commit or with no ref. */
function usesGateSummary(step: Step): boolean {
  const uses = step.uses ?? "";
  const at = uses.indexOf("@");
  return GATE_SUMMARY.includes(at === -1 ? uses : uses.slice(0, at));
}

/**
 * This function gives the kind of gate that the job marks: the input `gate` of its step `gate-summary` of the
 * template. A job with no marker, or with a word that is not a gate, gives undefined.
 */
function markedGate(job: { readonly steps: readonly Step[] }): GateName | undefined {
  for (const step of job.steps) {
    const gate = usesGateSummary(step) ? step.with?.["gate"] : undefined;
    const kind = GATE_NAMES.find((name) => name === gate);
    if (kind !== undefined) return kind;
  }
  return undefined;
}

/** A command that starts the tests of a package. */
const TEST_COMMAND = /\b(vitest|(pnpm|npm|yarn)(\s+-r|\s+--recursive)?\s+(run\s+)?test)\b/;

/** This function gives the checks of the jobs `seeds` and of each job that needs them, also through other jobs. */
function checksOf(workflow: Workflow, seeds: readonly Job[]): readonly string[] {
  const ids = new Set(seeds.map((job) => job.id));
  let grew = ids.size > 0;
  while (grew) {
    grew = false;
    for (const job of workflow.jobs) {
      if (!ids.has(job.id) && job.needs.some((need) => ids.has(need))) {
        ids.add(job.id);
        grew = true;
      }
    }
  }
  return workflow.jobs.filter((job) => ids.has(job.id)).map((job) => (job.uses === undefined ? job.name : `${job.name} / *`));
}

/**
 * This function tells if the check `pattern` of a gate gives the check `name`. A `*` and each expression `${{ }}` match
 * any text. A job of a matrix with no name gives its values after its name, in parentheses.
 */
export function checkMatches(pattern: string, name: string): boolean {
  if (pattern.length > MAX_CHECK_TEXT || name.length > MAX_CHECK_TEXT) return false;
  const parts = literalParts(pattern);
  if (globMatches(parts, name)) return true;
  if (!name.endsWith(")")) return false;
  // A job of a matrix: the name, a space and its values in parentheses.
  for (let at = name.indexOf(" ("); at !== -1; at = name.indexOf(" (", at + 1)) if (globMatches(parts, name.slice(0, at))) return true;
  return false;
}

/** The longest check name or pattern that `checkMatches` reads. A longer text matches nothing. */
const MAX_CHECK_TEXT = 512;

/**
 * This function gives the literal parts of a check pattern. A `*` and each expression `${{ }}` separate the parts. An
 * expression with no end is literal text. The function uses no regular expression, so its time is linear.
 */
function literalParts(pattern: string): string[] {
  const parts: string[] = [];
  let part = "";
  for (let at = 0; at < pattern.length; ) {
    if (pattern[at] === "*") {
      parts.push(part);
      part = "";
      at++;
      continue;
    }
    const end = pattern.startsWith("${{", at) ? pattern.indexOf("}}", at + 3) : -1;
    if (end !== -1) {
      parts.push(part);
      part = "";
      at = end + 2;
      continue;
    }
    part += pattern[at] ?? "";
    at++;
  }
  parts.push(part);
  return parts;
}

/**
 * This function tells if `name` is the literal parts `parts` with any text between each two. The first part starts the
 * name, and the last part ends it. Each middle part takes its first place after the part before it.
 */
function globMatches(parts: readonly string[], name: string): boolean {
  const first = parts[0] ?? "";
  if (parts.length === 1) return name === first;
  const last = parts.at(-1) ?? "";
  if (!name.startsWith(first) || name.length < first.length + last.length || !name.endsWith(last)) return false;
  const end = name.length - last.length;
  let at = first.length;
  for (const part of parts.slice(1, -1)) {
    const found = name.indexOf(part, at);
    if (found === -1 || found + part.length > end) return false;
    at = found + part.length;
  }
  return true;
}

/** The jobs of the workflows that `pick` selects, with the files of their workflows and their checks. */
interface Picked {
  readonly files: readonly string[];
  readonly checks: readonly string[];
  readonly jobs: readonly Job[];
}

/** This function gives the path of the workflow of the same repository that the job calls (`uses: ./path`), or undefined. */
function localCallOf(job: Job): string | undefined {
  return job.uses?.startsWith("./") === true ? job.uses.slice(2) : undefined;
}

/**
 * This function selects the jobs of each workflow with `pick`, and gives their files and their checks. A job that calls a
 * workflow of the same repository with a selected job is a selected job of its own workflow too. So a check that needs
 * the call (`CI OK` of `pull-request.yml`, for example) holds the gate.
 */
function pickJobs(workflows: readonly Workflow[], pick: (job: Job) => boolean): Picked {
  const jobs = workflows.flatMap((workflow) => workflow.jobs.filter(pick));
  const selected = new Set<Job>(jobs);
  const called = new Set<string>();
  let grew = true;
  while (grew) {
    grew = false;
    for (const workflow of workflows) {
      if (!called.has(workflow.path) && workflow.jobs.some((job) => selected.has(job))) {
        called.add(workflow.path);
        grew = true;
      }
      for (const job of workflow.jobs) {
        const call = localCallOf(job);
        if (!selected.has(job) && call !== undefined && called.has(call)) {
          selected.add(job);
          grew = true;
        }
      }
    }
  }
  const files: string[] = [];
  const checks = new Set<string>();
  for (const workflow of workflows) {
    const seeds = workflow.jobs.filter((job) => selected.has(job));
    if (seeds.length === 0) continue;
    files.push(workflow.path);
    for (const check of checksOf(workflow, seeds)) checks.add(check);
  }
  return { files, checks: [...checks].sort(), jobs };
}

/** The dependencies of a package file. */
interface PackageFile {
  readonly path: string;
  readonly dependencies: ReadonlySet<string>;
}

/** This function reads the names of the dependencies of each kind from the text of a package file. */
function packageOf(path: string, text: string): PackageFile | NoRead {
  const manifest = jsonOf(text);
  if (!isRecord(manifest)) return { no_read: `The package file ${path} is not a JSON object.` };
  const names = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"].flatMap((field) => Object.keys(recordOf(manifest, field) ?? {}));
  return { path, dependencies: new Set(names) };
}

/** The facts of a gate from a list of parts. Each part has a text for `missing`, and the files that show it. */
function factOf(parts: readonly { readonly missing: string; readonly files: readonly string[] }[], checks: readonly string[], rules: { readonly checks: readonly string[] } | NoRead): GateFact {
  const files = [...new Set(parts.flatMap((part) => part.files))].sort();
  const missing = parts.filter((part) => part.files.length === 0).map((part) => part.missing);
  if (missing.length > 0) return { exists: false, ...(files.length > 0 ? { files } : {}), missing };
  if ("no_read" in rules) return { exists: true, files, checks, no_read: rules.no_read };
  return { exists: true, necessary: checks.some((check) => rules.checks.some((name) => checkMatches(check, name))), files, checks };
}

/**
 * This function gives the fact of each test gate from a tree, the answers for its files and the rules of the branch. It
 * reads nothing itself.
 *
 * - mutation: a lane file (`mutation.json`, or the input `lane` of the caller) and a job that calls `reusable-mutation.yml`.
 * - property: a package file that names `fast-check` or `@mark1russell7/rigor-testkit`. Its checks are the checks of
 *   each job that calls `reusable-ci.yml` or starts the tests, and of each job that needs such a job.
 * - speed: a package file that names `@mark1russell7/rigor-bench`, and a summary job with `gate: speed`, the marker of
 *   the action `gate-summary`. The marker is exact (roadmap C41). A job with only the word `bench` in a command is
 *   not a gate. A bench can only report, and a release job can have the word in a filter (roadmap C61).
 * - rigs: the file `docs/rigs.json` and a job that calls `reusable-rigs.yml`.
 *
 * A file with no answer, or a file that the read cannot parse, gives a no read for each gate that needs it.
 */
export function gatesOf(tree: Tree, answers: ReadonlyMap<string, HomeAnswer | undefined>, rules: { readonly checks: readonly string[] } | NoRead): Readonly<Record<GateName, GateFact>> {
  const workflows: Workflow[] = [];
  const packages: PackageFile[] = [];
  let workflowFault: string | undefined;
  let packageFault: string | undefined;
  for (const path of filesToRead(tree)) {
    const read = textOrReason(answers.get(path), `the file ${path}`);
    const parsed = "no_read" in read ? read : isWorkflowPath(path) ? workflowOf(path, read.text) : packageOf(path, read.text);
    if ("no_read" in parsed) {
      if (isWorkflowPath(path)) workflowFault ??= parsed.no_read;
      else packageFault ??= parsed.no_read;
    } else if ("jobs" in parsed) workflows.push(parsed);
    else packages.push(parsed);
  }
  const naming = (names: readonly string[]): readonly string[] => packages.filter((file) => names.some((name) => file.dependencies.has(name))).map((file) => file.path);
  const has = (path: string): readonly string[] => (tree.files.has(path) ? [path] : []);

  const mutationJobs = pickJobs(workflows, (job) => callsTemplate(job, "reusable-mutation.yml"));
  const lanes = mutationJobs.jobs.map((job) => (typeof job.with?.["lane"] === "string" ? job.with["lane"] : MUTATION_LANE));
  const lane = lanes.find((path) => tree.files.has(path)) ?? lanes[0] ?? MUTATION_LANE;
  const mutation: GateFact =
    workflowFault !== undefined
      ? { no_read: workflowFault }
      : factOf(
          [
            { missing: `the lane file \`${lane}\``, files: has(lane) },
            { missing: "a job that calls `reusable-mutation.yml` of `mark1russell7/template`", files: mutationJobs.files },
          ],
          mutationJobs.checks,
          rules,
        );

  const propertyFiles = naming(PROPERTY_PACKAGES);
  const testJobs = pickJobs(workflows, (job) => callsTemplate(job, "reusable-ci.yml") || job.steps.some((step) => TEST_COMMAND.test(step.run ?? "")));
  const propertyPart = { missing: "a package file that names `fast-check` or `@mark1russell7/rigor-testkit` in its dependencies", files: propertyFiles };
  const property: GateFact =
    packageFault !== undefined
      ? { no_read: packageFault }
      : propertyFiles.length > 0 && workflowFault !== undefined
        ? { exists: true, files: propertyFiles, no_read: workflowFault }
        : factOf([propertyPart], testJobs.checks, rules);

  const benchJobs = pickJobs(workflows, (job) => markedGate(job) === "speed");
  const speed: GateFact =
    (packageFault ?? workflowFault) !== undefined
      ? { no_read: packageFault ?? workflowFault ?? "" }
      : factOf(
          [
            { missing: `a package file that names \`${BENCH_PACKAGE}\` in its dependencies`, files: naming([BENCH_PACKAGE]) },
            { missing: "a summary job with `gate: speed`, the marker of the action `gate-summary` of `mark1russell7/template`", files: benchJobs.files },
          ],
          benchJobs.checks,
          rules,
        );

  const rigsJobs = pickJobs(workflows, (job) => callsTemplate(job, "reusable-rigs.yml"));
  const rigs: GateFact =
    workflowFault !== undefined
      ? { no_read: workflowFault }
      : factOf(
          [
            { missing: `the file \`${RIGS_FILE}\``, files: has(RIGS_FILE) },
            { missing: "a job that calls `reusable-rigs.yml` of `mark1russell7/template`", files: rigsJobs.files },
          ],
          rigsJobs.checks,
          rules,
        );

  return { mutation, property, speed, rigs };
}

/** This function gives the time of a read in the form of the records: UTC, to the second (RFC 3339). */
function timeText(ms: number): string {
  const text = utcText(ms);
  if (text === undefined) throw new RangeError(`The time ${String(ms)} of the read is not an instant in the years 1 to 9999.`);
  return text;
}

/** This function gives a no read for each gate. */
function noReadOfEach(reason: string): Readonly<Record<GateName, GateFact>> {
  return { mutation: { no_read: reason }, property: { no_read: reason }, speed: { no_read: reason }, rigs: { no_read: reason } };
}

/**
 * This function reads the test gates of each repository. The default fetch is `politeFetch` with no token, so each
 * request goes at the pace of its host. The read makes two rounds of requests:
 *
 * 1. the tree, the rules and the classic protection of the branch of each repository, from the API of GitHub,
 * 2. each workflow file and each package file of each tree, from the host of raw files. Two files with the same content
 *    id give one request.
 *
 * A repository whose tree has no read gives a no read for each gate. The read does not throw for one repository.
 */
export async function readTestGates(repositories: readonly GateRepository[], fetch: UrlFetch = politeFetch(), now: () => number = Date.now): Promise<ReadonlyMap<string, TestGates>> {
  const first = await fetch(repositories.flatMap((repository) => [treeUrl(repository), rulesUrl(repository), branchUrl(repository)]));
  const trees = repositories.map((repository) => ({
    repository,
    tree: treeOf(first.get(treeUrl(repository))),
    rules: branchChecksOf(necessaryChecksOf(first.get(rulesUrl(repository))), classicChecksOf(first.get(branchUrl(repository)))),
    merge: mergeRuleOf(first.get(rulesUrl(repository)), first.get(branchUrl(repository))),
  }));
  const urlOfContent = new Map<string, string>();
  for (const { repository, tree } of trees) {
    if ("no_read" in tree) continue;
    for (const path of filesToRead(tree)) {
      const sha = tree.files.get(path) ?? "";
      if (!urlOfContent.has(sha)) urlOfContent.set(sha, fileUrl(repository, path));
    }
  }
  const second = await fetch([...new Set(urlOfContent.values())]);
  const readAt = timeText(now());
  const result = new Map<string, TestGates>();
  for (const { repository, tree, rules, merge } of trees) {
    const answers = new Map<string, HomeAnswer | undefined>();
    if (!("no_read" in tree)) for (const path of filesToRead(tree)) answers.set(path, second.get(urlOfContent.get(tree.files.get(path) ?? "") ?? ""));
    const gates = "no_read" in tree ? noReadOfEach(tree.no_read) : gatesOf(tree, answers, rules);
    result.set(repositoryId(repository.owner, repository.name), {
      read_at: readAt,
      branch: repository.branch,
      ...("no_read" in rules ? {} : { necessary_checks: rules.checks }),
      ...("no_read" in merge ? {} : { merge_rule: merge }),
      gates,
    });
  }
  return result;
}

/**
 * This function gives the home repositories that the read examines. Each is a record of kind repository that exists
 * and is the home of an area. The lists of GitHub give its default branch. A repository with no known default branch
 * is not in the list.
 */
export function gateRepositoriesOf(records: readonly EntityRecord[], repositories: readonly PublicRepository[]): readonly GateRepository[] {
  const branches = new Map(repositories.map((repository) => [`${repository.owner}/${repository.name}`.toLowerCase(), repository.defaultBranch]));
  const list: GateRepository[] = [];
  for (const record of records) {
    if (record.kind !== "repository" || record.attrs["exists"] !== true || !(record.edges ?? []).some((edge) => edge.type === "home-of")) continue;
    const owner = String(record.attrs["owner"]);
    const name = String(record.attrs["name"]);
    const branch = branches.get(`${owner}/${name}`.toLowerCase());
    if (branch !== undefined && branch !== "") list.push({ owner, name, branch });
  }
  return list;
}

/** This function gives the text of the facts of a read with no time, to compare two reads. */
function factText(gates: unknown): string {
  if (!isRecord(gates)) return "";
  const { read_at: _time, ...facts } = gates;
  return JSON.stringify(facts);
}

/**
 * This function adds the test gates of each repository to its record as the attribute `test_gates`. When the earlier
 * record of a repository has the same facts, the new record keeps the earlier time. Thus a read with no change writes
 * no file.
 */
export function withTestGates(records: readonly EntityRecord[], gates: ReadonlyMap<string, TestGates>, earlier: readonly LoadedRecord[] = []): readonly EntityRecord[] {
  const old = new Map(earlier.map(({ record }) => [record.id, record.attrs["test_gates"]]));
  return records.map((record) => {
    const read = gates.get(record.id);
    if (read === undefined || record.kind !== "repository") return record;
    const before = old.get(record.id);
    const time = isRecord(before) && factText(before) === factText(read) ? textOf(before, "read_at") : undefined;
    return { ...record, attrs: { ...record.attrs, test_gates: time === undefined ? read : { ...read, read_at: time } } };
  });
}
