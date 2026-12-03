// The command line of the ontology: check the data, give the targets, and import the map of homes.
import { dirname } from "node:path";
import { HOMES } from "@mark1russell7/conventions";
import { findUp } from "@mark1russell7/files";
import type { Printer } from "@mark1russell7/text/print";
import { checkOntology } from "./check.ts";
import { readHomeFacts } from "./facts.ts";
import { MAP_SOURCE_ID, recordsFromHomes } from "./homes.ts";
import { GRAMMAR_FILE } from "./ids.ts";
import { readOntology } from "./load.ts";
import { targetsOf } from "./targets.ts";
import type { EntityRecord, Ontology } from "./types.ts";
import { applyPlan, isEmptyPlan, planWrite, type WritePlan } from "./write.ts";

/** The help text of the command line. */
export const USAGE: string = `Usage: canon <command> [--root <folder>]

Commands:
  check              Check the grammar and each record. Exit code 1 when there is a problem.
  targets            Show the targets of the target query, the claimable targets first.
  targets --json     Give the targets as JSON.
  targets --write    Write the targets to ontology/target/.
  targets --check    Exit code 1 when the files of ontology/target/ do not agree with the query.
  import             Read the map of homes and the live facts, and write the records of the map.

The root is the folder of ${GRAMMAR_FILE}: the current folder or a parent of it.`;

/** This function finds the root of the repository: the folder whose `schema` folder has the grammar. */
export function findRoot(from: string): string | undefined {
  const grammar = findUp(GRAMMAR_FILE, from);
  return grammar === null ? undefined : dirname(dirname(grammar));
}

/** This function tells if a record comes from the map of homes. */
function fromMap(record: EntityRecord): boolean {
  return record.id === MAP_SOURCE_ID || (record.envelope?.source_ids ?? []).includes(MAP_SOURCE_ID);
}

/** This function writes the changes of a plan as lines. */
function showPlan(printer: Printer, plan: WritePlan): void {
  for (const path of plan.write.keys()) printer.line(`write ${path}`);
  for (const path of plan.remove) printer.line(`remove ${path}`);
}

/** This function writes the problems of the check. It gives the exit code: 0 with no problem, else 1. */
function check(printer: Printer, ontology: Ontology): number {
  const problems = checkOntology(ontology);
  for (const problem of problems) printer.status("fail", `${problem.path}: ${problem.message}`);
  if (problems.length > 0) return 1;
  printer.status("ok", `${String(ontology.records.length)} records agree with the grammar.`);
  return 0;
}

/** This function runs the command `targets`. It gives the exit code. */
function targets(printer: Printer, root: string, ontology: Ontology, flags: ReadonlySet<string>): number {
  const list = targetsOf(ontology);
  if (flags.has("--json")) {
    printer.json(list);
    return 0;
  }
  if (flags.has("--write") || flags.has("--check")) {
    const plan = planWrite(root, list, ontology.records, (record) => record.kind === "target");
    if (flags.has("--write")) {
      applyPlan(root, plan);
      showPlan(printer, plan);
      printer.status("ok", `${String(list.length)} targets.`);
      return 0;
    }
    if (isEmptyPlan(plan)) {
      printer.status("ok", `The ${String(list.length)} files of ontology/target/ agree with the target query.`);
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

/** This function runs the command `import`. It gives the exit code. */
function importHomes(printer: Printer, root: string, ontology: Ontology): number {
  const result = recordsFromHomes(HOMES, readHomeFacts(HOMES));
  const plan = planWrite(root, result.records, ontology.records, fromMap);
  applyPlan(root, plan);
  showPlan(printer, plan);
  for (const text of result.skipped) printer.warn(text);
  printer.status("ok", `${String(result.records.length)} records of the map of homes.`);
  return 0;
}

/**
 * This function runs the command line with the arguments `args`, and gives the exit code. It writes only to `printer`.
 * The folder `cwd` is the start of the search for the root.
 */
export function runCli(args: readonly string[], printer: Printer, cwd: string): number {
  const rootIndex = args.indexOf("--root");
  const rootArg = rootIndex < 0 ? undefined : args[rootIndex + 1];
  const rest = rootIndex < 0 ? args : [...args.slice(0, rootIndex), ...args.slice(rootIndex + 2)];
  const [command, ...flagList] = rest;
  const flags = new Set(flagList);
  if (command === undefined || command === "--help" || command === "help") {
    printer.line(USAGE);
    return command === undefined ? 2 : 0;
  }
  const root = rootArg ?? findRoot(cwd);
  if (root === undefined) {
    printer.status("fail", `No ${GRAMMAR_FILE} in ${cwd} or a parent folder. Give --root <folder>.`);
    return 2;
  }
  try {
    const ontology = readOntology(root);
    if (command === "check") return check(printer, ontology);
    if (command === "targets") return targets(printer, root, ontology, flags);
    if (command === "import") return importHomes(printer, root, ontology);
  } catch (error) {
    printer.error(error);
    return 1;
  }
  printer.status("fail", `The command ${command} is not a command of canon.`);
  printer.line(USAGE);
  return 2;
}
