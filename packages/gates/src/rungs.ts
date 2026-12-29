// The rungs of the ontology (roadmap C115). Seeded copies of the real records make an ontology of each size. The
// table gives the measures of the read path at each size: the time and the memory peak of each step, and the sizes.
import { cutFactSet, type EntityRecord, type Grammar, type LoadedRecord, type Ontology, pathOfId, programHashOf, type TargetRecord, targetsOf, trialRecord } from "@mark1russell7/canon-ontology";
import { random, type Random } from "@mark1russell7/rigor-generators";
import { median } from "@mark1russell7/rigor-statistics";

/** The format of a line of a rung. */
export const RUNG_FORMAT = "canon-rung/1";

/**
 * The kinds that stay one copy: the areas, the sources, the commands, the counts, the target kinds, the proposals and the
 * fact sets. A program writes the rows of a fact set with their hash, so a copy with other words is not correct.
 * A copy repeats each record of the other kinds, and the target query then gives the targets of each copy.
 */
export const FIXED_KINDS: readonly string[] = ["area", "source", "command", "count", "closed", "target-kind", "proposal", "fact-set"];

/**
 * The most rows of a fact set in a rung. The rows of the real sets give thousands of targets, so with all of them the
 * smallest rung is larger than its goal. Then two rungs have the same size, and no cost has a law.
 */
export const RUNG_ROWS = 40;

/** This function gives the base of each rung: the ontology with the first rows of each fact set. */
export function rungBase(ontology: Ontology): Ontology {
  return { ...ontology, records: ontology.records.map((loaded) => ({ ...loaded, record: cutFactSet(loaded.record, RUNG_ROWS) })) };
}

/** A text of this length or more, with a space, is prose. A copy changes it into other words of the records. */
export const PROSE_LENGTH = 30;

const SHA = /^[0-9a-f]{40}$/;
const HEX = "0123456789abcdef";

/** This function gives the id of the record `id` in the copy `copy`: the id with the suffix `-c<copy>`. */
export function copyId(id: string, copy: number): string {
  return `${id}-c${String(copy)}`;
}

/** This function tells if a copy repeats the record: a record of a kind that is not fixed, and that is not derived. */
export function isRepeated(record: EntityRecord): boolean {
  return !FIXED_KINDS.includes(record.kind) && record.envelope?.derived !== true;
}

/** This function tells if a text is prose: a text with a space, of `PROSE_LENGTH` characters or more, and not a commit. */
export function isProse(text: string): boolean {
  return text.length >= PROSE_LENGTH && text.includes(" ") && !SHA.test(text);
}

/** This function gives each text of prose of the records, in the order of the records. */
export function proseOf(records: readonly EntityRecord[]): readonly string[] {
  const texts: string[] = [];
  const visit = (value: unknown): void => {
    if (typeof value === "string") {
      if (isProse(value)) texts.push(value);
    } else if (Array.isArray(value)) {
      for (const item of value) visit(item);
    } else if (typeof value === "object" && value !== null) {
      for (const item of Object.values(value)) visit(item);
    }
  };
  for (const record of records) {
    visit(record.attrs);
    visit(record.envelope);
  }
  return texts;
}

/** This function gives each word of the prose of the records, in the order of the records. */
export function wordsOf(records: readonly EntityRecord[]): readonly string[] {
  return proseOf(records).flatMap((text) => text.split(/\s+/).filter((word) => word !== ""));
}

/**
 * This function gives other prose for `text`: words of `words` that `r` draws, with the length of `text`. The end cuts the
 * last word. The memory and the disk of a rung follow the lengths of its texts, so a shorter text makes a rung too
 * small. The new text has a space, so it is prose too. No words give `text`.
 */
export function otherProse(text: string, words: readonly string[], r: Random): string {
  if (words.length === 0) return text;
  let out = r.pick(words).slice(0, Math.max(1, text.length - 2));
  while (out.length < text.length) out += ` ${r.pick(words)}`;
  // A cut between the two halves of a character gives a sign that is not valid in a file
  return out.slice(0, text.length).replace(/ $/, ".").toWellFormed();
}

/** This function gives a commit id of 40 hexadecimal digits that `r` draws. */
function commitOf(r: Random): string {
  let text = "";
  for (let i = 0; i < 40; i += 1) text += HEX[r.below(16)] ?? "0";
  return text;
}

/** This function gives the value in one copy: each id of a repeated record gets the copy suffix, and each commit and prose changes. */
function copyValue(value: unknown, ids: ReadonlySet<string>, copy: number, words: readonly string[], r: Random): unknown {
  if (typeof value === "string") {
    if (ids.has(value)) return copyId(value, copy);
    if (SHA.test(value)) return commitOf(r);
    return isProse(value) ? otherProse(value, words, r) : value;
  }
  if (Array.isArray(value)) return value.map((item: unknown) => copyValue(item, ids, copy, words, r));
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copyValue(item, ids, copy, words, r)]));
  }
  return value;
}

/** The attributes that are a key of their record: the check refuses two live records with one value, as two problems with one formal name. */
export const KEY_ATTRS: readonly string[] = ["formal"];

/** This function adds the suffix `_c<copy>` to each text of a key attribute, so each copy has its own key. */
function withUniqueAttrs(attrs: EntityRecord["attrs"], copy: number): EntityRecord["attrs"] {
  if (!KEY_ATTRS.some((name) => typeof attrs[name] === "string")) return attrs;
  return Object.fromEntries(Object.entries(attrs).map(([name, value]) => [name, KEY_ATTRS.includes(name) && typeof value === "string" ? `${value}_c${String(copy)}` : value]));
}

/**
 * This function gives the records of the copies 1 to `copies - 1` of the repeated records, one at a time. The real
 * records are the copy 0. A copy keeps each edge inside the copy, and each edge to a fixed record. An edge of a
 * relation in `keyedTo` to a fixed record is an exception: only the real record keeps it.
 *
 * Each key attribute gets the suffix of its copy. The draws of each copy come from `seed` and the number of the copy. So the copy `k` is the same
 * in each rung.
 */
export function* copyRecords(
  records: readonly EntityRecord[],
  copies: number,
  seed: string,
  keyedTo: ReadonlySet<string> = new Set(),
): Generator<EntityRecord, void, undefined> {
  const repeated = records.filter(isRepeated).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const ids = new Set(repeated.map((record) => record.id));
  const words = wordsOf(repeated);
  const own = repeated.map((record) =>
    record.edges === undefined ? record : { ...record, edges: record.edges.filter((edge) => !keyedTo.has(edge.type) || ids.has(edge.to)) },
  );
  for (let copy = 1; copy < copies; copy += 1) {
    const r = random(`${seed}/${String(copy)}`);
    for (const record of own) {
      const copied = copyValue(record, ids, copy, words, r) as EntityRecord;
      yield { ...copied, id: copyId(record.id, copy), kind: record.kind, attrs: withUniqueAttrs(copied.attrs, copy) };
    }
  }
}

/**
 * This function gives the names of the relations whose key does not hold `from`. Only one record has an edge of
 * such a relation to a given record. The relation `home-of` is one: each area has one home.
 */
export function keyedToRelations(grammar: Pick<Grammar, "relations">): ReadonlySet<string> {
  return new Set(grammar.relations.filter((relation) => relation.key !== undefined && !relation.key.includes("from")).map((relation) => relation.name));
}

/** The id of the target kind of a rung. */
export const RUNG_KIND_ID = "target-kind.rungs.function-test";

/**
 * This function gives the records of the target kind of a rung: the kind and its trial in the state `live`. The kind
 * gives a target at each function, as a kind of property tests does. Each read of the targets evaluates its program at
 * each function. Each target with a home is claimable, so the board and the MCP tools measure the targets of a live kind.
 */
export function rungKindRecords(): readonly EntityRecord[] {
  const ref = (...path: string[]) => ({ tag: "ref", path });
  const lit = (value: unknown) => ({ tag: "lit", value });
  const concat = (...args: unknown[]) => ({ tag: "app", op: "concat", args });
  const program = {
    tag: "rec",
    fields: {
      title: concat(lit("Add a property test of the function "), ref("attrs", "name")),
      home: ref("repository"),
      size: lit("S"),
      acceptance: { tag: "rec", fields: { text: concat(lit("A property test holds the function "), ref("id")), checks: lit(["pnpm test passes."]) } },
      why: lit("A function with no property test can break with no failed check."),
    },
  };
  const kind: EntityRecord = {
    id: RUNG_KIND_ID,
    kind: "target-kind",
    attrs: {
      title: "A property test of each function",
      subject: "function",
      why: "A function with no property test can break with no failed check.",
      proposer: "rungs",
      program: JSON.stringify(program),
    },
  };
  const trial = trialRecord({
    kind: RUNG_KIND_ID,
    programHash: programHashOf(kind),
    started: "2026-12-01",
    state: "live",
    reason: "A rung of the read path measures the targets of a live kind.",
    samples: [],
  });
  return [kind, trial];
}

/** The plan of a rung: the count of copies, and the targets that they give. */
export interface RungPlan {
  /** The count of copies, with the real records as the copy 0. */
  readonly copies: number;
  /** The count of targets that each copy after the copy 0 adds. */
  readonly perCopy: number;
  /** The count of targets of the real records: the copy 0. */
  readonly base: number;
  /** The count of targets that the plan expects: `base + perCopy * (copies - 1)`. */
  readonly expected: number;
}

/** This function gives the plan of a rung of `goal` targets, from the targets of the real records and of one copy. */
export function rungPlan(goal: number, base: number, perCopy: number): RungPlan {
  const copies = perCopy > 0 ? Math.max(1, 1 + Math.round((goal - base) / perCopy)) : 1;
  return { copies, perCopy, base, expected: base + perCopy * (copies - 1) };
}

/**
 * This function gives the count of targets that one copy adds to an ontology. A copy is no home of an area. So the
 * rules of the homes give it no target, and it gives fewer targets than the real records.
 */
export function targetsOfOneCopy(ontology: Ontology, seed: string, keyedTo: ReadonlySet<string>): number {
  const copy = [...copyRecords(ontology.records.map((loaded) => loaded.record), 2, seed, keyedTo)];
  const grown = { ...ontology, records: [...ontology.records, ...loadedOf(copy)] };
  return targetsOf(grown).length - targetsOf(ontology).length;
}

/** The parts of a rung: the changes that make the ontology of the rung from a clone. */
export interface RungParts {
  /** The real records, with the first rows of each fact set. */
  readonly base: Ontology;
  /** The records of the target kind of the rung, or none. */
  readonly extra: readonly EntityRecord[];
  /** The relations that only the real record keeps. */
  readonly keyedTo: ReadonlySet<string>;
  readonly plan: RungPlan;
  /** The targets of the base, with the kind of the rung. The plan reads them, and the gate of the shape compares the rung with them. */
  readonly baseTargets: readonly TargetRecord[];
  /** The count of the targets of the base that a kind gives. */
  readonly kindTargets: number;
}

/** This function gives the parts of the rung of `goal` targets. With no `kind`, the rung has no target kind of its own. */
export function rungParts(whole: Ontology, goal: number, seed: string, kind = true): RungParts {
  const base = rungBase(whole);
  const extra = kind ? rungKindRecords() : [];
  const keyedTo = keyedToRelations(base.grammar);
  const withKind = { ...base, records: [...base.records, ...loadedOf(extra)] };
  const targets = targetsOf(withKind);
  const plan = rungPlan(goal, targets.length, targetsOfOneCopy(withKind, seed, keyedTo));
  return { base, extra, keyedTo, plan, baseTargets: targets, kindTargets: targets.filter((target) => target.id.startsWith("target.kind.")).length };
}

/** This function gives the ontology of a rung in memory: the same records that the command `grow` writes into a clone. */
export function rungOntology({ base, extra, keyedTo, plan }: RungParts, seed: string): Ontology {
  const records = base.records.map((loaded) => loaded.record);
  return { ...base, records: [...base.records, ...loadedOf(extra), ...loadedOf(copyRecords(records, plan.copies, seed, keyedTo))] };
}

/** This function gives each record with the path of its file. */
function loadedOf(records: Iterable<EntityRecord>): LoadedRecord[] {
  return Array.from(records, (record) => ({ path: pathOfId(record.id), record }));
}

/**
 * This function gives the files that a page loads at its start: its scripts, its style sheets and its preloads. Each
 * path is relative to the build folder, with no query. A URL of another host is not in the list.
 */
export function startFiles(html: string, base = "/"): readonly string[] {
  const files = new Set<string>();
  for (const [tag] of html.matchAll(/<(?:script|link)\b[^>]*>/gi)) {
    const url = /\s(?:src|href)=["']?([^"' >]+)/i.exec(tag)?.[1];
    if (url === undefined || /^(?:[a-z][a-z+.-]*:|\/\/)/i.test(url)) continue;
    const rel = /\srel=["']?([^"' >]+)/i.exec(tag)?.[1]?.toLowerCase() ?? "";
    if (/^<link/i.test(tag) && !["stylesheet", "modulepreload", "preload"].includes(rel)) continue;
    const path = url.startsWith(base) ? url.slice(base.length) : url.replace(/^\.?\//, "");
    const file = path.split(/[?#]/)[0] ?? "";
    if (file !== "") files.add(file);
  }
  return [...files].sort();
}

/** One line of a rung: the measure of one round of one step, or the facts of the rung. */
export interface RungLine {
  readonly format: typeof RUNG_FORMAT;
  /** The count of targets that the rung asks for. */
  readonly rung: number;
  readonly step: string;
  /** The round of the step, from 1. A line of facts has the round 0. */
  readonly round: number;
  /** The time of the step from the start of its process to its end, in milliseconds. */
  readonly wallMs?: number;
  /** The memory peak of the process of the step, in MiB. A step of git has no peak. */
  readonly peakMiB?: number;
  /** The exit code of the step. A signal gives `null`. */
  readonly exit?: number | null;
  /** The reason of a fault outside the step, for example the time limit. */
  readonly fault?: string;
  /** The reason that the driver did not start the step, for example no time in the budget of the rung. */
  readonly skipped?: string;
  /** The facts of the step: counts, sizes in bytes and times of its parts. */
  readonly facts?: Readonly<Record<string, number>>;
  /** The seed of the copies. Only the line of the step `grow` has it. */
  readonly seed?: string;
  /** The commit of the real records. Only the line of the step `grow` has it. */
  readonly commit?: string;
  /** The computer of the run. Only the line of the step `grow` has it. */
  readonly env?: Readonly<Record<string, unknown>>;
}

/** This function reads one line of a rung. It gives undefined for an empty line, a line of another format or bad JSON. */
export function rungLineOf(row: string): RungLine | undefined {
  if (row.trim() === "") return undefined;
  let value: unknown;
  try {
    value = JSON.parse(row);
  } catch {
    return undefined;
  }
  if (typeof value !== "object" || value === null) return undefined;
  const line = value as Partial<RungLine>;
  if (line.format !== RUNG_FORMAT || typeof line.rung !== "number" || typeof line.step !== "string" || typeof line.round !== "number") return undefined;
  return line as RungLine;
}

/**
 * This function gives the facts of the page from the rounds of the timing run of the site. The facts are the median
 * of each time and of each size, and the count of the rounds with an error. The browser of the run has WebGL 2, so a
 * round that keeps the still picture is a round with an error. It gives no time to the scene.
 */
export function pageFacts(rounds: readonly unknown[]): Readonly<Record<string, number>> {
  const facts: Record<string, number> = { rounds: rounds.length };
  const noScene = (round: unknown): boolean => {
    const { mode } = round as { mode?: unknown };
    return typeof mode === "string" && mode !== "live";
  };
  for (const name of ["firstPaintMs", "openToSceneMs", "kernelBytes", "sceneBytes"]) {
    const values = rounds.flatMap((round) => {
      if (name === "openToSceneMs" && noScene(round)) return [];
      const value = (round as Record<string, unknown>)[name];
      return typeof value === "number" && Number.isFinite(value) ? [value] : [];
    });
    if (values.length > 0) facts[name] = median(values);
  }
  facts["errorRounds"] = rounds.filter((round) => {
    const errors = (round as { errors?: unknown }).errors;
    return noScene(round) || (Array.isArray(errors) && errors.length > 0);
  }).length;
  return facts;
}

/**
 * This function gives the line of the page of a rung, from the rows of the timing file. A timing run writes its rows
 * after its last round, so a run that stops gives no row. The line then has a fault with `reason`, and the table shows it.
 */
export function pageLine(goal: number, rows: readonly string[], reason = "the timing run gave no round"): RungLine {
  const rounds = rows.filter((row) => row.trim() !== "").map((row): unknown => JSON.parse(row));
  if (rounds.length === 0) return { format: RUNG_FORMAT, rung: goal, step: "page", round: 1, fault: reason };
  return { format: RUNG_FORMAT, rung: goal, step: "page", round: 0, facts: pageFacts(rounds) };
}

/** This function gives a count of bytes in B under 1 KiB, in KiB under 1 MiB, and else in MiB, with one decimal. */
function bytesText(bytes: number): string {
  if (bytes < 1024) return `${String(Math.round(bytes))} B`;
  if (bytes < 2 ** 20) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / 2 ** 20).toFixed(1)} MiB`;
}

/** This function gives the text of a fact by the end of its name: `Bytes` as a size, `Ms` in seconds, and else a count. */
export function factText(name: string, value: number): string {
  if (name.endsWith("Bytes")) return bytesText(value);
  if (name.endsWith("Ms")) return value < 10 ? `${value.toFixed(2)} ms` : `${(value / 1000).toFixed(2)} s`;
  return Math.round(value).toLocaleString("en-US");
}

/**
 * This function gives the growth exponent `b` of `v = a * n^b` from two points, or undefined with no growth of `n`.
 * It is a label of the table, not a fit. The module `rung-laws.ts` fits a law to three rungs or more.
 */
export function growthExponent(n1: number, v1: number, n2: number, v2: number): number | undefined {
  if (!(n1 > 0 && n2 > n1 && v1 > 0 && v2 > 0)) return undefined;
  return Math.log(v2 / v1) / Math.log(n2 / n1);
}

/** This function gives the measured count of targets of a rung: the fact `targets` of its step `sizes`, or else the goal. */
export function targetsOfRung(lines: readonly RungLine[], rung: number): number {
  return lines.find((line) => line.rung === rung && line.step === "sizes")?.facts?.["targets"] ?? rung;
}

/** The facts that the table does not show. The time of the work of a step is near the time of its process. */
const HIDDEN_FACTS: readonly string[] = ["workMs"];

/**
 * This function gives the table of the rungs in Markdown. A row of times has the median time and the largest memory
 * peak of the rounds of a step. A row of facts has the median of the rounds. The last column is the growth exponent
 * from the smallest rung to the largest: 1 is linear, and 2 is quadratic.
 */
export function rungTable(lines: readonly RungLine[]): string {
  const rungs = [...new Set(lines.map((line) => line.rung))].sort((a, b) => a - b);
  if (rungs.length === 0) return "No rung has a line.";
  const counts = rungs.map((rung) => targetsOfRung(lines, rung));
  const head = `| Measure | ${counts.map((count) => `${count.toLocaleString("en-US")} targets`).join(" | ")} | Growth exponent |`;
  const rule = `| --- | ${rungs.map(() => "---").join(" | ")} | --- |`;
  const rows: string[] = [];
  const first = counts[0] ?? 0;
  const last = counts[counts.length - 1] ?? 0;
  const exponentText = (values: readonly (number | undefined)[]): string => {
    const a = values[0];
    const b = values[values.length - 1];
    const exponent = a === undefined || b === undefined ? undefined : growthExponent(first, a, last, b);
    return exponent === undefined ? "" : exponent.toFixed(2);
  };
  const steps = [...new Set(lines.filter((line) => line.round > 0).map((line) => line.step))];
  for (const step of steps) {
    const times = rungs.map((rung) => {
      const rounds = lines.filter((line) => line.rung === rung && line.step === step && line.round > 0);
      const faults = rounds.filter((line) => line.fault !== undefined || (line.exit !== undefined && line.exit !== 0));
      const walls = rounds.flatMap((line) => (line.wallMs === undefined ? [] : [line.wallMs]));
      const peaks = rounds.flatMap((line) => (line.peakMiB === undefined ? [] : [line.peakMiB]));
      return { faults, skipped: rounds.find((line) => line.skipped !== undefined)?.skipped, wall: walls.length === 0 ? undefined : median(walls), peak: peaks.length === 0 ? undefined : Math.max(...peaks) };
    });
    const cells = times.map(({ faults, skipped, wall, peak }) => {
      if (faults.length > 0) return `fault in ${String(faults.length)} rounds: ${faults[0]?.fault ?? `exit ${String(faults[0]?.exit)}`}`;
      if (wall === undefined) return skipped === undefined ? "" : `skipped: ${skipped}`;
      return peak === undefined ? `${(wall / 1000).toFixed(2)} s` : `${(wall / 1000).toFixed(2)} s, ${Math.round(peak).toLocaleString("en-US")} MiB`;
    });
    rows.push(`| ${step} | ${cells.join(" | ")} | ${exponentText(times.map(({ faults, wall }) => (faults.length > 0 ? undefined : wall)))} |`);
  }
  for (const step of [...new Set(lines.map((line) => line.step))]) {
    const ofStep = lines.filter((line) => line.step === step);
    const names = [...new Set(ofStep.flatMap((line) => Object.keys(line.facts ?? {})))].filter((name) => !HIDDEN_FACTS.includes(name));
    for (const name of names) {
      const values = rungs.map((rung) => {
        const found = ofStep.flatMap((line) => {
          const value = line.rung === rung ? line.facts?.[name] : undefined;
          return typeof value === "number" && Number.isFinite(value) ? [value] : [];
        });
        return found.length === 0 ? undefined : median(found);
      });
      rows.push(`| ${step}: ${name} | ${values.map((value) => (value === undefined ? "" : factText(name, value))).join(" | ")} | ${exponentText(values)} |`);
    }
  }
  return [head, rule, ...rows].join("\n");
}
