// The entry of the command line `canon`. Start it with `pnpm canon <command>` from the root of the repository.
import { createPrinter } from "@mark1russell7/text/print";
import { runCli } from "./cli.ts";

process.exitCode = runCli(process.argv.slice(2), createPrinter({ out: process.stdout, err: process.stderr }), process.cwd());
