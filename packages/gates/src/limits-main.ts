// The entry of the measured limits (roadmap C53). It reads the records of the runs of the commands gate, one line at a
// time, and gives the limit of each command record from 5 or more runs. With --write, it writes each new limit into its
// record file.
// Usage: node packages/gates/src/limits-main.ts <folder of the .jsonl files> [--root <folder of the clone>] [--write]
import { appendFileSync, createReadStream, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { applyPlan, type EntityRecord, isEmptyPlan, type LoadedRecord, planWrite } from "@mark1russell7/canon-ontology";
import { errorMessage } from "@mark1russell7/text";
import { createPrinter } from "@mark1russell7/text/print";
import { COMMAND_FOLDER, parseCommandRecord } from "./commands.ts";
import { addRunLines, limitsOf, reportOfLimits, type RunMeasures, withLimits } from "./limits.ts";

const printer = createPrinter({ out: process.stdout, err: process.stderr });
const USAGE = "Usage: node packages/gates/src/limits-main.ts <folder of the .jsonl files> [--root <folder of the clone>] [--write]";

/** The options of the command line. */
interface Options {
  readonly folder: string;
  readonly root: string;
  readonly write: boolean;
}

/** This function reads the arguments of the command line. It gives `undefined` for an unknown option or a wrong count of folders. */
function optionsOf(args: string[]): Options | undefined {
  try {
    const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { root: { type: "string" }, write: { type: "boolean" } } });
    const [folder] = positionals;
    if (folder === undefined || positionals.length > 1) return undefined;
    return { folder, root: resolve(values.root ?? fileURLToPath(new URL("../../../", import.meta.url))), write: values.write === true };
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
  const loaded: LoadedRecord[] = [];
  const records = readdirSync(commandFolder)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => {
      const path = `${COMMAND_FOLDER}/${name}`;
      const text = readFileSync(join(commandFolder, name), "utf8");
      const record = parseCommandRecord(text, path);
      loaded.push({ path, record: JSON.parse(text) as EntityRecord });
      return record;
    });

  const limits = limitsOf(records, measures);
  const report = reportOfLimits(limits, measures);
  printer.line(report);
  const summary = process.env["GITHUB_STEP_SUMMARY"];
  if (summary !== undefined) appendFileSync(summary, `${report}\n`);

  if (options.write) {
    const byId = new Map(limits.map((limit) => [limit.id, limit]));
    const changed = loaded.flatMap(({ record }) => {
      const limit = byId.get(record.id);
      return limit === undefined || (limit.memory === undefined && limit.time === undefined) ? [] : [withLimits(record, limit)];
    });
    const ids = new Set(changed.map((record) => record.id));
    const plan = planWrite(root, changed, loaded, (record) => ids.has(record.id));
    applyPlan(root, plan);
    printer.line(isEmptyPlan(plan) ? "No record changes." : `The new limits are in ${[...plan.write.keys()].join(", ")}.`);
  }
} catch (error) {
  printer.error(errorMessage(error));
  process.exitCode = 1;
}
