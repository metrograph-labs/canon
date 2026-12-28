// The count of the rows that each read of the ontology gets at a rung (roadmap C115). A time depends on the computer, and
// a count of rows does not, so this count is the first gate of the read path. The plan of a read is the list of the
// files that it gets. A full scan of the targets shows there as each file of the folder `targets/`.
// - `readsOf` does each read on the index of the targets: open, count, page, one target, search, and a change of a claim.
// - `callsOf` counts the function calls of the target query. A filter of all relations for each record makes them grow
//   with the square of the records.
// - `readProblems` is the gate. The two small rungs run in the tests, and the large ones in the workflow `rungs.yml`.
import { Session } from "node:inspector";
import { type EntityRecord, type LoadedRecord, type Ontology, openTargetIndex, type OpenTargetIndexOptions, searchWords, TARGET_INDEX_CHUNK, targetIndexDrift, type TargetIndexEntry, targetIndexFiles, type TargetIndexStep, type TargetRecord, targetWords } from "@mark1russell7/canon-ontology";
import { factText, growthExponent, type RungLine, targetsOfRung } from "./rungs.ts";

/** The names of the reads, in the order of the table. */
export const READ_OPS = ["open", "count", "page", "last page", "one target", "search", "common search", "change"] as const;

/** The name of a read. */
export type ReadOp = (typeof READ_OPS)[number];

/** The cost of one read, with its plan. */
export interface ReadCost {
  readonly op: ReadOp;
  /** The count of the files that the read gets. For the change, it is the count of the files of the index that change. */
  readonly files: number;
  /** The count of the rows in these files: targets, ids, words or values. */
  readonly rows: number;
  /** The length of these files, in characters. */
  readonly length: number;
  /** The time of the read, in milliseconds. */
  readonly ms: number;
  /** The paths of the files, in the order of the read. */
  readonly plan: readonly string[];
  /** The most files that the read can get. For a search, it comes from the words and the answer of the query. */
  readonly most: number;
}

/** The store of an index: a map in memory, or a folder. */
export interface IndexStore {
  /** This function writes one file. */
  readonly write: (path: string, text: string) => void;
  /** This function gives the text of a file, or undefined. */
  readonly read: (path: string) => string | undefined;
  /** This function gives the path of each file. */
  readonly paths: () => Iterable<string>;
}

/** This function makes a store in memory. */
export function memoryStore(): IndexStore {
  const files = new Map<string, string>();
  return { write: (path, text) => void files.set(path, text), read: (path) => files.get(path), paths: () => files.keys() };
}

/** The count of the targets of one page of a list, as an agent asks for it. */
const PAGE = 20;

/** The queries of the reads of a rung. They come from the targets, so each rung has the same kind of query. */
interface Queries {
  readonly targets: number;
  /** The gap with the most targets. */
  readonly gap: string;
  /** The target in the middle of the list. */
  readonly id: string;
  /** The words of the id of that target. */
  readonly words: string;
  /** The word whose count of targets is nearest to one half of all targets. */
  readonly common: string;
}

/** This function gives the queries of a rung from the targets of an index, one chunk at a time. */
function queriesOf(chunks: Iterable<readonly TargetRecord[]>, total: number): Queries {
  const gaps = new Map<string, number>();
  const words = new Map<string, number>();
  let id = "";
  let number = 0;
  for (const chunk of chunks) {
    for (const target of chunk) {
      gaps.set(target.attrs.gap, (gaps.get(target.attrs.gap) ?? 0) + 1);
      for (const word of targetWords(target)) words.set(word, (words.get(word) ?? 0) + 1);
      if (number === Math.floor(total / 2)) id = target.id;
      number += 1;
    }
  }
  const best = (counts: ReadonlyMap<string, number>, score: (count: number) => number): string => [...counts].sort(([a, x], [b, y]) => score(x) - score(y) || (a < b ? -1 : 1))[0]?.[0] ?? "";
  return { targets: total, gap: best(gaps, (count) => -count), id, words: id, common: best(words, (count) => Math.abs(count - total / 2)) };
}

/** This function gives the record with one changed claim: its attribute `name` has one more word. */
export function changedClaim(record: EntityRecord): EntityRecord {
  return { ...record, attrs: { ...record.attrs, name: `${String(record.attrs["name"] ?? "")} changed` } };
}

/** This function gives the function in the middle of the records. Its name is a word of a target of the kind of the rung. */
export function changedRecord(records: readonly LoadedRecord[]): LoadedRecord | undefined {
  const functions = records.filter(({ record }) => record.kind === "function");
  return functions[Math.floor(functions.length / 2)];
}

/** The options of `readsOf`. */
export interface ReadsOptions {
  /** The store of the index. The default is a map in memory. */
  readonly store?: IndexStore;
  /** The count of the targets of a chunk of the index. */
  readonly chunk?: number;
  /** This function runs the work of one read. The caller can make a span of it. The default only runs the work. */
  readonly around?: (op: ReadOp, work: () => Promise<ReadCost>) => Promise<ReadCost>;
  /** This function opens the index. Tests replace it, to show that the gate finds a full scan. */
  readonly open?: typeof openTargetIndex;
}

/** The reads of one rung. */
export interface RungReads {
  /** The count of the targets. */
  readonly targets: number;
  /** The count of the records of the source. */
  readonly records: number;
  /** The count of the files of the index, and their length in characters. */
  readonly index: { readonly files: number; readonly length: number };
  readonly reads: readonly ReadCost[];
}

/**
 * This function builds the index of an ontology, and does each read of the read path on it. The last read is a change of
 * one claim: the function builds the index again and counts the files that differ.
 */
export async function readsOf(ontology: Ontology, options: ReadsOptions = {}): Promise<RungReads> {
  const { store = memoryStore(), chunk = TARGET_INDEX_CHUNK, around = (_, work) => work(), open = openTargetIndex } = options;
  const size = { files: 0, length: 0 };
  for (const [path, text] of targetIndexFiles(ontology, chunk)) {
    store.write(path, text);
    size.files += 1;
    size.length += text.length;
  }
  const read = (path: string): Promise<string | undefined> => Promise.resolve(store.read(path));
  let steps: TargetIndexStep[] = [];
  const onRead: OpenTargetIndexOptions["onRead"] = (step) => void steps.push(step);
  const reads: ReadCost[] = [];
  const cost = async (op: ReadOp, work: () => Promise<number | undefined>): Promise<void> => {
    reads.push(
      await around(op, async () => {
        steps = [];
        const start = performance.now();
        const most = (await work()) ?? MOST_FILES[op];
        const ms = performance.now() - start;
        return { op, files: steps.length, rows: sum(steps, "rows"), length: sum(steps, "length"), ms, plan: steps.map((step) => step.path), most };
      }),
    );
  };
  const { index } = await openTargetIndex(read);
  const chunks = function* (): Generator<readonly TargetRecord[], void, undefined> {
    for (const path of Object.keys(index.files)) if (path.startsWith("targets/")) yield JSON.parse(store.read(path) ?? "[]") as readonly TargetRecord[];
  };
  const { targets, gap, id, words, common } = queriesOf(chunks(), index.targets);
  let reader = await open(read, { onRead });
  await cost("open", async () => void (reader = await open(read, { onRead })));
  await cost("count", async () => void (await reader.count({ filters: { gap } })));
  await cost("page", async () => void (await reader.page({ limit: PAGE })));
  await cost("last page", async () => void (await reader.page({ offset: Math.max(0, targets - PAGE), limit: PAGE })));
  await cost("one target", async () => {
    if ((await reader.get(id))?.id !== id) throw new Error(`The index does not give the target ${id}.`);
    return undefined;
  });
  await cost("search", async () => {
    const { total } = await reader.page({ words, limit: PAGE });
    if (total === 0) throw new Error(`The search ${words} gives no target.`);
    return searchWords(words).length + Math.min(PAGE, total);
  });
  await cost("common search", async () => void (await reader.page({ words: common, limit: PAGE })));
  const change = changedRecord(ontology.records);
  if (change !== undefined) {
    reads.push(
      await around("change", () => {
        const start = performance.now();
        const records = ontology.records.map((loaded) => (loaded === change ? { ...loaded, record: changedClaim(loaded.record) } : loaded));
        const plan = changedFiles(store, targetIndexFiles({ ...ontology, records }, chunk));
        const length = plan.reduce((total, path) => total + (store.read(path)?.length ?? 0), 0);
        return Promise.resolve({ op: "change", files: plan.length, rows: 0, length, ms: performance.now() - start, plan, most: MOST_FILES.change });
      }),
    );
  }
  return { targets, records: ontology.records.length, index: size, reads };
}

/** This function gives the paths of the files of a store that differ from a new build. */
function changedFiles(store: IndexStore, built: Iterable<TargetIndexEntry>): readonly string[] {
  const drift = targetIndexDrift({ keys: store.paths, get: store.read }, built);
  return drift.map((line) => line.slice(0, line.indexOf(" ")));
}

/** This function gives the sum of a field of the steps. */
function sum(steps: readonly TargetIndexStep[], name: "rows" | "length"): number {
  return steps.reduce((total, step) => total + step[name], 0);
}

/**
 * This function runs `work` and counts the function calls of its scripts, with the call counts of V8. The count does not
 * depend on the speed of the computer. It changes the coverage mode of the process, so start it in a process of its own.
 */
export function callsOf<T>(work: () => T): { readonly value: T; readonly calls: number } {
  const session = new Session();
  session.connect();
  try {
    session.post("Profiler.enable");
    session.post("Profiler.startPreciseCoverage", { callCount: true, detailed: false });
    const value = work();
    let calls = 0;
    let fault: Error | null = null;
    session.post("Profiler.takePreciseCoverage", (error, answer) => {
      fault = error;
      if (error !== null) return;
      for (const script of answer.result) {
        if (!script.url.startsWith("file:")) continue;
        for (const { ranges } of script.functions) calls += ranges[0]?.count ?? 0;
      }
    });
    if (fault !== null) throw fault;
    return { value, calls };
  } finally {
    session.post("Profiler.stopPreciseCoverage");
    session.disconnect();
  }
}

/**
 * The most files of each read, at each rung. A page gets one chunk or two. One target needs its file of ids and its
 * chunk. A search needs one file for each word, and a chunk for each target of its page at most.
 * `readsOf` adds the count of the words to the limit of a search. A change of one claim changes the first file, some chunks and the files of
 * the words of the name.
 */
export const MOST_FILES: Readonly<Record<ReadOp, number>> = { open: 1, count: 1, page: 1, "last page": 2, "one target": 2, search: PAGE, "common search": 1 + PAGE, change: 16 };

/** The most rows of one file of the index, as a factor of the targets of a chunk. The hash does not fill each file with the same count. */
export const MOST_ROWS = 2;

/**
 * The highest growth of the calls of the target query between two rungs. A sort has a growth of approximately 1.1, and
 * the filter of all relations for each record had more than 1.8.
 */
export const MOST_CALL_GROWTH = 1.15;

/** The counts of one rung. */
export interface RungCount extends RungReads {
  /** The goal count of targets. */
  readonly goal: number;
  /** The count of the function calls of the target query. */
  readonly calls: number;
}

/**
 * This function is the gate of the counts. It gives one line for each absent read and for each read with too many files or
 * rows. Calls that grow faster than `MOST_CALL_GROWTH` also give a line. No rung is also a problem, because the gate
 * then compares nothing.
 */
export function readProblems(rungs: readonly RungCount[], chunk: number = TARGET_INDEX_CHUNK): readonly string[] {
  const problems: string[] = rungs.length < 2 ? [`The gate has ${String(rungs.length)} rungs, and it needs 2.`] : [];
  for (const { targets, reads } of rungs) {
    const at = `at ${targets.toLocaleString("en-US")} targets`;
    for (const op of READ_OPS) {
      const read = reads.find((other) => other.op === op);
      if (read === undefined) {
        problems.push(`${op}: no count ${at}.`);
        continue;
      }
      const files = read.most;
      const plan = `The plan: ${read.plan.slice(0, 3).join(", ")}${read.plan.length > 3 ? " and more" : ""}.`;
      if (read.files > files) problems.push(`${op}: ${String(read.files)} files ${at}. The limit is ${String(files)}. ${plan}`);
      if (read.rows > files * MOST_ROWS * chunk) problems.push(`${op}: ${String(read.rows)} rows ${at}. The limit is ${String(files * MOST_ROWS * chunk)}. ${plan}`);
    }
  }
  return [...problems, ...callProblems(rungs.map(({ records, calls }) => ({ size: records, calls })), "records")];
}

/** This function gives one line for each step between two rungs where the calls grow faster than `MOST_CALL_GROWTH`. */
function callProblems(points: readonly { readonly size: number; readonly calls: number }[], unit: "records" | "targets"): readonly string[] {
  const sorted = [...points].sort((a, b) => a.size - b.size);
  return sorted.slice(1).flatMap((to, index) => {
    const from = sorted[index] ?? to;
    const growth = growthExponent(from.size, from.calls, to.size, to.calls);
    const range = `from ${String(from.size)} to ${String(to.size)} ${unit}`;
    if (growth === undefined) return [`the target query: no growth of its calls ${range}.`];
    return growth > MOST_CALL_GROWTH ? [`the target query: its calls grow with the power ${growth.toFixed(2)} of the ${unit}, ${range}. The limit is ${String(MOST_CALL_GROWTH)}.`] : [];
  });
}

/** This function gives the name of the facts of a read, for example `last-page`. The step `reads` of a rung writes them. */
export function factName(op: ReadOp): string {
  return op.replaceAll(" ", "-");
}

/**
 * This function gives the facts of the reads for the line of a rung. The change has no time, because it is a full build
 * of the index, and the step `index` measures that build.
 */
export function readFacts({ targets, records, reads }: RungReads): Readonly<Record<string, number>> {
  const facts: Record<string, number> = { targets, records };
  for (const { op, files, rows, length, ms, most } of reads) {
    const name = factName(op);
    facts[`${name}Files`] = files;
    facts[`${name}Bytes`] = length;
    if (op === "change") continue;
    if (op === "search") facts["searchMost"] = most;
    facts[`${name}Rows`] = rows;
    facts[`${name}Ms`] = ms;
  }
  return facts;
}

/**
 * This function is the gate of the counts for the lines of the rungs of CI, also for the large rungs. The limits are the
 * limits of `readProblems`, also the limit of the growth of the calls. A change of one record gets the contents of that record only. A rung with no line of the step
 * `reads` gives no problem here, because the table shows its fault.
 */
export function factProblems(lines: readonly RungLine[]): readonly string[] {
  const problems: string[] = [];
  for (const { rung, facts } of lines.filter((line) => line.step === "reads" && line.facts?.["targets"] !== undefined)) {
    const limits = [
      ...READ_OPS.flatMap((op) => {
        const most = op === "search" ? (facts?.["searchMost"] ?? MOST_FILES.search) : MOST_FILES[op];
        const files = [`${factName(op)}Files`, most] as const;
        return op === "change" ? [files] : [files, [`${factName(op)}Rows`, most * MOST_ROWS * TARGET_INDEX_CHUNK] as const];
      }),
      ["claimFiles", 1] as const,
      ["againFiles", 0] as const,
    ];
    for (const [name, limit] of limits) {
      const value = facts?.[name];
      const at = `at ${factText("", targetsOfRung(lines, rung))} targets`;
      if (value === undefined) problems.push(`reads: no ${name} ${at}.`);
      else if (value > limit) problems.push(`reads: ${name} is ${factText("", value)} ${at}. The limit is ${factText("", limit)}.`);
    }
  }
  const calls = new Map(lines.flatMap(({ rung, facts }) => (facts?.["queryCalls"] === undefined ? [] : [[rung, facts["queryCalls"]] as const])));
  return [...new Set([...problems, ...callProblems([...calls].map(([rung, count]) => ({ size: targetsOfRung(lines, rung), calls: count })), "targets")])];
}

/** This function gives the table of the counts in Markdown: the files, the rows and the size of each read at each rung. */
export function readTable(rungs: readonly RungCount[]): string {
  const cell = (read: ReadCost | undefined): string => (read === undefined ? "" : `${factText("", read.files)} files, ${factText("", read.rows)} rows, ${factText("Bytes", read.length)}`);
  const row = (name: string, cells: readonly string[]): string => `| ${[name, ...cells].join(" | ")} |`;
  return [
    row("Read", rungs.map(({ targets }) => `${factText("", targets)} targets`)),
    row("---", rungs.map(() => "---")),
    ...READ_OPS.map((op) => row(op, rungs.map(({ reads }) => cell(reads.find((read) => read.op === op))))),
    row("the index", rungs.map(({ index }) => `${factText("", index.files)} files, ${factText("Bytes", index.length)}`)),
    row("the target query", rungs.map(({ calls, records }) => `${factText("", calls)} calls for ${factText("", records)} records`)),
  ].join("\n");
}

