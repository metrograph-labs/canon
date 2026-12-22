// The entry of the commands gate in CI (roadmap C21). It starts each command record of a clone of canon in a container
// with the limits of the record. Docker must have the image before the start. With --out, it writes one line of JSON
// for each command to a file, with the label of --run, the commit of --commit and the time of the start (roadmap C53).
// The line also has the speed of the runner from the compute probe (roadmap C63).
// The limits tool reads these lines. With --limits, the commands of a JSON file start under its memory limits, in MiB by
// the id of a command: the check runs of a lower limit (roadmap C64).
// Usage: node packages/gates/src/commands-main.ts <absolute folder of the clone> <image> [--out <file> --run <label> --commit <sha>] [--limits <file>]
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { isRecord } from "@mark1russell7/optional/read";
import { errorMessage, escapeWorkflowData } from "@mark1russell7/text";
import { createPrinter } from "@mark1russell7/text/print";
import { COMMAND_FOLDER, parseCommandRecord, reportOfCommands, runCommands, withMemoryLimits, type CommandRecord } from "./commands.ts";
import { runLineOf, type RunLabel } from "./limits.ts";
import { measureSpeed, rateText, type ComputerSpeed } from "./speed.ts";

const printer = createPrinter({ out: process.stdout, err: process.stderr });
const USAGE = "Usage: node packages/gates/src/commands-main.ts <absolute folder of the clone> <image> [--out <file> --run <label> --commit <sha>] [--limits <file>]";

/** The options of the command line. */
interface Options {
  readonly root: string;
  readonly image: string;
  /** The file of the lines of the run, with the label of the run and its commit. */
  readonly out?: { readonly file: string; readonly run: string; readonly commit: string };
  /** The JSON file of the memory limits of the run. */
  readonly limits?: string;
}

/** This function reads the arguments of the command line. It gives `undefined` for wrong arguments, or for --out with no --run or --commit. */
function optionsOf(args: string[]): Options | undefined {
  try {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: { out: { type: "string" }, run: { type: "string" }, commit: { type: "string" }, limits: { type: "string" } },
    });
    const [root, image] = positionals;
    if (root === undefined || image === undefined || positionals.length > 2 || !root.startsWith("/")) return undefined;
    const limits = values.limits === undefined ? {} : { limits: values.limits };
    if (values.out === undefined && values.run === undefined && values.commit === undefined) return { root, image, ...limits };
    if (values.out === undefined || values.run === undefined || values.run === "" || values.commit === undefined || values.commit === "") return undefined;
    return { root, image, out: { file: values.out, run: values.run, commit: values.commit }, ...limits };
  } catch {
    return undefined;
  }
}

const options = optionsOf(process.argv.slice(2));
if (options === undefined) {
  printer.error(USAGE);
  process.exit(2);
}
const { root, image, out } = options;

const folder = join(root, COMMAND_FOLDER);
let records: readonly CommandRecord[] = readdirSync(folder)
  .filter((name) => name.endsWith(".json"))
  .sort()
  .map((name) => parseCommandRecord(readFileSync(join(folder, name), "utf8"), `${COMMAND_FOLDER}/${name}`));
if (options.limits !== undefined) {
  try {
    const limits: unknown = JSON.parse(readFileSync(options.limits, "utf8"));
    if (!isRecord(limits)) throw new Error("The file is not an object of memory limits.");
    records = withMemoryLimits(records, limits);
    printer.line(`The memory limits of ${options.limits}: ${JSON.stringify(limits)}.`);
  } catch (error) {
    printer.error(`${options.limits}: ${errorMessage(error)}`);
    process.exit(2);
  }
}

const temp = process.env["RUNNER_TEMP"] ?? tmpdir();
const home = mkdtempSync(join(temp, "canon-home-"));
const tools = mkdtempSync(join(temp, "canon-tools-"));

// The probe comes before the commands, so it does not share the CPUs with them. A failure of the probe is no failure of a
// command: the lines of the run then have no speed.
let speed: ComputerSpeed | undefined;
if (out !== undefined) {
  try {
    speed = await measureSpeed();
    printer.line(`The speed of this runner is ${rateText(speed.opsPerSecond)}, from ${rateText(speed.low)} to ${rateText(speed.high)}.`);
  } catch (error) {
    printer.line(`::warning::${escapeWorkflowData(`The speed probe failed, so the lines have no speed: ${errorMessage(error)}`)}`);
  }
}

const at = new Date().toISOString();
printer.line(`Start ${records.length} commands of ${COMMAND_FOLDER} in containers of ${image}.`);
const verdicts = await runCommands(records, { image, root, home, tools });
const report = reportOfCommands(verdicts);
printer.line(report);
const summary = process.env["GITHUB_STEP_SUMMARY"];
if (summary !== undefined) appendFileSync(summary, `${report}\n`);
if (out !== undefined) {
  const label: RunLabel = { run: out.run, commit: out.commit, at, ...(speed === undefined ? {} : { opsPerSecond: speed.opsPerSecond }) };
  writeFileSync(out.file, verdicts.map((verdict) => `${runLineOf(verdict, label)}\n`).join(""));
}
for (const verdict of verdicts) {
  if (verdict.state !== "failed") continue;
  printer.line(`::group::${escapeWorkflowData(`The output of ${verdict.id}`)}`);
  printer.line(verdict.tail ?? "(no output)");
  printer.line("::endgroup::");
  printer.line(`::error::${escapeWorkflowData(`${verdict.id}: ${verdict.reason ?? "failed"}`)}`);
}
const passed = verdicts.every((verdict) => verdict.state === "passed");
process.exitCode = passed ? 0 : 1;
