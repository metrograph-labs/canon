/**
 * The timing run of the kernel and the 3D map (roadmap C69). The workflow `timing.yml` starts it on the built site.
 *
 * It serves `dist` with gzip and opens the site in Chromium with the throttle of a mid phone. The throttle is 150 ms of
 * latency for each request, 1.6 Mbit/s down and a CPU slowdown of 4. In each round, a new browser context opens the kernel and presses
 * the still of the 3D map (roadmap C102). The run gives two times for each round:
 *
 * - The first paint: the first contentful paint of the kernel.
 * - The time to the map: the time from the press to the first frame of the 3D map, or to its still.
 *
 * The run writes one JSON line for each round and a table of the medians. It is a measure, not a gate. A gate needs the
 * limits of 5 runs or more (roadmap C80).
 *
 * This script is a shortcut. The check of site-pages has no throttled timing pass, so canon has its own. This script ends
 * when that check has the pass (roadmap C92).
 *
 * Start: `node scripts/map-timing.ts <dist> <rounds> <out.jsonl>`, with `PLAYWRIGHT_CORE` the folder of the package `playwright-core`.
 */
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { median } from "@mark1russell7/rigor-statistics";
import { createPrinter } from "@mark1russell7/text/print";

/** The throttle of a mid phone: the mobile throttle of Lighthouse. */
const PHONE = { latencyMs: 150, downloadBytesPerSecond: 200_000, uploadBytesPerSecond: 93_750, cpuSlowdown: 4 } as const;

/** The predictions of the C69 increment B, from before the first measure, in ms. */
const PREDICTED = { firstPaintMs: 670, pressToMapMs: 1_300 } as const;

/** The types of each file that the server sends. A text type goes with gzip. */
const TYPES: Readonly<Record<string, { readonly type: string; readonly text: boolean }>> = {
  ".html": { type: "text/html; charset=utf-8", text: true },
  ".js": { type: "text/javascript; charset=utf-8", text: true },
  ".css": { type: "text/css; charset=utf-8", text: true },
  ".svg": { type: "image/svg+xml", text: true },
  ".json": { type: "application/json", text: true },
  ".png": { type: "image/png", text: false },
  ".ico": { type: "image/x-icon", text: false },
  ".webmanifest": { type: "application/manifest+json", text: true },
};

/** The parts of playwright-core that this run uses. */
interface Session {
  send(method: string, params?: Record<string, unknown>): Promise<unknown>;
}
interface Page {
  goto(url: string, options?: { waitUntil?: "load" }): Promise<unknown>;
  click(selector: string): Promise<void>;
  waitForURL(url: RegExp): Promise<void>;
  waitForFunction(fn: string, arg?: unknown, options?: { timeout?: number }): Promise<unknown>;
  evaluate<T>(fn: string): Promise<T>;
  on(event: "console", listener: (message: { type(): string; text(): string }) => void): void;
}
interface Context {
  newPage(): Promise<Page>;
  newCDPSession(page: Page): Promise<Session>;
  addInitScript(script: { content: string }): Promise<void>;
  close(): Promise<void>;
}
interface Browser {
  newContext(options: Record<string, unknown>): Promise<Context>;
  version(): string;
  close(): Promise<void>;
}
interface Playwright {
  chromium: { launch(options: { args: string[] }): Promise<Browser> };
}

/** One round of the run. */
interface Round {
  readonly round: number;
  readonly firstPaintMs: number;
  readonly pressToMapMs: number;
  readonly mode: string;
  readonly kernelBytes: number;
  readonly mapBytes: number;
  readonly errors: readonly string[];
}

/** This function serves the folder `root` with gzip for text files, and counts the bytes that it sends for each path. */
function serve(root: string, sent: Map<string, number>): Promise<Server> {
  const base = resolve(root);
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
    let file = normalize(join(base, path));
    if (file !== base && !file.startsWith(base + sep)) {
      response.writeHead(403).end();
      return;
    }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    if (!existsSync(file)) {
      response.writeHead(404).end();
      return;
    }
    const kind = TYPES[extname(file)] ?? { type: "application/octet-stream", text: false };
    // The built names of the assets have a hash, so the cache keeps them. A page goes to the server each time.
    const cache = path.includes("/assets/") ? "public, max-age=31536000, immutable" : "no-cache";
    if (kind.text) {
      const body = gzipSync(readFileSync(file));
      sent.set(path, (sent.get(path) ?? 0) + body.length);
      response.writeHead(200, { "content-type": kind.type, "content-encoding": "gzip", "content-length": body.length, "cache-control": cache });
      response.end(body);
      return;
    }
    sent.set(path, (sent.get(path) ?? 0) + statSync(file).size);
    response.writeHead(200, { "content-type": kind.type, "content-length": statSync(file).size, "cache-control": cache });
    createReadStream(file).pipe(response);
  });
  return new Promise((done) => server.listen(0, "127.0.0.1", () => done(server)));
}

/** This script goes into each page before its own scripts. It keeps the time of a press of the still. */
const PRESS_CLOCK = `addEventListener("click", (event) => {
  if (event.target instanceof Element && event.target.closest("a.still")) sessionStorage.setItem("press", String(performance.timeOrigin + event.timeStamp));
}, true);`;

/** This function sums the bytes of `sent` and then clears it. */
function take(sent: Map<string, number>): number {
  const sum = [...sent.values()].reduce((a, b) => a + b, 0);
  sent.clear();
  return sum;
}

/** This function makes one round: a new context, the kernel, a press of the still, and the first frame of the map. */
async function round(browser: Browser, origin: string, sent: Map<string, number>, index: number): Promise<Round> {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true });
  await context.addInitScript({ content: PRESS_CLOCK });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: PHONE.latencyMs,
    downloadThroughput: PHONE.downloadBytesPerSecond,
    uploadThroughput: PHONE.uploadBytesPerSecond,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: PHONE.cpuSlowdown });
  sent.clear();
  await page.goto(`${origin}/`, { waitUntil: "load" });
  await page.waitForFunction(`performance.getEntriesByName("first-contentful-paint").length > 0`, undefined, { timeout: 30_000 });
  const firstPaintMs = await page.evaluate<number>(`performance.getEntriesByName("first-contentful-paint")[0].startTime`);
  const kernelBytes = take(sent);
  await page.click("a.still");
  await page.waitForURL(/\/map\/$/);
  await page.waitForFunction(`performance.getEntriesByName("canon-3d-live").length + performance.getEntriesByName("canon-3d-still").length > 0`, undefined, { timeout: 60_000 });
  const result = await page.evaluate<{ ms: number; mode: string }>(`(() => {
    const mark = performance.getEntriesByName("canon-3d-live")[0] ?? performance.getEntriesByName("canon-3d-still")[0];
    return { ms: performance.timeOrigin + mark.startTime - Number(sessionStorage.getItem("press")), mode: document.body.dataset.mode };
  })()`);
  const mapBytes = take(sent);
  await context.close();
  return { round: index, firstPaintMs: Math.round(firstPaintMs), pressToMapMs: Math.round(result.ms), mode: result.mode, kernelBytes, mapBytes, errors };
}

/** This function gives the table of the medians against the predictions, as Markdown. */
function summary(rounds: readonly Round[], browser: string): string {
  const paint = median(rounds.map((r) => r.firstPaintMs));
  const press = median(rounds.map((r) => r.pressToMapMs));
  const modes = [...new Set(rounds.map((r) => r.mode))].join(", ");
  const errors = rounds.reduce((sum, r) => sum + r.errors.length, 0);
  return [
    `The timing of the kernel and the 3D map: ${rounds.length} rounds in ${browser}, with the throttle of a mid phone (${PHONE.latencyMs} ms for each request, 1.6 Mbit/s, CPU slowdown ${PHONE.cpuSlowdown}).`,
    "",
    "| Time | Predicted | Median | Each round |",
    "| --- | --- | --- | --- |",
    `| First paint of the kernel | ${PREDICTED.firstPaintMs} ms | ${Math.round(paint)} ms | ${rounds.map((r) => r.firstPaintMs).join(", ")} |`,
    `| Press to the 3D map | ${PREDICTED.pressToMapMs} ms | ${Math.round(press)} ms | ${rounds.map((r) => r.pressToMapMs).join(", ")} |`,
    "",
    `The mode of the map: ${modes}. The kernel sent ${median(rounds.map((r) => r.kernelBytes))} bytes, and the map sent ${median(rounds.map((r) => r.mapBytes))} bytes (medians, with gzip). Console errors: ${errors}.`,
    "",
    "The predictions are for a real phone, with DNS, TCP and TLS. This run is on one computer, so it has no DNS, TCP or TLS. The CPU slowdown also slows the software WebGL of the runner.",
  ].join("\n");
}

/** This function starts the run from the arguments of the command line. */
async function main(): Promise<void> {
  const [dist = "dist", count = "7", out = "map-timing.jsonl"] = process.argv.slice(2);
  const rounds = Number(count);
  const core = process.env["PLAYWRIGHT_CORE"];
  if (core === undefined || core === "") throw new Error("Set PLAYWRIGHT_CORE to the folder of the package playwright-core.");
  if (!Number.isInteger(rounds) || rounds < 1) throw new Error(`The count of rounds is a whole number from 1, not ${count}.`);
  const { chromium } = (await import(pathToFileURL(join(core, "index.mjs")).href)) as Playwright;
  const printer = createPrinter({ out: process.stdout, err: process.stderr });
  const sent = new Map<string, number>();
  const server = await serve(dist, sent);
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  // SwiftShader gives WebGL 2 to a runner with no GPU, so the run measures the live map and not only the still.
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  try {
    const results: Round[] = [];
    for (let i = 1; i <= rounds; i += 1) results.push(await round(browser, origin, sent, i));
    writeFileSync(out, results.map((r) => JSON.stringify(r)).join("\n") + "\n");
    printer.line(summary(results, `Chromium ${browser.version()}`));
    const errors = results.flatMap((r) => r.errors);
    if (errors.length > 0) {
      printer.error(errors.join("\n"));
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
    server.close();
  }
}

await main();
