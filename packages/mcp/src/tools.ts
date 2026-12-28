// The seven tools of the MCP server: list_targets, get_target, get_problem, claim, rules, lanes and check. Each call
// looks at the files of the clone of canon, so a pull of the clone shows at once.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CHECK_GUARDS,
  checkOntology,
  findProblem,
  GAPS,
  type Guard,
  guardGapsOf,
  GUARDS,
  type IssueApi,
  laneVerdicts,
  ONTOLOGY_REPOSITORY,
  pathOfId,
  repositoryId,
  scopeOf,
  scopeText,
  searchWords,
  SIZES,
  type Size,
  spaceOfRepositories,
  targetId,
  type TargetRecord,
  targetOfIssue,
  targetWords,
} from "@mark1russell7/canon-ontology";
import type { AnyProcedure, Effects, ProcedureContext } from "@procedures/client";
import { metrics } from "@opentelemetry/api";
import { createProcedure } from "@procedures/client";
import { z } from "zod";
import { ontologySnapshot } from "./snapshot.ts";

/** The metric of the record files that one look at the clone reads. It is 0 while no file changes. */
export const FILES_READ_METRIC = "canon.ontology.files.read";

/** This function adds one look at the clone to the metric. With no OpenTelemetry SDK in the program, it does nothing. */
function recordFilesRead(filesRead: number): void {
  metrics.getMeter("@mark1russell7/canon-mcp").createHistogram(FILES_READ_METRIC, { unit: "{file}", description: "The files whose contents one look at the ontology gets." }).record(filesRead);
}

/** The file of the rules of an agent, in the root of the clone. */
export const RULES_FILE = "AGENTS.md";

/** The most targets of one answer of `list_targets`. */
export const LIST_LIMIT = 100;

/** The most problems of one answer of `check`. */
export const PROBLEM_LIMIT = 50;

/** The options of the tools. */
export interface CanonToolOptions {
  /** The root folder of a clone of canon. */
  readonly root: string;
  /**
   * This function gives the API of the issues of the repository, for the tool `claim`. Without it, `claim` gives an
   * error that tells which variable has the token.
   */
  readonly issues?: ((signal: AbortSignal) => IssueApi) | undefined;
  /** The repository of the issues, as owner/name. The default is `metrograph-labs/canon`. */
  readonly repository?: string | undefined;
}

/** The effects of a tool that reads only the clone. */
const READS: Effects = { reads: ["filesystem"], writes: [] };

/** The effects of `claim`: it writes a comment on an issue of GitHub. */
const CLAIMS: Effects = { reads: ["filesystem", "network"], writes: ["network"], destructive: false, idempotent: false };

/**
 * The page About of the site shows one record: the address ends with the id of the record. The link does not use the
 * forward of the home page, so a change of the home page does not break it.
 */
const RECORD_PAGE = "https://metrograph-labs.github.io/canon/about/#";

/** The longest time of a claim: 60 seconds. */
const CLAIM_TIME_MS = 60_000;

/** The short form of a target in a list. */
const targetLine = z.object({
  id: z.string(),
  title: z.string(),
  gap: z.string(),
  home: z.string(),
  size: z.string(),
  area: z.string().optional(),
  claimable: z.boolean(),
});

/** The config of a tool. */
interface ToolConfig<I extends z.ZodRawShape, O extends z.ZodRawShape> {
  readonly title: string;
  readonly description: string;
  readonly input: I;
  readonly output: O;
  readonly effects: Effects;
}

/** This function makes the procedure of a tool: the path `canon.<name>` gives the tool `<name>`. */
function tool<I extends z.ZodRawShape, O extends z.ZodRawShape>(
  name: string,
  config: ToolConfig<I, O>,
  run: (args: z.output<z.ZodObject<I>>, ctx: ProcedureContext) => Promise<z.output<z.ZodObject<O>>>,
): AnyProcedure {
  return createProcedure()
    .path(["canon", name])
    .input(z.object(config.input))
    .output(z.object(config.output))
    .meta({ title: config.title, description: config.description, effects: config.effects })
    .handler(run as never)
    .build() as AnyProcedure;
}

/** This function gives the short form of a target. */
function lineOf(target: TargetRecord): z.output<typeof targetLine> {
  const { attrs } = target;
  return {
    id: target.id,
    title: attrs.title,
    gap: attrs.gap,
    home: attrs.home,
    size: attrs.size,
    ...(attrs.area === undefined ? {} : { area: attrs.area }),
    claimable: attrs.claimable,
  };
}

/** This function gives the sections of a Markdown text: the text of each heading of level 2, with its body. */
export function sectionsOf(text: string): readonly { readonly heading: string; readonly body: string }[] {
  const sections: { heading: string; body: string }[] = [];
  let current: { heading: string; lines: string[] } | undefined;
  for (const line of text.split(/\r?\n/)) {
    const heading = /^## (.+)$/.exec(line);
    if (heading?.[1] !== undefined) {
      if (current !== undefined) sections.push({ heading: current.heading, body: current.lines.join("\n").trim() });
      current = { heading: heading[1].trim(), lines: [] };
      continue;
    }
    current?.lines.push(line);
  }
  if (current !== undefined) sections.push({ heading: current.heading, body: current.lines.join("\n").trim() });
  return sections;
}

/** This function gives the signal of one call: the signal of the client, and a time limit. */
function signalOf(ctx: ProcedureContext, ms: number): AbortSignal {
  const limit = AbortSignal.timeout(ms);
  return ctx.signal === undefined ? limit : AbortSignal.any([ctx.signal, limit]);
}

/**
 * This function makes the seven tools over one clone of canon:
 *
 * - `list_targets` gives the targets of the target query, with filters, the words of a search and pages.
 * - `get_target` gives one target with its acceptance, its reason and the targets that come first.
 * - `get_problem` gives one problem by its id or the Lean name of its statement, with the results about it.
 * - `claim` writes the comment `/claim` or `/unclaim` on the issue of a target.
 * - `rules` gives the rules of an agent: the file `AGENTS.md` of the clone, or one section of it.
 * - `lanes` tells in which spaces a change merges, and the guards that it does not have.
 * - `check` gives each problem of the records of the clone.
 */
export function canonTools(options: CanonToolOptions): AnyProcedure[] {
  const { root } = options;
  const repository = options.repository ?? ONTOLOGY_REPOSITORY;
  const snapshot = ontologySnapshot(root, { onRead: recordFilesRead });
  const { targets } = snapshot;
  const listTargets = tool(
    "list_targets",
    {
      title: "List the targets",
      description:
        "This tool gives the targets of canon: each gap of the ontology as a unit of work, the claimable targets first. A filter or the words of a search make the list shorter, and an offset gives a later page. Claim a target before you start the work.",
      input: {
        claimable: z.boolean().optional().describe("true gives only the targets that a contributor can claim now"),
        gap: z.enum(GAPS).optional().describe("only the targets of this kind of gap"),
        home: z.string().optional().describe("only the targets of this repository, as owner/name"),
        area: z.string().optional().describe("only the targets of this area of the map of homes"),
        max_size: z.enum(SIZES as readonly [Size, ...Size[]]).optional().describe("only the targets of this size or smaller"),
        words: z.string().optional().describe("only the targets whose id, title and home together have each of these words"),
        offset: z.number().int().min(0).optional().describe("the count of the found targets that come before the answer (default 0)"),
        limit: z.number().int().min(1).max(LIST_LIMIT).optional().describe(`the most targets of the answer, ${String(LIST_LIMIT)} or fewer (default 20)`),
      },
      output: { total: z.number().int(), targets: z.array(targetLine) },
      effects: READS,
    },
    async (args) => {
      const largest = args.max_size === undefined ? SIZES.length - 1 : SIZES.indexOf(args.max_size);
      const words = searchWords(args.words ?? "");
      const hasWords = (target: TargetRecord): boolean => {
        if (words.length === 0) return true;
        const own = targetWords(target);
        return words.every((word) => own.has(word));
      };
      const found = targets().filter((target) => {
        const { attrs } = target;
        return (
          (args.claimable === undefined || attrs.claimable === args.claimable) &&
          (args.gap === undefined || attrs.gap === args.gap) &&
          (args.home === undefined || attrs.home === args.home) &&
          (args.area === undefined || attrs.area === args.area) &&
          SIZES.indexOf(attrs.size) <= largest &&
          hasWords(target)
        );
      });
      const offset = args.offset ?? 0;
      return { total: found.length, targets: found.slice(offset, offset + (args.limit ?? 20)).map(lineOf) };
    },
  );
  const getTarget = tool(
    "get_target",
    {
      title: "Get a target",
      description:
        "This tool gives one target of canon: the gap, the home repository, the size, the acceptance with its checks, the reason, the targets that come first and the path of its record. A target of a target kind has no file, so its record is the file of its kind.",
      input: { id: z.string().min(1).describe("the id of the target, as list_targets gives it") },
      output: {
        target: targetLine.extend({
          acceptance: z.object({ text: z.string(), checks: z.array(z.string()) }),
          why: z.string(),
          after: z.array(z.string()),
          partial: z.array(z.string()).describe("the live results about the problem that do not have the scope of the problem: the target stays open"),
          proposer: z.string().optional().describe("the GitHub login of the contributor who proposed the work"),
          target_kind: z.string().optional().describe("the id of the target kind that makes the target"),
          record: z.string().describe("the path of the record of the target, or of the target kind that makes it"),
          pull_request_line: z.string(),
        }),
      },
      effects: READS,
    },
    async ({ id }) => {
      const target = snapshot.target(id);
      if (target === undefined) throw new Error(`no target has the id "${id}": list_targets gives the ids`);
      const { attrs } = target;
      return {
        target: {
          ...lineOf(target),
          acceptance: { text: attrs.acceptance.text, checks: [...attrs.acceptance.checks] },
          why: attrs.why,
          after: [...(attrs.after ?? [])],
          partial: [...(attrs.partial ?? [])],
          ...(attrs.proposer === undefined ? {} : { proposer: attrs.proposer }),
          ...(attrs.target_kind === undefined ? {} : { target_kind: attrs.target_kind }),
          record: pathOfId(attrs.target_kind ?? target.id),
          pull_request_line: `Target: ${target.id}`,
        },
      };
    },
  );
  const getProblem = tool(
    "get_problem",
    {
      title: "Get a problem",
      description:
        "This tool gives one problem of canon by its id, or by the full Lean name of its statement as a proof board gives it, for example Erdos242.erdos_242. It gives the verified computations about the problem and the target to compute more.",
      input: { id: z.string().min(1).describe("the id of the problem, or the full Lean name of its statement, with or without the quotes « »") },
      output: {
        problem: z.object({
          id: z.string(),
          title: z.string(),
          status: z.string(),
          formal: z.string().describe("the full Lean name of the statement, or an empty text"),
          reference: z.string(),
          computation: z.string().describe("the computation that helps, and the kind of its certificate"),
          scope: z.string().describe("the values of the statement"),
          record: z.string(),
          page: z.string(),
        }),
        results: z.array(
          z.object({
            id: z.string(),
            summary: z.string(),
            scope: z.string().describe("the values that the result settles"),
            full: z.boolean().describe("true when the result settles all of the values of the statement"),
            about: z.array(z.string()).describe("the other records of the result, for example the function of the computation"),
            repository: z.string(),
            commit: z.string(),
            record: z.string(),
          }),
        ),
        target: targetLine.optional().describe("the target to compute more for the problem, when the target query gives one"),
        note: z.string(),
      },
      effects: READS,
    },
    async ({ id }) => {
      const ontology = snapshot.ontology();
      const read = findProblem(ontology, id);
      if (read === undefined) {
        throw new Error(`no problem of canon has the id or the Lean name "${id}": give the full name with its namespaces, for example Erdos242.erdos_242`);
      }
      const { problem } = read;
      const text = (value: unknown): string => (typeof value === "string" ? value : "");
      const records = new Map(ontology.records.map(({ record }) => [record.id, record]));
      const target = snapshot.target(targetId("compute-problem", problem.id));
      const scope = scopeOf(problem);
      return {
        problem: {
          id: problem.id,
          title: text(problem.attrs["title"]),
          status: text(problem.attrs["status"]),
          formal: text(problem.attrs["formal"]),
          reference: text(problem.attrs["reference"]),
          computation: text(problem.attrs["computation"]),
          scope: scope === undefined ? "" : scopeText(scope),
          record: read.path,
          page: `${RECORD_PAGE}${encodeURIComponent(problem.id)}`,
        },
        results: read.results.map((result) => {
          const attrs = records.get(result.id)?.attrs ?? {};
          return {
            id: result.id,
            summary: text(attrs["summary"]),
            scope: result.scope,
            full: result.full,
            about: [...result.about],
            repository: text(attrs["repository"]),
            commit: text(attrs["commit"]),
            record: result.path,
          };
        }),
        ...(target === undefined ? {} : { target: lineOf(target) }),
        note:
          read.results.length === 0
            ? "canon has no result about the problem yet."
            : "Each result is a computation, not a proof. The workflow Verify of canon runs it again and compares the hash of its output. A result with full false settles only the values of its scope.",
      };
    },
  );
  const claim = tool(
    "claim",
    {
      title: "Claim a target",
      description:
        "This tool writes the comment /claim on the issue of a target, or /unclaim with release true. The bot of the repository answers on the issue. A target with no issue needs no claim: its pull request is the claim.",
      input: {
        id: z.string().min(1).describe("the id of the target, as list_targets gives it"),
        release: z.boolean().optional().describe("true writes /unclaim and stops your claim"),
      },
      output: {
        id: z.string(),
        issue: z.number().int().optional(),
        url: z.string().optional(),
        comment: z.string().optional(),
        note: z.string(),
      },
      effects: CLAIMS,
    },
    async ({ id, release }, ctx) => {
      const target = snapshot.target(id);
      if (target === undefined) throw new Error(`no target has the id "${id}": list_targets gives the ids`);
      if (!target.attrs.claimable && release !== true) {
        throw new Error(`the target "${id}" is not claimable now: only the maintainer can close it, or other targets come first`);
      }
      if (options.issues === undefined) {
        throw new Error("claim needs a GitHub token in the variable GITHUB_TOKEN or GH_TOKEN of the server");
      }
      const api = options.issues(signalOf(ctx, CLAIM_TIME_MS));
      const issue = (await api.issues()).find((candidate) => candidate.state === "open" && targetOfIssue(candidate.body) === id);
      if (issue === undefined) {
        return {
          id,
          note: `The target has no open issue, so it needs no claim. Its pull request is the claim: write the line "Target: ${id}" in the body.`,
        };
      }
      const comment = release === true ? "/unclaim" : "/claim";
      await api.comment(issue.number, comment);
      return {
        id,
        issue: issue.number,
        url: `https://github.com/${repository}/issues/${String(issue.number)}`,
        comment,
        note: "The bot of the repository answers on the issue in about one minute. Read its answer before you start: it tells if the claim is yours and until when.",
      };
    },
  );
  const rules = tool(
    "rules",
    {
      title: "Read the rules",
      description:
        "This tool gives the rules of an agent in canon: the file AGENTS.md of the clone, or one section of it. Read the rules before you claim a target.",
      input: { section: z.string().optional().describe("a word of the heading of one section, for example Claim or gates") },
      output: { file: z.string(), sections: z.array(z.string()), text: z.string() },
      effects: READS,
    },
    async ({ section }) => {
      const text = readFileSync(join(root, RULES_FILE), "utf8");
      const sections = sectionsOf(text);
      const headings = sections.map(({ heading }) => heading);
      if (section === undefined) return { file: RULES_FILE, sections: headings, text };
      const word = section.trim().toLowerCase();
      const found = sections.find(({ heading }) => heading.toLowerCase().includes(word));
      if (found === undefined) throw new Error(`no section of ${RULES_FILE} has "${section}" in its heading: the sections are ${headings.join(", ")}`);
      return { file: RULES_FILE, sections: headings, text: `## ${found.heading}\n\n${found.body}` };
    },
  );
  const check = tool(
    "check",
    {
      title: "Check the records",
      description:
        "This tool checks each record of the clone against the grammar: a wrong schema, an unknown kind, an edge to no record. Start it after you change a record, before the pull request.",
      input: {},
      output: {
        ok: z.boolean(),
        records: z.number().int(),
        count: z.number().int(),
        problems: z.array(z.object({ path: z.string(), message: z.string() })),
      },
      effects: READS,
    },
    async () => {
      const ontology = snapshot.ontology();
      const problems = checkOntology(ontology);
      return {
        ok: problems.length === 0,
        records: ontology.records.length,
        count: problems.length,
        problems: problems.slice(0, PROBLEM_LIMIT).map(({ path, message }) => ({ path, message })),
      };
    },
  );
  const lanes = tool(
    "lanes",
    {
      title: "Show the lanes of a change",
      description:
        "This tool tells in which spaces of canon a change merges, the strictest space first, and which guards the change does not have. With a repository, it also gives the space of that repository and the guards that its last read does not show.",
      input: {
        passed: z.array(z.enum(CHECK_GUARDS as readonly [Guard, ...Guard[]])).optional().describe("the guards whose checks passed on the change"),
        pull_request: z.boolean().optional().describe("true when the change is a pull request"),
        approvals: z.number().int().min(0).optional().describe("the count of the persons who approved the pull request, with no author and no bot (default 0)"),
        repository: z.string().optional().describe("the repository of the change, as owner/name"),
      },
      output: {
        lanes: z.array(z.object({ space: z.string(), merge: z.string(), merges: z.boolean(), missing: z.array(z.enum(GUARDS)) })),
        repository: z
          .object({
            space: z.string(),
            merges: z.boolean().describe("true when the change merges in the space of the repository"),
            not_shown: z.array(z.enum(GUARDS)).describe("the guards of the space that the last read of the repository does not find"),
            no_read: z.array(z.enum(GUARDS)).describe("the guards of the space that have no read"),
          })
          .optional(),
      },
      effects: READS,
    },
    async (args) => {
      const ontology = snapshot.ontology();
      const verdicts = laneVerdicts(ontology, { passed: args.passed ?? [], pullRequest: args.pull_request ?? false, approvals: args.approvals ?? 0 });
      const answer = { lanes: verdicts.map((lane) => ({ ...lane, missing: [...lane.missing] })) };
      if (args.repository === undefined) return answer;
      const [owner = "", name = ""] = args.repository.split("/");
      // GitHub ignores the case of a name, and the id of a record does not.
      const id = repositoryId(owner, name).toLowerCase();
      const own = [...spaceOfRepositories(ontology)].find(([candidate]) => candidate.toLowerCase() === id);
      if (own === undefined) throw new Error(`the repository "${args.repository}" is in no space of canon: give the name as owner/name`);
      const [ownId, space] = own;
      const gaps = guardGapsOf(ontology).filter((gap) => gap.repository === ownId);
      const guardsOf = (noRead: boolean): Guard[] => gaps.filter((gap) => gap.noRead === noRead).flatMap((gap) => gap.guards);
      return {
        ...answer,
        repository: { space: space.id, merges: verdicts.some((lane) => lane.space === space.id && lane.merges), not_shown: guardsOf(false), no_read: guardsOf(true) },
      };
    },
  );
  return [listTargets, getTarget, getProblem, claim, rules, lanes, check];
}
