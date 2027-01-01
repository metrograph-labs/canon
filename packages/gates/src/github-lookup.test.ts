// The gates send each call of GitHub with the REST client of `@procedures/gh`. On some machines of GitHub, the name of its
// API resolves to a loopback address for a time. These tests hold that the installed client looks the name up again.
// The resolver of the system is false here, and a local server takes the place of GitHub. Thus no test needs a network.
import dns from "node:dns/promises";
import http, { createServer, type Server } from "node:http";
import https, { type RequestOptions } from "node:https";
import { syncBuiltinESMExports } from "node:module";
import type { AddressInfo } from "node:net";
import { startNodeContext } from "@mark1russell7/otel-ts/node/context";
import { captureTelemetry } from "@mark1russell7/rigor-testkit/otel";
import { createRestClient } from "@procedures/gh";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FILES_TIME_MS, FILES_TRIES, readChangedFiles } from "./pr-files.ts";

const HOST = "api.github.com";
const WRONG = "127.0.0.2";
const GOOD = "140.82.112.5";

let server: Server;
/** The answers of the false resolver in turn. The last one stays. */
let answers: readonly string[] = [];
/** The names that the client looked up. */
const lookups: string[] = [];
/** The addresses that the client connected to. */
const connected: string[] = [];
const real = { lookup: dns.lookup, request: https.request };

beforeAll(async () => {
  server = createServer((_request, response) => response.setHeader("content-type", "application/json").end(JSON.stringify([{ filename: "a" }])));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
});

afterAll(() => {
  server.close();
});

beforeEach(() => {
  lookups.length = 0;
  connected.length = 0;
  dns.lookup = ((name: string) => {
    const address = answers[Math.min(lookups.length, answers.length - 1)];
    lookups.push(name);
    return Promise.resolve([{ address, family: 4 }]);
  }) as unknown as typeof dns.lookup;
  // The false connection asks the client for the address, as a socket does, and then it goes to the local server
  https.request = ((options: RequestOptions, answer: (reply: http.IncomingMessage) => void) => {
    options.lookup?.(HOST, { all: true }, (_error, found) => connected.push(...(Array.isArray(found) ? found.map(({ address }) => address) : [found])));
    return http.request({ method: options.method, path: options.path, host: "127.0.0.1", port: (server.address() as AddressInfo).port }, answer);
  }) as unknown as typeof https.request;
  syncBuiltinESMExports();
  // setImmediate stays real: a dynamic import and the local server need turns of the event loop
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"] });
});

afterEach(() => {
  vi.useRealTimers();
  dns.lookup = real.lookup;
  https.request = real.request;
  syncBuiltinESMExports();
});

/** This function reads the files of a pull request as the target gate does, and it moves the false time until the read ends. */
async function read(): Promise<{ readonly end: unknown; readonly ms: number }> {
  const stop = new AbortController();
  const limit = setTimeout(() => {
    stop.abort(new Error("the time of the read is over"));
  }, FILES_TIME_MS);
  const start = performance.now();
  let done = false;
  const reading = readChangedFiles(createRestClient({ token: "no-token" }), "acme/canon", 7, 1, stop.signal)
    .catch((error: unknown) => error)
    .finally(() => {
      done = true;
    });
  let ms = 0;
  while (!done) {
    await new Promise((resolve) => setImmediate(resolve));
    await vi.advanceTimersByTimeAsync(50);
    ms = performance.now() - start;
  }
  clearTimeout(limit);
  return { end: await reading, ms };
}

describe("a wrong first address of the host of GitHub", () => {
  it("gets a new lookup in the same try, a count and no connection to the loopback address", async () => {
    answers = [WRONG, GOOD];
    const capture = captureTelemetry();
    const context = startNodeContext({ serviceName: "canon-github-lookup", meterProvider: () => capture.meterProvider, loggerProvider: () => capture.loggerProvider });
    try {
      expect((await read()).end).toEqual({ ok: true, paths: ["a"] });
      expect(lookups).toEqual([HOST, HOST]);
      expect(connected).toEqual([GOOD]);
      // The client repaired the address, so no try of the gate failed
      expect((await capture.logRecords()).map((record) => record.body)).not.toContain("a try of the list of the files got no answer");
      expect((await capture.metricPoints()).map((point) => point.name)).toContain("http.host.lookups");
    } finally {
      await context.shutdown();
    }
  });

  it("ends with the host, the address and the resolver when no lookup gives a good address", async () => {
    answers = [WRONG];
    const { end, ms } = await read();
    expect(String(end)).toMatch(/the host api\.github\.com of the URL is not allowed: 127\.0\.0\.2 is a loopback address \(the resolver of the operating system, \d+ lookups in \d+ s\)/u);
    expect(connected).toEqual([]);
    // Each try looks the name up more than one time, and all the tries fit in the time of the read
    expect(lookups.length).toBeGreaterThan(FILES_TRIES * 2);
    expect(ms).toBeLessThan(FILES_TIME_MS);
  });
});
