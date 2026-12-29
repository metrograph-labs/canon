// The command of the review of a target kind: the CLI face of the procedures of the group kindReviews.
// - draw: it writes the set, the population and the sample of a new review as JSON.
// - targets: it writes the count of the targets of a kind and a seeded draw of examples as JSON. It reads the records of <root>.
//   It exits with 1 when the program of the kind fails at a record.
// - verdict: it writes the table and the verdict of each file. It exits with 1 when a file has a problem.
// - range: it settles the range of each row and writes what the program saw. It exits with 1 when a range does not hold.
// Usage: node packages/gates/src/kind-review-main.ts draw <root> --set <id> --seed <text> --size <count> [--grouped]
//        node packages/gates/src/kind-review-main.ts targets <root> --kind <id> --seed <text> --size <count>
//        node packages/gates/src/kind-review-main.ts verdict <file> [<file> ...]
//        node packages/gates/src/kind-review-main.ts range <key> [<key> ...]
import { parseArgs } from "node:util";
import { errorMessage } from "@mark1russell7/text";
import { createPrinter } from "@mark1russell7/text/print";
import { kindReviewProcedures } from "./kind-review-procedures.ts";
import { runProcedure } from "./typed-procedure.ts";

const printer = createPrinter({ out: process.stdout, err: process.stderr });
const USAGE = [
  "Usage: node packages/gates/src/kind-review-main.ts draw <root> --set <id> --seed <text> --size <count> [--grouped]",
  "       node packages/gates/src/kind-review-main.ts targets <root> --kind <id> --seed <text> --size <count>",
  "       node packages/gates/src/kind-review-main.ts verdict <file> [<file> ...]",
  "       node packages/gates/src/kind-review-main.ts range <key> [<key> ...]",
].join("\n");

/** This function runs one command. It gives the exit code. */
async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: { set: { type: "string" }, kind: { type: "string" }, seed: { type: "string" }, size: { type: "string" }, grouped: { type: "boolean" } } });
  const [command, ...paths] = positionals;
  const [root] = paths;
  if (command === "draw" && root !== undefined && values.set !== undefined && values.seed !== undefined) {
    const draw = await runProcedure(kindReviewProcedures.draw, { root, set: values.set, seed: values.seed, size: Number(values.size), grouped: values.grouped === true });
    printer.line(JSON.stringify(draw, undefined, 2));
    return 0;
  }
  if (command === "targets" && root !== undefined && values.kind !== undefined && values.seed !== undefined) {
    const run = await runProcedure(kindReviewProcedures.dryRun, { root, kind: values.kind, seed: values.seed, size: Number(values.size) });
    printer.line(JSON.stringify(run, undefined, 2));
    return run.failed === 0 ? 0 : 1;
  }
  if ((command !== "verdict" && command !== "range") || root === undefined) {
    printer.error(USAGE);
    return 2;
  }
  // A file or a range with an error does not stop the others.
  let code = 0;
  for (const path of paths) {
    try {
      if (!(await (command === "range" ? showRange(path) : showVerdict(path)))) code = 1;
    } catch (error) {
      printer.error(`${path}: ${errorMessage(error)}`);
      code = 1;
    }
  }
  return code;
}

/** This function writes the table and the problems of the file of a review. It tells if the file has no problem. */
async function showVerdict(file: string): Promise<boolean> {
  const result = await runProcedure(kindReviewProcedures.verdict, { file });
  printer.line(`## ${result.kind}, round ${String(result.round)}\n`);
  printer.line(result.verdict === "planned" ? "The review has a plan and no judgment.\n" : `${result.table}\n`);
  for (const problem of result.problems) printer.error(`${file}: ${problem}`);
  return result.problems.length === 0;
}

/** This function writes the check of a range as one line of JSON. It tells if the range holds. */
async function showRange(key: string): Promise<boolean> {
  const check = await runProcedure(kindReviewProcedures.range, { key });
  printer.line(JSON.stringify({ key, ...check }));
  return check.holds;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  printer.error(errorMessage(error));
  process.exitCode = 1;
}
