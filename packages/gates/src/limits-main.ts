// The entry of the limits of the commands (roadmaps C53, C64 and C63). It reads the lines of the runs of the commands
// gate, one line at a time, and gives the memory limit and the time limit of each command record. With --proposals, it
// writes the lower memory limits that wait for their check runs to a JSON file. With --checks, it reads the lines of the
// check runs. With --smallest, the time limits come from the measured speed of the smallest computer, in multiply-adds
// per second, as speed-main.ts gives it. With --write, it writes each new limit to its command record.
// Usage: node packages/gates/src/limits-main.ts <folder of the .jsonl files> [--root <folder>] [--checks <folder>] [--proposals <file>] [--smallest <speed>] [--write]
import { appendFileSync, createReadStream, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { pathOfId } from "@mark1russell7/canon-ontology";
import { errorMessage } from "@mark1russell7/text";
import { createPrinter } from "@mark1russell7/text/print";
import { COMMAND_FOLDER, parseCommandRecord } from "./commands.ts";
import { addRunLines, limitsOf, modelOf, proposalsOf, reportOfLimits, withLimits, writesOf, type RunMeasures } from "./limits.ts";

const printer = createPrinter({ out: process.stdout, err: process.stderr });
const USAGE = "Usage: node packages/gates/src/limits-main.ts <folder of the .jsonl files> [--root <folder>] [--checks <folder>] [--proposals <file>] [--smallest <speed>] [--write]";

/** The options of the command line. */
interface Options {
  readonly folder: string;
  readonly root: string;
  readonly checks?: string;
  readonly proposals?: string;
  /** The measured speed of the smallest computer, in multiply-adds per second. */
  readonly smallest?: number;
  readonly write: boolean;
}

/** This function reads the arguments of the command line. It gives `undefined` for an unknown option or a wrong count of folders. */
function optionsOf(args: string[]): Options | undefined {
  try {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: { root: { type: "string" }, checks: { type: "string" }, proposals: { type: "string" }, smallest: { type: "string" }, write: { type: "boolean" } },
    });
    const [folder] = positionals;
    if (folder === undefined || positionals.length > 1) return undefined;
    return {
      folder,
      root: resolve(values.root ?? fileURLToPath(new URL("../../../", import.meta.url))),
      ...(values.checks === undefined ? {} : { checks: values.checks }),
      ...(values.proposals === undefined ? {} : { proposals: values.proposals }),
      ...(values.smallest === undefined ? {} : { smallest: Number(values.smallest) }),
      write: values.write === true,
    };
  } catch {
    return undefined;
  }
}

/** This function reads each .jsonl file of a folder and its subfolders, in the order of their names, one line at a time. */
async function measuresOf(folder: string): Promise<RunMeasures> {
  const measures: RunMeasures = new Map();
  const files = readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".jsonl"))
    .sort();
  if (files.length === 0) throw new Error(`The folder ${folder} has no .jsonl file.`);
  for (const name of files) {
    const lines = createInterface({ input: createReadStream(join(folder, name)), crlfDelay: Infinity });
    await addRunLines(measures, lines, name);
  }
  return measures;
}

const options = optionsOf(process.argv.slice(2));
if (options === undefined) {
  printer.error(USAGE);
  process.exit(2);
}
const { folder, root } = options;

try {
  const measures = await measuresOf(folder);
  const checks = options.checks === undefined ? undefined : await measuresOf(options.checks);

  const commandFolder = join(root, COMMAND_FOLDER);
  const records = readdirSync(commandFolder)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => parseCommandRecord(readFileSync(join(commandFolder, name), "utf8"), `${COMMAND_FOLDER}/${name}`));

  const model = modelOf(measures, options.smallest);
  const limits = limitsOf(records, measures, { ...(checks === undefined ? {} : { checks }), ...(model === undefined ? {} : { model }) });
  const report = reportOfLimits(limits, measures, model);
  printer.line(report);
  const summary = process.env["GITHUB_STEP_SUMMARY"];
  if (summary !== undefined) appendFileSync(summary, `${report}\n`);

  if (options.proposals !== undefined) {
    const proposals = proposalsOf(limits);
    writeFileSync(options.proposals, `${JSON.stringify(proposals, null, 2)}\n`);
    printer.line(`The file ${options.proposals} has ${Object.keys(proposals).length} lower limits for their check runs.`);
  }
  if (options.write) {
    const writes = writesOf(limits);
    for (const { id, ...write } of writes) {
      const path = join(root, pathOfId(id));
      writeFileSync(path, withLimits(readFileSync(path, "utf8"), write, pathOfId(id)));
    }
    const text = ({ id, memoryMiB, limitSeconds }: (typeof writes)[number]): string =>
      [id, ...(memoryMiB === undefined ? [] : [`${memoryMiB} MiB`]), ...(limitSeconds === undefined ? [] : [`${limitSeconds} s`])].join(" ");
    printer.line(`The tool wrote the limits of ${writes.length} commands: ${writes.map(text).join(", ") || "none"}.`);
  }
} catch (error) {
  printer.error(errorMessage(error));
  process.exitCode = 1;
}
