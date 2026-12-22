// The entry of the speed probe (roadmap C63). It measures the speed of one thread of this computer. The option
// --smallest of limits-main.ts takes the number, so the time limits come from the smallest computer of a contributor.
// Usage: node packages/gates/src/speed-main.ts
import { createPrinter } from "@mark1russell7/text/print";
import { measureSpeed, rateText } from "./speed.ts";

const printer = createPrinter({ out: process.stdout, err: process.stderr });
const speed = await measureSpeed();
printer.line(`The speed of this computer is ${rateText(speed.opsPerSecond)}, from ${rateText(speed.low)} to ${rateText(speed.high)}.`);
printer.line(`node packages/gates/src/limits-main.ts <folder> --smallest ${Math.round(speed.opsPerSecond)}`);
