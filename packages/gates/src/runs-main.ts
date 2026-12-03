// The entry of the runs of the contributions (roadmap C19).
// Usage: node packages/gates/src/runs-main.ts read [--pages <n>]
//        node packages/gates/src/runs-main.ts export [--endpoint <url>] [--pages <n>]
// The token of GitHub is in GITHUB_TOKEN. The endpoint of an export is --endpoint or OTEL_EXPORTER_OTLP_ENDPOINT.
import { errorMessage } from "@mark1russell7/text";
import { createPrinter } from "@mark1russell7/text/print";
import { EXPORT_PAGES, exportRuns, readClaims, readRunPages, readRuns, RUNS_REPOSITORY } from "./runs.ts";
import { githubClient, sinkOf } from "./runs-io.ts";

const printer = createPrinter({ out: process.stdout, err: process.stderr });

/** The longest time of one command, in milliseconds. */
const COMMAND_MS = 10 * 60_000;

function flagOf(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index < 0 ? undefined : process.argv[index + 1];
}

function pagesOf(fallback: number): number {
  const text = flagOf("--pages");
  const pages = text === undefined ? fallback : Number(text);
  if (!Number.isInteger(pages) || pages < 1) throw new Error("--pages needs a whole number of 1 or more.");
  return pages;
}

async function main(): Promise<void> {
  const command = process.argv[2];
  const token = process.env["GITHUB_TOKEN"] ?? "";
  if (command !== "read" && command !== "export") throw new Error("Give the command read or export.");
  if (token === "") throw new Error("Set GITHUB_TOKEN: the GraphQL API of GitHub needs a token.");
  const client = githubClient(token, "canon-runs");
  const signal = AbortSignal.timeout(COMMAND_MS);
  if (command === "read") {
    printer.line(JSON.stringify(await readRuns(client, RUNS_REPOSITORY, { signal, pages: pagesOf(2) }), null, 2));
    return;
  }
  const endpoint = flagOf("--endpoint") ?? process.env["OTEL_EXPORTER_OTLP_ENDPOINT"] ?? "";
  if (endpoint === "") throw new Error("Give --endpoint, or set OTEL_EXPORTER_OTLP_ENDPOINT, for example http://127.0.0.1:4328.");
  const claims = await readClaims(client, RUNS_REPOSITORY, signal);
  const count = await exportRuns(RUNS_REPOSITORY, { pages: readRunPages(client, RUNS_REPOSITORY, claims.claims, signal), ...sinkOf(endpoint) }, pagesOf(EXPORT_PAGES));
  printer.line(`The export sent ${String(count.sent)} runs to ${endpoint}. The store had ${String(count.present)} runs, and ${String(count.open)} runs are open.`);
  if (!count.complete) printer.line(`The export read only ${String(count.pages)} pages. Give a larger --pages to read the older runs.`);
  if (!claims.complete) printer.line("The read of the claims stopped before the oldest target issue. An old run can have no claim span.");
}

try {
  await main();
} catch (error) {
  printer.error(`runs: ${errorMessage(error)}`);
  process.exitCode = 1;
}
