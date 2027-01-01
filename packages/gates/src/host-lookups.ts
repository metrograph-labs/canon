// The count of the new lookups of a host. The client of GitHub looks a host up again after a loopback address, and it counts
// each lookup in the metric `http.host.lookups`. A gate in CI sends no telemetry. Thus the gate reads its own count at the end
// and writes it as a notice of its check run. A tool can read the notices of all runs with the API of GitHub.
import { startNodeContext } from "@mark1russell7/otel-ts/node/context";
import { collectReadings, type MetricReading, PullMetricReader } from "@mark1russell7/otel-ts/pull";
import { MeterProvider } from "@opentelemetry/sdk-metrics";

/** The metric of `@procedures/http` that counts the lookups after a loopback address. */
export const HOST_LOOKUPS = "http.host.lookups";

/** The title of the notice. */
export const HOST_LOOKUPS_TITLE = "New lookups of a host";

/** This function gives the command of the notice from the readings of a process, or `undefined` when no host got a new lookup. */
export function hostLookupsCommand(readings: readonly MetricReading[]): string | undefined {
  const counts = readings.filter(({ series }) => series.startsWith(`${HOST_LOOKUPS}{`)).map(({ series, value }) => `${/="([a-z]+)"\}$/u.exec(series)?.[1] ?? "other"} ${String(value)}`);
  if (counts.length === 0) return undefined;
  return `::notice title=${HOST_LOOKUPS_TITLE}::The name of a host resolved to a loopback address. The lookups by their outcome: ${counts.join(", ")}.`;
}

/** The count of the lookups of a process. */
export interface HostLookupsCount {
  /** This method gives the command of the notice, or `undefined` when no host got a new lookup. */
  readonly command: () => Promise<string | undefined>;
}

/** This function starts the count for the process. Start it before the first request, and one time only. */
export function countHostLookups(serviceName: string): HostLookupsCount {
  const reader = new PullMetricReader();
  const provider = new MeterProvider({ readers: [reader] });
  startNodeContext({ serviceName, meterProvider: () => provider });
  return { command: async () => hostLookupsCommand((await collectReadings(reader, Date.now())).readings) };
}
