// The procedures of the rungs (roadmap C115): the count of the rows of each read, and the shape of the ontology. A program
// with an OpenTelemetry SDK gets a span for each call and for each read, a point of the duration of each call, and a log
// record for each cost and for each problem of the gate. With no SDK, the telemetry does nothing.
import { readOntology, targetsOf } from "@mark1russell7/canon-ontology";
import { diagnostics } from "@mark1russell7/otel-ts/log";
import { runInLinkedSpan } from "@mark1russell7/otel-ts/spans";
import { type AnyProcedure, createProcedure, type Effects, invokeProcedure, outputValue, tracingInterceptor } from "@procedures/client";
import { z } from "zod";
import { callsOf, READ_OPS, readProblems, readsOf, type RungCount } from "./rung-reads.ts";
import { type OntologyShape, shapeOf, shapeProblems } from "./rung-shape.ts";
import { rungOntology, rungParts } from "./rungs.ts";

/** The seed of the copies of each rung. The workflow `rungs.yml` has the same seed. */
export const RUNG_SEED = "rungs-1";

/** The logger of the rungs. A record goes to the SDK of the program, with the trace of its span. */
const log = diagnostics("@canon/gates");

const READS: Effects = { reads: ["filesystem"], writes: [] };
const whole = z.number().int().nonnegative();
const readCost = z.object({ op: z.enum(READ_OPS), files: whole, rows: whole, length: whole, ms: z.number().nonnegative(), plan: z.array(z.string()).readonly(), most: whole });
const rungCount = z.object({ goal: whole, targets: whole, records: whole, calls: whole, index: z.object({ files: whole, length: whole }), reads: z.array(readCost).readonly() });
const kindShape = z.object({ records: whole, attrs: whole, relations: z.record(z.string(), whole), sourced: whole, bytes: whole });

/** A procedure with the types of its input and its output. */
export interface TypedProcedure<I, O> {
  readonly procedure: AnyProcedure;
  /** The schema of the input. */
  readonly input: z.ZodType<I>;
  /** The schema of the output. */
  readonly output: z.ZodType<O>;
}

/** The procedures of the rungs. */
export interface RungProcedures {
  /** This procedure makes rungs in memory, counts the rows of each read, and gives the problems of the gate. */
  readonly count: TypedProcedure<{ readonly root: string; readonly goals: readonly number[]; readonly seed: string }, { readonly rungs: readonly RungCount[]; readonly problems: readonly string[] }>;
  /** This procedure counts the records, the relations and the claims of each kind of the real ontology. */
  readonly shape: TypedProcedure<{ readonly root: string }, { readonly kinds: OntologyShape }>;
}

/** This function makes a procedure of the path `rungs.<name>`. */
function rungProcedure<I, O>(name: string, description: string, input: z.ZodType<I>, output: z.ZodType<O>, run: (args: I) => Promise<O>): TypedProcedure<I, O> {
  const procedure = createProcedure().path(["rungs", name]).input(input).output(output).meta({ title: name, description, effects: READS }).handler(run as never).build() as AnyProcedure;
  return { procedure, input, output };
}

/** This function makes one rung in memory and counts its reads. Each read has a span and a log record. A rung with another shape than its base gives problems. */
async function countRung(root: string, goal: number, seed: string): Promise<{ readonly rung: RungCount; readonly problems: readonly string[] }> {
  const parts = rungParts(readOntology(root, { derivedTargets: false }), goal, seed);
  const ontology = rungOntology(parts, seed);
  // The records of the kind of the rung are no copies, so the shape does not have them
  const extra = new Set(parts.extra.map((record) => record.id));
  const copies = { records: ontology.records.filter(({ record }) => !extra.has(record.id)) };
  const problems = shapeProblems(parts.base, copies, parts.plan.copies, parts.keyedTo).map((problem) => `the shape at the goal ${String(goal)}: ${problem}`);
  const { calls } = callsOf(() => targetsOf(ontology));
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
  count: rungProcedure(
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
  shape: rungProcedure(
    "shape",
    "Counts the records, the relations and the claims of each kind of the real ontology.",
    z.object({ root: z.string() }),
    z.object({ kinds: z.record(z.string(), kindShape) }),
    ({ root }) => Promise.resolve({ kinds: shapeOf(readOntology(root)) }),
  ),
};

/** This function runs a procedure of the rungs in the process, with a span and a point of the duration. */
export async function runProcedure<I, O>({ procedure, output }: TypedProcedure<I, O>, input: I): Promise<O> {
  const answer = await invokeProcedure(procedure, input, { interceptors: [tracingInterceptor({ onSpan: () => undefined })] });
  return output.parse(await outputValue(answer));
}
