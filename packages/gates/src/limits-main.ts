// The entry of the measures of the commands (roadmap C53). It reads the records of the runs of the commands gate, one
// line at a time, and gives the memory measure of each command record from 5 or more runs. It writes no limit (roadmap
// C64 for the memory, C63 for the time).
// Usage: node packages/gates/src/limits-main.ts <folder of the .jsonl files> [--root <folder of the clone>]
import { appendFileSync, createReadStream, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { errorMessage } from "@mark1russell7/text";
import { createPrinter } from "@mark1russell7/text/print";
import { COMMAND_FOLDER, parseCommandRecord } from "./commands.ts";
import { addRunLines, limitsOf, reportOfLimits, type RunMeasures } from "./limits.ts";

const printer = createPrinter({ out: process.stdout, err: process.stderr });
const USAGE = "Usage: node packages/gates/src/limits-main.ts <folder of the .jsonl files> [--root <folder of the clone>]";

/** The options of the command line. */
interface Options {
  readonly folder: string;
  readonly root: string;
}

/** This function reads the arguments of the command line. It gives `undefined` for an unknown option or a wrong count of folders. */
function optionsOf(args: string[]): Options | undefined {
  try {
    const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { root: { type: "string" } } });
    const [folder] = positionals;
    if (folder === undefined || positionals.length > 1) return undefined;
    return { folder, root: resolve(values.root ?? fileURLToPath(new URL("../../../", import.meta.url))) };
  } catch {
    return undefined;
  }
}

const options = optionsOf(process.argv.slice(2));
if (options === undefined) {
  printer.error(USAGE);
  process.exit(2);
}
const { folder, root } = options;

try {
  const measures: RunMeasures = new Map();
  const files = readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".jsonl"))
    .sort();
  if (files.length === 0) throw new Error(`The folder ${folder} has no .jsonl file.`);
  for (const name of files) {
    const lines = createInterface({ input: createReadStream(join(folder, name)), crlfDelay: Infinity });
    await addRunLines(measures, lines, name);
  }

  const commandFolder = join(root, COMMAND_FOLDER);
  const records = readdirSync(commandFolder)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => parseCommandRecord(readFileSync(join(commandFolder, name), "utf8"), `${COMMAND_FOLDER}/${name}`));

  const limits = limitsOf(records, measures);
  const report = reportOfLimits(limits, measures);
  printer.line(report);
  const summary = process.env["GITHUB_STEP_SUMMARY"];
  if (summary !== undefined) appendFileSync(summary, `${report}\n`);
} catch (error) {
  printer.error(errorMessage(error));
  process.exitCode = 1;
}
