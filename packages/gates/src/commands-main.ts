// The entry of the commands gate in CI (roadmap C21). It starts each command record of a clone of canon in a container
// with the limits of the record. Docker must have the image before the start. With --out, it writes one line of JSON
// for each command to a file, with the label of --run (roadmap C53). The limits tool reads these lines.
// Usage: node packages/gates/src/commands-main.ts <absolute folder of the clone> <image> [--out <file> --run <label>]
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { escapeWorkflowData } from "@mark1russell7/text";
import { createPrinter } from "@mark1russell7/text/print";
import { COMMAND_FOLDER, parseCommandRecord, reportOfCommands, runCommands } from "./commands.ts";
import { runLineOf } from "./limits.ts";

const printer = createPrinter({ out: process.stdout, err: process.stderr });
const USAGE = "Usage: node packages/gates/src/commands-main.ts <absolute folder of the clone> <image> [--out <file> --run <label>]";

/** The options of the command line. */
interface Options {
  readonly root: string;
  readonly image: string;
  /** The file of the lines of the run, with the label of the run. */
  readonly out?: { readonly file: string; readonly run: string };
}

/** This function reads the arguments of the command line. It gives `undefined` for wrong arguments, or for --out with no --run. */
function optionsOf(args: string[]): Options | undefined {
  try {
    const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { out: { type: "string" }, run: { type: "string" } } });
    const [root, image] = positionals;
    if (root === undefined || image === undefined || positionals.length > 2 || !root.startsWith("/")) return undefined;
    if (values.out === undefined && values.run === undefined) return { root, image };
    if (values.out === undefined || values.run === undefined || values.run === "") return undefined;
    return { root, image, out: { file: values.out, run: values.run } };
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
const records = readdirSync(folder)
  .filter((name) => name.endsWith(".json"))
  .sort()
  .map((name) => parseCommandRecord(readFileSync(join(folder, name), "utf8"), `${COMMAND_FOLDER}/${name}`));

const temp = process.env["RUNNER_TEMP"] ?? tmpdir();
const home = mkdtempSync(join(temp, "canon-home-"));
const tools = mkdtempSync(join(temp, "canon-tools-"));

printer.line(`Start ${records.length} commands of ${COMMAND_FOLDER} in containers of ${image}.`);
const verdicts = await runCommands(records, { image, root, home, tools });
const report = reportOfCommands(verdicts);
printer.line(report);
const summary = process.env["GITHUB_STEP_SUMMARY"];
if (summary !== undefined) appendFileSync(summary, `${report}\n`);
if (out !== undefined) writeFileSync(out.file, verdicts.map((verdict) => `${runLineOf(verdict, out.run)}\n`).join(""));
for (const verdict of verdicts) {
  if (verdict.state !== "failed") continue;
  printer.line(`::group::${escapeWorkflowData(`The output of ${verdict.id}`)}`);
  printer.line(verdict.tail ?? "(no output)");
  printer.line("::endgroup::");
  printer.line(`::error::${escapeWorkflowData(`${verdict.id}: ${verdict.reason ?? "failed"}`)}`);
}
const passed = verdicts.every((verdict) => verdict.state === "passed");
process.exitCode = passed ? 0 : 1;
