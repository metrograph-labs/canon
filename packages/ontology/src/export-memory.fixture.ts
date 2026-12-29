// The memory gate of the read of the exports. A test starts this program with a small heap, and the files together are much larger.
import { exportFacts } from "./fact-sources.ts";

/** The count of the reports and of the test files. Each file has approximately 1 MB. */
const REPORTS = 96;
const TESTS = 96;

/** This function gives a report with one function and a long comment. Each report is a new text. */
function reportOf(index: number): string {
  const name = `aFunctionWithALongName${String(index)}`;
  return `# The public API of @acme/p${String(index)}\n\n## . (a.d.ts): names\n\n${name}: a.d.ts#${name}\n\n## a.d.ts: declarations\n\n### a.d.ts#${name}\n\ndeclare function ${name}(): void;\n// ${"-".repeat(1_000_000)}\n`;
}

const paths = [...Array.from({ length: TESTS }, (_, index) => `${String(index)}.test.ts`), "other.test.ts", ...Array.from({ length: REPORTS }, (_, index) => `${String(index)}/public-api.txt`)];
let files = 0;
const rows = exportFacts("acme/large", paths, (path) => {
  files++;
  const index = Number.parseInt(path, 10);
  if (path.endsWith("public-api.txt")) return Buffer.from(reportOf(index)).toString("utf8");
  if (Number.isNaN(index)) return "aFunctionWithALongName1();";
  // Each second function has a property test.
  return Buffer.from(`import fc from "fast-check"; aFunctionWithALongName${String(index * 2)}(); // ${"-".repeat(1_000_000)}\n`).toString("utf8");
});
process.stdout.write(JSON.stringify({ files, rows: rows.length }));
