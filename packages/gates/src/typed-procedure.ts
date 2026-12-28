// The procedures of the gates with the types of their input and output. A program with an OpenTelemetry SDK gets a span
// and a point of the duration for each call. With no SDK, the telemetry does nothing.
import { type AnyProcedure, createProcedure, type Effects, invokeProcedure, outputValue, tracingInterceptor } from "@procedures/client";
import type { z } from "zod";

/** The effects of each procedure of the gates: it reads files and writes nothing. */
const READS: Effects = { reads: ["filesystem"], writes: [] };

/** A procedure with the types of its input and its output. */
export interface TypedProcedure<I, O> {
  readonly procedure: AnyProcedure;
  /** The schema of the input. */
  readonly input: z.ZodType<I>;
  /** The schema of the output. */
  readonly output: z.ZodType<O>;
}

/** This function makes a procedure of the path `<group>.<name>` that only reads files. */
export function readProcedure<I, O>(group: string, name: string, description: string, input: z.ZodType<I>, output: z.ZodType<O>, run: (args: I) => Promise<O>): TypedProcedure<I, O> {
  const procedure = createProcedure().path([group, name]).input(input).output(output).meta({ title: name, description, effects: READS }).handler(run as never).build() as AnyProcedure;
  return { procedure, input, output };
}

/** This function runs a procedure in the process, with a span and a point of the duration. */
export async function runProcedure<I, O>({ procedure, output }: TypedProcedure<I, O>, input: I): Promise<O> {
  const answer = await invokeProcedure(procedure, input, { interceptors: [tracingInterceptor({ onSpan: () => undefined })] });
  return output.parse(await outputValue(answer));
}
