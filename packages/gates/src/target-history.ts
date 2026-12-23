// The history of the targets on main (roadmap C75, C116). Each commit that changes ontology/target/ gives one version of
// the targets. The rate of closes and the ledger of the closed targets come from these versions.
import type { PastTarget, TargetRecord, TargetSnapshot } from "@mark1russell7/canon-ontology";
import { booleanOf, recordOf, textOf } from "@mark1russell7/optional/read";
import { runCommand } from "@procedures/shell/command";
import { TARGET_FOLDER } from "./pr-target.ts";

/** This function starts git with arguments and a standard input, and gives its standard output. It throws when git fails. */
export type Git = (args: readonly string[], input?: string) => Promise<string>;

/** The time limit of one start of git, in milliseconds. */
const GIT_TIME_MS = 60_000;

/** The most bytes of the output of one start of git (512 MiB). */
const GIT_BYTES = 512 * 1024 * 1024;

/** This function gives git in the repository of the folder `root`. */
export function gitOf(root: string): Git {
  return async (args, input) => {
    const result = await runCommand("git", { args: ["-C", root, ...args], input, timeout: GIT_TIME_MS, maxOutputBytes: GIT_BYTES, onLimit: "stop" });
    if (!result.success || result.stoppedAtLimit === true) throw new Error(`git ${args[0] ?? ""} failed: ${result.error ?? result.stderr.trim()}`);
    return result.stdout;
  };
}

/**
 * This function reads the contents of the objects `ids` from the output of `git cat-file --batch`. Each object is a line
 * `<id> blob <bytes>`, then the bytes, then a line feed.
 */
export function blobsOf(output: string): Map<string, string> {
  const bytes = Buffer.from(output, "utf8");
  const blobs = new Map<string, string>();
  for (let at = 0; at < bytes.length; ) {
    const line = bytes.indexOf(10, at);
    if (line < 0) break;
    const [id = "", type, size] = bytes.toString("utf8", at, line).split(" ");
    if (type !== "blob") throw new Error(`git gave no content for the object ${id}.`);
    const end = line + 1 + Number(size);
    blobs.set(id, bytes.toString("utf8", line + 1, end));
    at = end + 1;
  }
  return blobs;
}

/** This function gives the id of a claimable target from the text of its file, or undefined for each other text. */
function claimableOf(text: string): string | undefined {
  let record: unknown;
  try {
    record = JSON.parse(text);
  } catch {
    return undefined;
  }
  return booleanOf(recordOf(record, "attrs"), "claimable") === true ? textOf(record, "id") : undefined;
}

/** One version of the target files: its commit, its time in milliseconds since 1970, and the object of each file. */
interface TargetVersion {
  readonly commit: string;
  readonly at: number;
  readonly blobs: readonly string[];
}

/**
 * This function reads each version of the target files on the first-parent line of `ref`, from the oldest, and the text
 * of each object. A shallow clone does not have the old versions, so the function throws for it.
 */
async function readVersions(git: Git, ref: string): Promise<{ readonly versions: readonly TargetVersion[]; readonly texts: ReadonlyMap<string, string> }> {
  if ((await git(["rev-parse", "--is-shallow-repository"])).trim() === "true") throw new Error("This clone is shallow. Start `git fetch --unshallow`, because this program needs each version of the targets.");
  const log = await git(["log", "--reverse", "--first-parent", "--format=%H %ct", ref, "--", TARGET_FOLDER]);
  const versions: TargetVersion[] = [];
  for (const line of log.split("\n").filter((text) => text !== "")) {
    const [commit = "", seconds] = line.split(" ");
    const tree = await git(["ls-tree", "-r", commit, TARGET_FOLDER]);
    versions.push({ commit, at: Number(seconds) * 1000, blobs: tree.split("\n").flatMap((entry) => (entry.endsWith(".json") ? (/ blob ([0-9a-f]+)\t/u.exec(entry)?.[1] ?? []) : [])) });
  }
  const ids = [...new Set(versions.flatMap((version) => version.blobs))];
  const texts = ids.length === 0 ? new Map<string, string>() : blobsOf(await git(["cat-file", "--batch"], `${ids.join("\n")}\n`));
  return { versions, texts };
}

/** This function reads each version of the claimable targets on the first-parent line of `ref`, from the oldest. */
export async function readTargetHistory(git: Git, ref = "HEAD"): Promise<readonly TargetSnapshot[]> {
  const { versions, texts } = await readVersions(git, ref);
  const targets = new Map([...texts].map(([id, text]) => [id, claimableOf(text)]));
  return versions.map(({ at, blobs }) => ({ at, claimable: blobs.flatMap((id) => targets.get(id) ?? []) }));
}

/** This function gives the target record of the text of a file, or `undefined` when a field that the ledger keeps is absent. */
function targetOf(text: string): TargetRecord | undefined {
  let record: unknown;
  try {
    record = JSON.parse(text);
  } catch {
    return undefined;
  }
  const attrs = recordOf(record, "attrs");
  const whole = textOf(record, "id") !== undefined && ["title", "gap", "home", "size"].every((name) => textOf(attrs, name) !== undefined);
  return whole ? (record as TargetRecord) : undefined;
}

/** The targets of the history: each target with its last version, and the time of the first version in milliseconds since 1970. */
export interface PastTargets {
  readonly targets: ReadonlyMap<string, PastTarget>;
  readonly from: number | undefined;
}

/**
 * This function reads each target that a version of main had, with its last version. A target that main no longer has
 * also has the commit that took its file away, and the time of that commit.
 */
export async function readPastTargets(git: Git, ref = "HEAD"): Promise<PastTargets> {
  const { versions, texts } = await readVersions(git, ref);
  const records = new Map([...texts].map(([id, text]) => [id, targetOf(text)]));
  const targets = new Map<string, PastTarget>();
  let open = new Set<string>();
  for (const { commit, at, blobs } of versions) {
    const here = new Set<string>();
    for (const blob of blobs) {
      const target = records.get(blob);
      if (target === undefined) continue;
      here.add(target.id);
      targets.set(target.id, { target });
    }
    for (const id of open) {
      const past = targets.get(id);
      if (!here.has(id) && past !== undefined) targets.set(id, { ...past, left: { commit, at: new Date(at).toISOString() } });
    }
    open = here;
  }
  return { targets, from: versions[0]?.at };
}
