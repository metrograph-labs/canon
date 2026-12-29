// The procedures of the rungs (roadmap C115): the count of the rows of each read, and the shape of the ontology. A program
// with an OpenTelemetry SDK gets a span for each call and for each read, a point of the duration of each call, and a log
// record for each cost and for each problem of the gate. With no SDK, the telemetry does nothing.
import { readOntology, targetsOf } from "@mark1russell7/canon-ontology";
import { diagnostics } from "@mark1russell7/otel-ts/log";
import { runInLinkedSpan } from "@mark1russell7/otel-ts/spans";
import { z } from "zod";
import { callsOf, READ_OPS, readProblems, readsOf, type RungCount } from "./rung-reads.ts";
import { type OntologyShape, shapeOf, shapeProblems, targetProblems, targetShapeOf } from "./rung-shape.ts";
import { SITE_FACTOR, siteProblems, type SiteRead, siteRead, type SiteSize } from "./rung-site.ts";
import { rungOntology, rungParts } from "./rungs.ts";
import { readProcedure, type TypedProcedure } from "./typed-procedure.ts";

/** The seed of the copies of each rung. The workflow `rungs.yml` has the same seed. */
export const RUNG_SEED = "rungs-1";

/** The logger of the rungs. A record goes to the SDK of the program, with the trace of its span. */
const log = diagnostics("@canon/gates");

const whole = z.number().int().nonnegative();
const readCost = z.object({ op: z.enum(READ_OPS), files: whole, rows: whole, length: whole, ms: z.number().nonnegative(), plan: z.array(z.string()).readonly(), most: whole });
const rungCount = z.object({ goal: whole, targets: whole, records: whole, calls: whole, index: z.object({ files: whole, length: whole }), reads: z.array(readCost).readonly() });
const proseShape = z.object({ texts: whole, characters: whole, median: whole, p90: whole });
const kindShape = z.object({ records: whole, attrs: whole, relations: z.record(z.string(), whole), sourced: whole, bytes: whole, prose: proseShape });

const siteRange = z.object({ value: z.number(), low: z.number(), high: z.number() });
const siteOutput = z.object({ targets: whole, size: siteRange, limit: z.number(), verdict: z.enum(["within", "above", "cannot decide"]), most: whole });

/** The answer of the gate of the site: the count of targets of today, the prediction, and the problems. */
export interface SiteGate {
  readonly today: number;
  /** The prediction at `SITE_FACTOR` times the targets of today, or no prediction when the sizes give no law. */
  readonly read?: SiteRead | undefined;
  readonly problems: readonly string[];
}

/** The procedures of the rungs. */
export interface RungProcedures {
  /** This procedure makes rungs in memory, counts the rows of each read, and gives the problems of the gate. */
  readonly count: TypedProcedure<{ readonly root: string; readonly goals: readonly number[]; readonly seed: string }, { readonly rungs: readonly RungCount[]; readonly problems: readonly string[] }>;
  /**
   * This procedure counts the records, the relations, the claims and the lengths of the texts of each kind of the real
   * ontology. It gives the same for the targets of each rule.
   */
  readonly shape: TypedProcedure<{ readonly root: string }, { readonly kinds: OntologyShape; readonly targets: OntologyShape }>;
  /**
   * This procedure predicts the size of the site at `SITE_FACTOR` times the targets of the real ontology, and it gives the
   * problems of the gate. The input `limit` is the size that the store holds. With no `limit`, it is the limit of GitHub Pages.
   */
  readonly site: TypedProcedure<{ readonly root: string; readonly sizes: readonly SiteSize[]; readonly limit?: number | undefined }, SiteGate>;
}

/** This function makes one rung in memory and counts its reads. Each read has a span and a log record. A rung with another shape than its base gives problems. */
async function countRung(root: string, goal: number, seed: string): Promise<{ readonly rung: RungCount; readonly problems: readonly string[] }> {
  const parts = rungParts(readOntology(root, { derivedTargets: false }), goal, seed);
  const ontology = rungOntology(parts, seed);
  // The records of the kind of the rung are no copies, so the shape does not have them
  const extra = new Set(parts.extra.map((record) => record.id));
  const copies = { records: ontology.records.filter(({ record }) => !extra.has(record.id)) };
  const { calls, value: targets } = callsOf(() => targetsOf(ontology));
  const problems = [...shapeProblems(parts.base, copies, parts.plan.copies, parts.keyedTo), ...targetProblems(parts.baseTargets, targets)].map((problem) => `the shape at the goal ${String(goal)}: ${problem}`);
  const reads = await readsOf(ontology, {
    around: (op, work) =>
      runInLinkedSpan(`rungs.read ${op}`, [], async () => {
        const cost = await work();
        log.info("read of the target index", { op, goal, files: cost.files, rows: cost.rows, length: cost.length });
        return cost;
      }, { root: false, attributes: { "canon.rung.goal": goal, "canon.rung.read": op } }),
  });
  return { rung: { goal, calls, ...reads }, problems };
}

/** The procedures of the rungs. */
export const rungProcedures: RungProcedures = {
  count: readProcedure(
    "rungs",
    "count",
    "Makes rungs of the ontology in memory, counts the files and the rows of each read, and gives the problems of the gate.",
    z.object({ root: z.string(), goals: z.array(z.number().int().positive()).min(1).readonly(), seed: z.string().min(1) }),
    z.object({ rungs: z.array(rungCount).readonly(), problems: z.array(z.string()).readonly() }),
    async ({ root, goals, seed }) => {
      const rungs: RungCount[] = [];
      const shape: string[] = [];
      for (const goal of goals) {
        const counted = await countRung(root, goal, seed);
        rungs.push(counted.rung);
        shape.push(...counted.problems);
      }
      const problems = [...shape, ...readProblems(rungs)];
      for (const problem of problems) log.error("the gate of the counts fails", new Error(problem));
      return { rungs, problems };
    },
  ),
  shape: readProcedure(
    "rungs",
    "shape",
    "Counts the records, the relations, the claims and the lengths of the texts of each kind of the real ontology, and of the targets of each rule.",
    z.object({ root: z.string() }),
    z.object({ kinds: z.record(z.string(), kindShape), targets: z.record(z.string(), kindShape) }),
    ({ root }) => {
      const ontology = readOntology(root, { derivedTargets: false });
      return Promise.resolve({ kinds: shapeOf(ontology), targets: targetShapeOf(targetsOf(ontology)) });
    },
  ),
  site: readProcedure(
    "rungs",
    "site",
    "Predicts the size of the site at ten times the targets of today from the sizes of some rungs, and gives the problems of the gate of the store.",
    z.object({ root: z.string(), sizes: z.array(z.object({ targets: whole, bytes: z.number().positive() })).readonly(), limit: z.number().positive().optional() }),
    z.object({ today: whole, read: siteOutput.optional(), problems: z.array(z.string()).readonly() }),
    ({ root, sizes, limit }) => {
      const today = targetsOf(readOntology(root, { derivedTargets: false })).length;
      const read = siteRead(sizes, today * SITE_FACTOR, limit);
      const problems = siteProblems(read);
      if (read.tag === "ok") log.info("the predicted size of the site", { today, targets: read.value.targets, bytes: read.value.size.value, high: read.value.size.high, limit: read.value.limit, most: read.value.most });
      for (const problem of problems) log.error("the gate of the site fails", new Error(problem));
      return Promise.resolve({ today, ...(read.tag === "ok" ? { read: read.value } : {}), problems });
    },
  ),
};
