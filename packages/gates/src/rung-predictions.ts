// The predictions of the counts of each rung (roadmap C115). The file `packages/gates/data/rung-predictions.json` has them,
// from before the first run. The score tells which predictions hold, and a prediction that is wrong stays in the file.
import { READ_OPS, type ReadOp, type RungCount } from "./rung-reads.ts";
import { factText } from "./rungs.ts";

/** The prediction of one rung. */
export interface RungPrediction {
  /** The goal count of targets of the rung. */
  readonly goal: number;
  /** The files and the rows of each read. */
  readonly reads: Readonly<Record<ReadOp, { readonly files: number; readonly rows: number }>>;
  /** The count of the function calls of the target query. */
  readonly calls: number;
  /** The time of each read on a runner of CI, in milliseconds. The time of a change is the time until the reader has the new record. */
  readonly ms: Readonly<Record<ReadOp, number>>;
}

/** The predictions of all rungs, with the date of their text. */
export interface RungPredictions {
  readonly date: string;
  readonly reason: string;
  readonly rungs: readonly RungPrediction[];
}

/** A prediction of a count holds when the count is at most this factor above it or below it. */
export const HOLDS_WITHIN = 1.5;

/** This function tells if a prediction holds. Two counts of 0 agree. */
export function holds(predicted: number, measured: number): boolean {
  if (predicted === 0 || measured === 0) return predicted === measured;
  return Math.max(predicted / measured, measured / predicted) <= HOLDS_WITHIN;
}

/** This function gives the table of the predictions against the counts, one row for each read and rung. */
export function scoreTable(predictions: RungPredictions, rungs: readonly RungCount[]): string {
  let right = 0;
  let all = 0;
  const verdict = (predicted: number, measured: number): string => {
    all += 1;
    if (holds(predicted, measured)) right += 1;
    return holds(predicted, measured) ? "holds" : "wrong";
  };
  const rows = rungs.flatMap((rung) => {
    const prediction = predictions.rungs.find(({ goal }) => goal === rung.goal);
    if (prediction === undefined) return [`| ${factText("", rung.goal)} | no prediction | | | |`];
    const line = (name: string, predicted: number, measured: number): string => `| ${factText("", rung.goal)} | ${name} | ${factText("", predicted)} | ${factText("", measured)} | ${verdict(predicted, measured)} |`;
    return [
      ...READ_OPS.flatMap((op) => {
        const read = rung.reads.find((other) => other.op === op);
        return read === undefined ? [] : [line(`${op}: files`, prediction.reads[op].files, read.files), line(`${op}: rows`, prediction.reads[op].rows, read.rows)];
      }),
      line("calls of the target query", prediction.calls, rung.calls),
    ];
  });
  return ["| Rung | Count | Prediction | Measure | Verdict |", "| --- | --- | --- | --- | --- |", ...rows, "", `${String(right)} of ${String(all)} predictions hold within a factor of ${String(HOLDS_WITHIN)}. The predictions are from ${predictions.date}.`].join("\n");
}
