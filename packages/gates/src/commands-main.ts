// The entry of the commands gate in CI (roadmap C21). It starts each command record of a clone of canon in a container
// with the limits of the record. Docker must have the image before the start.
// Usage: node packages/gates/src/commands-main.ts <absolute folder of the clone> <image>
import { appendFileSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { escapeWorkflowData } from "@mark1russell7/text";
import { createPrinter } from "@mark1russell7/text/print";
import { COMMAND_FOLDER, parseCommandRecord, reportOfCommands, runCommands } from "./commands.ts";

const printer = createPrinter({ out: process.stdout, err: process.stderr });
const [root, image] = process.argv.slice(2);
if (root === undefined || image === undefined || !root.startsWith("/")) {
  printer.error("Usage: node packages/gates/src/commands-main.ts <absolute folder of the clone> <image>");
  process.exit(2);
}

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
for (const verdict of verdicts) {
  if (verdict.state !== "failed") continue;
  printer.line(`::group::${escapeWorkflowData(`The output of ${verdict.id}`)}`);
  printer.line(verdict.tail ?? "(no output)");
  printer.line("::endgroup::");
  printer.line(`::error::${escapeWorkflowData(`${verdict.id}: ${verdict.reason ?? "failed"}`)}`);
}
const passed = verdicts.every((verdict) => verdict.state === "passed");
process.exitCode = passed ? 0 : 1;
