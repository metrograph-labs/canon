// The command of the review of a target kind: the CLI face of the procedures kindReviews.draw and kindReviews.verdict.
// - draw: it writes the set, the population and the sample of a new review as JSON.
// - verdict: it writes the table and the verdict of each file. It exits with 1 when a file has a problem.
// Usage: node packages/gates/src/kind-review-main.ts draw <root> --set <id> --seed <text> --size <count> [--grouped]
//        node packages/gates/src/kind-review-main.ts verdict <file> [<file> ...]
import { parseArgs } from "node:util";
import { errorMessage } from "@mark1russell7/text";
import { createPrinter } from "@mark1russell7/text/print";
import { kindReviewProcedures } from "./kind-review-procedures.ts";
import { runProcedure } from "./typed-procedure.ts";

const printer = createPrinter({ out: process.stdout, err: process.stderr });
const USAGE = [
  "Usage: node packages/gates/src/kind-review-main.ts draw <root> --set <id> --seed <text> --size <count> [--grouped]",
  "       node packages/gates/src/kind-review-main.ts verdict <file> [<file> ...]",
].join("\n");

/** This function runs one command. It gives the exit code. */
async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: { set: { type: "string" }, seed: { type: "string" }, size: { type: "string" }, grouped: { type: "boolean" } } });
  const [command, ...paths] = positionals;
  const [root] = paths;
  if (command === "draw" && root !== undefined && values.set !== undefined && values.seed !== undefined) {
    const draw = await runProcedure(kindReviewProcedures.draw, { root, set: values.set, seed: values.seed, size: Number(values.size), grouped: values.grouped === true });
    printer.line(JSON.stringify(draw, undefined, 2));
    return 0;
  }
  if (command !== "verdict" || root === undefined) {
    printer.error(USAGE);
    return 2;
  }
  let code = 0;
  for (const file of paths) {
    const result = await runProcedure(kindReviewProcedures.verdict, { file });
    printer.line(`## ${result.kind}, round ${String(result.round)}\n`);
    printer.line(result.verdict === "planned" ? "The review has a plan and no judgment.\n" : `${result.table}\n`);
    for (const problem of result.problems) printer.error(`${file}: ${problem}`);
    if (result.problems.length > 0) code = 1;
  }
  return code;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  printer.error(errorMessage(error));
  process.exitCode = 1;
}
