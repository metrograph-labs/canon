/**
 * The timing run of the home page and its live scene (roadmap C69, C104). The workflow `timing.yml` starts it on the built site.
 *
 * It serves `dist` with gzip and opens the site in Chromium with the throttle of a mid phone. The throttle is 150 ms of
 * latency for each request, 1.6 Mbit/s down and a CPU slowdown of 4. In each round, a new browser context opens the home
 * page. When the page is idle, the kernel imports the 3D code, and the live map comes in over the still (roadmap C104).
 * The run gives two times for each round, from the start of the page:
 *
 * - The first paint: the first contentful paint of the kernel.
 * - The time to the live scene: the first frame of the live map, or the still when the browser has no WebGL 2.
 *
 * It also gives the bytes before the idle import and the bytes after it. Then it shows the orrery with the key O, and gives
 * the time of the main thread for one frame of it, with the same CPU slowdown (roadmap C123). The run writes one JSON line for each round and
 * a table of the medians. It is also a gate (roadmap C80): it ends with 1 when a measure is above its limit. The file
 * `home-timing.json` has the runs that give the limits. The entry `packages/gates/src/timing-main.ts` changes these runs.
 *
 * With a folder of shots, the run also takes shots of the live home page with no throttle. It takes them at 400 and
 * 1280 px, in light and dark, with no panel and with the panel of the first stack. The site check takes its shots 1.5 s after the load, so
 * they can show the still before the live map.
 *
 * The check of site-pages also has a pass for a slow phone, and canon uses it as a gate (roadmap C92). That pass compares two
 * arms and holds the limits of `packages/site/slow-phone.json`. This script stays for the frame of the orrery. On 2027-01-01,
 * the browser of that pass gave 48 ms for one frame, and the browser of this script gave 4 ms for the same commit. The
 * workflow `rungs.yml` also starts this script.
 *
 * Start: `node scripts/map-timing.ts <dist> <rounds> <out.jsonl> [<shots folder>]`, with `PLAYWRIGHT_CORE` the folder of
 * the package `playwright-core`.
 */
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { FRAME_BUDGET_MS, parseRounds, parseRuns, timingFails, timingLimits, timingReport, TIMING_ROUNDS, timingVerdicts } from "@canon/gates";
import { median } from "@mark1russell7/rigor-statistics";
import { createPrinter } from "@mark1russell7/text/print";

/** The throttle of a mid phone: the mobile throttle of Lighthouse. */
const PHONE = { latencyMs: 150, downloadBytesPerSecond: 200_000, uploadBytesPerSecond: 93_750, cpuSlowdown: 4 } as const;

/**
 * The predictions, from before the first measure, in ms. The first paint is the prediction of C69. The time to the live
 * scene has the load of the kernel and approximately 140 kB of 3D code at 1.6 Mbit/s. It also has the parse of the code
 * with the CPU slowdown, and the start of WebGL (C104).
 */
const PREDICTED = { firstPaintMs: 670, openToSceneMs: 3_200 } as const;

/** The file with the runs that give the limits of the gate. */
const LIMITS = new URL("./home-timing.json", import.meta.url);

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
  focus(selector: string): Promise<void>;
  keyboard: { press(key: string): Promise<void> };
  waitForFunction(fn: string, arg?: unknown, options?: { timeout?: number }): Promise<unknown>;
  waitForTimeout(ms: number): Promise<void>;
  evaluate<T>(fn: string): Promise<T>;
  screenshot(options: { path: string }): Promise<unknown>;
  on(event: "console", listener: (message: { type(): string; text(): string }) => void): void;
}
interface Context {
  newPage(): Promise<Page>;
  newCDPSession(page: Page): Promise<Session>;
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

/** The measure of one round, from the page. */
interface Measure {
  readonly firstPaintMs: number;
  readonly openToSceneMs: number;
  readonly mode: string;
  readonly kernelBytes: number;
  readonly sceneBytes: number;
}

/** One round of the run. */
interface Round extends Measure {
  readonly round: number;
  /** The time of the main thread for one frame of the orrery. It is 0 when the page keeps the still. */
  readonly orreryFrameMs: number;
  readonly errors: readonly string[];
}

/** This function serves the folder `root` with gzip for text files. */
function serve(root: string): Promise<Server> {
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
      response.writeHead(200, { "content-type": kind.type, "content-encoding": "gzip", "content-length": body.length, "cache-control": cache });
      response.end(body);
      return;
    }
    response.writeHead(200, { "content-type": kind.type, "content-length": statSync(file).size, "cache-control": cache });
    createReadStream(file).pipe(response);
  });
  return new Promise((done) => server.listen(0, "127.0.0.1", () => done(server)));
}

/** This page expression is true when the live map has its first frame, or when the page keeps the still. */
const SCENE_STARTED = `performance.getEntriesByName("canon-3d-live").length + performance.getEntriesByName("canon-3d-still").length > 0`;

/**
 * This page expression gives the measure of a round. The mark `canon-3d-import` divides the bytes: a file that starts
 * before it is a file of the first screen. The size of a file is its size on the wire, with gzip.
 */
const MEASURE = `(() => {
  const at = (name) => performance.getEntriesByName(name)[0]?.startTime;
  const start = at("canon-3d-import") ?? Number.POSITIVE_INFINITY;
  const files = performance.getEntriesByType("resource");
  const size = (list) => list.reduce((sum, file) => sum + file.encodedBodySize, 0);
  const page = performance.getEntriesByType("navigation")[0];
  return {
    firstPaintMs: Math.round(at("first-contentful-paint") ?? -1),
    openToSceneMs: Math.round(at("canon-3d-live") ?? at("canon-3d-still") ?? -1),
    mode: document.body.dataset.mode ?? "none",
    kernelBytes: (page?.encodedBodySize ?? 0) + size(files.filter((file) => file.startTime < start)),
    sceneBytes: size(files.filter((file) => file.startTime >= start)),
  };
})()`;

/** The frames of the orrery that a round measures, after `WARM_MS`, so the start of the view is not in the measure. */
const FRAMES = 90;
const WARM_MS = 1_000;

/** This page expression is ready after `FRAMES` frames of the browser. */
const WAIT_FRAMES = `new Promise((done) => {
  let left = ${FRAMES};
  const next = () => (left-- > 0 ? requestAnimationFrame(next) : done(true));
  requestAnimationFrame(next);
})`;

/** This function gives the time of all tasks of the main thread of a page up to now, in ms. */
async function taskMs(cdp: Session): Promise<number> {
  const { metrics } = (await cdp.send("Performance.getMetrics")) as { readonly metrics: readonly { readonly name: string; readonly value: number }[] };
  const task = metrics.find(({ name }) => name === "TaskDuration");
  if (task === undefined) throw new Error("The browser gives no TaskDuration, so the frame of the orrery has no measure.");
  return task.value * 1_000;
}

/**
 * This function shows the orrery with the key O and gives the time of the main thread for one frame of it. The orrery
 * moves at each frame, so each frame places each planet and each moon and draws them. The time of the software WebGL of
 * the runner is in a different process, so it is not in this measure.
 */
async function orreryFrame(page: Page, cdp: Session): Promise<number> {
  await page.focus(".kernel .live canvas");
  await page.keyboard.press("o");
  await page.waitForFunction(`document.querySelector(".kernel .live")?.getAttribute("data-view") === "orrery"`, undefined, { timeout: 10_000 });
  await page.waitForTimeout(WARM_MS);
  await cdp.send("Performance.enable");
  const before = await taskMs(cdp);
  await page.evaluate(WAIT_FRAMES);
  return Math.round(((await taskMs(cdp)) - before) * 100 / FRAMES) / 100;
}

/** This function keeps the console errors of a page. */
function errorsOf(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

/** This function makes one round: a new context with the throttle of a mid phone, the home page and its live scene. */
async function round(browser: Browser, origin: string, index: number): Promise<Round> {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const errors = errorsOf(page);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: PHONE.latencyMs,
    downloadThroughput: PHONE.downloadBytesPerSecond,
    uploadThroughput: PHONE.uploadBytesPerSecond,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: PHONE.cpuSlowdown });
  await page.goto(`${origin}/`, { waitUntil: "load" });
  await page.waitForFunction(SCENE_STARTED, undefined, { timeout: 60_000 });
  const measure = await page.evaluate<Measure>(MEASURE);
  const orreryFrameMs = measure.mode === "live" ? await orreryFrame(page, cdp) : 0;
  await context.close();
  return { round: index, ...measure, orreryFrameMs, errors };
}

/**
 * This function takes the shots of the live home page with no throttle, at each width and in each theme. It takes one
 * shot with no panel and one with the panel of the first stack. It gives the console errors of the pages.
 */
async function shots(browser: Browser, origin: string, folder: string): Promise<string[]> {
  mkdirSync(folder, { recursive: true });
  const errors: string[] = [];
  for (const width of [400, 1280]) {
    for (const scheme of ["light", "dark"] as const) {
      const context = await browser.newContext({ viewport: { width, height: width < 640 ? 844 : 800 }, colorScheme: scheme });
      const page = await context.newPage();
      const pageErrors = errorsOf(page);
      await page.goto(`${origin}/`, { waitUntil: "load" });
      await page.waitForFunction(SCENE_STARTED, undefined, { timeout: 60_000 });
      // The fade from the still to the live map takes 600 ms.
      await page.waitForTimeout(900);
      await page.screenshot({ path: join(folder, `home-${width}-${scheme}.png`) });
      if ((await page.evaluate<string | undefined>("document.body.dataset.mode")) === "live") {
        await page.focus(".kernel .live canvas");
        await page.keyboard.press("n");
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(folder, `home-${width}-${scheme}-panel.png`) });
      }
      errors.push(...pageErrors.map((error) => `${width} ${scheme}: ${error}`));
      await context.close();
    }
  }
  return errors;
}

/** This function gives the table of the medians against the predictions, as Markdown. */
function summary(rounds: readonly Round[], browser: string): string {
  const paint = median(rounds.map((r) => r.firstPaintMs));
  const scene = median(rounds.map((r) => r.openToSceneMs));
  const modes = [...new Set(rounds.map((r) => r.mode))].join(", ");
  const errors = rounds.reduce((sum, r) => sum + r.errors.length, 0);
  return [
    `The timing of the home page and its live scene: ${rounds.length} rounds in ${browser}, with the throttle of a mid phone (${PHONE.latencyMs} ms for each request, 1.6 Mbit/s, CPU slowdown ${PHONE.cpuSlowdown}).`,
    "",
    "| Time from the start of the page | Predicted | Median | Each round |",
    "| --- | --- | --- | --- |",
    `| First paint of the kernel | ${PREDICTED.firstPaintMs} ms | ${Math.round(paint)} ms | ${rounds.map((r) => r.firstPaintMs).join(", ")} |`,
    `| The live scene | ${PREDICTED.openToSceneMs} ms | ${Math.round(scene)} ms | ${rounds.map((r) => r.openToSceneMs).join(", ")} |`,
    `| The main thread for one frame of the orrery | ${FRAME_BUDGET_MS} ms or less | ${median(rounds.map((r) => r.orreryFrameMs)).toFixed(1)} ms | ${rounds.map((r) => r.orreryFrameMs.toFixed(1)).join(", ")} |`,
    "",
    `The mode of the scene: ${modes}. The first screen sent ${median(rounds.map((r) => r.kernelBytes))} bytes, and the idle import sent ${median(rounds.map((r) => r.sceneBytes))} bytes (medians, with gzip). Console errors: ${errors}.`,
    "",
    "The predictions are for a real phone, with DNS, TCP and TLS. This run is on one computer, so it has no DNS, TCP or TLS. The CPU slowdown also slows the software WebGL of the runner.",
  ].join("\n");
}

/** This function starts the run from the arguments of the command line. */
async function main(): Promise<void> {
  const [dist = "dist", count = String(TIMING_ROUNDS), out = "map-timing.jsonl", folder] = process.argv.slice(2);
  const rounds = Number(count);
  const core = process.env["PLAYWRIGHT_CORE"];
  if (core === undefined || core === "") throw new Error("Set PLAYWRIGHT_CORE to the folder of the package playwright-core.");
  if (!Number.isInteger(rounds) || rounds < 1) throw new Error(`The count of rounds is a whole number from 1, not ${count}.`);
  const { chromium } = (await import(pathToFileURL(join(core, "index.mjs")).href)) as Playwright;
  const printer = createPrinter({ out: process.stdout, err: process.stderr });
  const server = await serve(dist);
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  // SwiftShader gives WebGL 2 to a runner with no GPU, so the run measures the live map and not only the still.
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  try {
    const results: Round[] = [];
    for (let i = 1; i <= rounds; i += 1) results.push(await round(browser, origin, i));
    const lines = results.map((r) => JSON.stringify(r)).join("\n") + "\n";
    writeFileSync(out, lines);
    printer.line(summary(results, `Chromium ${browser.version()}`));
    const runs = parseRuns(readFileSync(LIMITS, "utf8"), "home-timing.json");
    const verdicts = timingVerdicts(parseRounds(lines, out), timingLimits(runs));
    printer.line(`\n${timingReport(verdicts, runs.length)}`);
    if (timingFails(verdicts)) process.exitCode = 1;
    const errors = [...results.flatMap((r) => r.errors), ...(folder === undefined ? [] : await shots(browser, origin, folder))];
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
