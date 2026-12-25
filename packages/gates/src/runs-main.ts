// The entry of the runs of the contributions (roadmap C19).
// Usage: node packages/gates/src/runs-main.ts read [--pages <n>] [--floor <n>] [--calls <file>]
//        node packages/gates/src/runs-main.ts export [--endpoint <url>] [--pages <n>] [--floor <n>] [--calls <file>]
// The token of GitHub is in GITHUB_TOKEN. The endpoint of an export is --endpoint or OTEL_EXPORTER_OTLP_ENDPOINT.
// The command counts its GraphQL calls under the caller name canon-runs. With --calls or GITHUB_CALLS_FILE, it appends the
// count records to that file. Under the floor of the GraphQL budget (--floor, default 1000), the next call does not start.
import { errorMessage } from "@mark1russell7/text";
import { createPrinter } from "@mark1russell7/text/print";
import { fileCountSink } from "@procedures/gh/conditional-get/node";
import { GRAPHQL_FLOOR } from "@procedures/gh/graphql-meter";
import { EXPORT_PAGES, exportRuns, readClaims, readRunPages, readRuns, RUNS_REPOSITORY } from "./runs.ts";
import { type MeteredClient, meteredGithubClient, sinkOf } from "./runs-io.ts";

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

function floorOf(): number {
  const text = flagOf("--floor");
  const floor = text === undefined ? GRAPHQL_FLOOR : Number(text);
  if (!Number.isInteger(floor) || floor < 0) throw new Error("--floor needs a whole number of 0 or more.");
  return floor;
}

async function main(): Promise<void> {
  const command = process.argv[2];
  const token = process.env["GITHUB_TOKEN"] ?? "";
  if (command !== "read" && command !== "export") throw new Error("Give the command read or export.");
  if (token === "") throw new Error("Set GITHUB_TOKEN: the GraphQL API of GitHub needs a token.");
  const callsFile = flagOf("--calls") ?? process.env["GITHUB_CALLS_FILE"] ?? "";
  const client = meteredGithubClient(token, { by: "canon-runs", floor: floorOf(), ...(callsFile === "" ? {} : { sink: fileCountSink(callsFile) }) });
  try {
    await run(command, client);
  } finally {
    // The count goes out also after a failure or a hold, so the meter sees each call.
    await client.flush();
    const { calls, holds, budget } = client.stats();
    const left = budget === null ? "unknown" : String(budget.remaining);
    const text = `The ${command} made ${String(calls)} GraphQL calls as canon-runs, and the floor held back ${String(holds)}. The GraphQL budget has ${left} calls left.`;
    // The read prints JSON to stdout, so its count line goes to stderr.
    if (command === "read") printer.error(text);
    else printer.line(text);
  }
}

async function run(command: "read" | "export", client: MeteredClient): Promise<void> {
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
