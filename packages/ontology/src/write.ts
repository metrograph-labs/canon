// The write of records to their files, and the drift between the files and the records that a program makes.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathOfId } from "./ids.ts";
import type { EntityRecord, LoadedRecord } from "./types.ts";

/** This function gives the text of the file of a record: JSON with two spaces and a last line end. */
export function recordText(record: EntityRecord): string {
  return `${JSON.stringify(record, null, 2)}\n`;
}

/** The changes of the files that make the files agree with a set of records. */
export interface WritePlan {
  /** The text of each file to write, by its path relative to the root. */
  readonly write: ReadonlyMap<string, string>;
  /** The files to remove: each file that a program made before, with no record in the new set. */
  readonly remove: readonly string[];
  /** The files that the plan does not write, because a person wrote their record. The program does not own them. */
  readonly keep: readonly string[];
}

/**
 * This function plans the changes that make the files agree with the records `records`. The program that made the
 * records owns each existing record for which `owns` is true. A file of such a record with no new record is removed.
 * The plan writes only the files whose text changes. It does not write over a record that the program does not own.
 * `owned` has the path of each file of the program that `existing` does not have, because the read left its record out.
 */
export function planWrite(root: string, records: readonly EntityRecord[], existing: readonly LoadedRecord[], owns: (record: EntityRecord) => boolean, owned: readonly string[] = []): WritePlan {
  const write = new Map<string, string>();
  const others = new Set(existing.filter(({ record }) => !owns(record)).map(({ path }) => path));
  const keep: string[] = [];
  for (const record of records) {
    const path = pathOfId(record.id);
    if (others.has(path)) {
      keep.push(path);
      continue;
    }
    const text = recordText(record);
    let old: string | undefined;
    try {
      old = readFileSync(join(root, path), "utf8");
    } catch {
      old = undefined;
    }
    if (old?.replace(/\r\n/g, "\n") !== text) write.set(path, text);
  }
  const kept = new Set(records.map((record) => pathOfId(record.id)));
  const remove = [...owned, ...existing.filter(({ record }) => owns(record)).map(({ path }) => path)].filter((path) => !kept.has(path));
  return { write, remove, keep };
}

/** This function tells if a plan changes no file. */
export function isEmptyPlan(plan: WritePlan): boolean {
  return plan.write.size === 0 && plan.remove.length === 0;
}

/** This function applies a plan: it writes each file, with its folder, and removes each file of `remove`. */
export function applyPlan(root: string, plan: WritePlan): void {
  for (const [path, text] of plan.write) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  for (const path of plan.remove) rmSync(join(root, path));
}
