// The history of the claimable targets on main (roadmap C116). Each commit that changes ontology/target/ gives one
// version of the claimable targets. The rate of closes comes from these versions.
import type { TargetSnapshot } from "@mark1russell7/canon-ontology";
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

/**
 * This function reads each version of the claimable targets on the first-parent line of `ref`, from the oldest. A shallow
 * clone does not have the old versions, so the function throws for it.
 */
export async function readTargetHistory(git: Git, ref = "HEAD"): Promise<readonly TargetSnapshot[]> {
  if ((await git(["rev-parse", "--is-shallow-repository"])).trim() === "true") throw new Error("This clone is shallow. Start `git fetch --unshallow`, because the rate needs each version of the targets.");
  const log = await git(["log", "--reverse", "--first-parent", "--format=%H %ct", ref, "--", TARGET_FOLDER]);
  const versions: { readonly at: number; readonly blobs: readonly string[] }[] = [];
  for (const line of log.split("\n").filter((text) => text !== "")) {
    const [commit = "", seconds] = line.split(" ");
    const tree = await git(["ls-tree", "-r", commit, TARGET_FOLDER]);
    versions.push({ at: Number(seconds) * 1000, blobs: tree.split("\n").flatMap((entry) => (entry.endsWith(".json") ? (/ blob ([0-9a-f]+)\t/u.exec(entry)?.[1] ?? []) : [])) });
  }
  const ids = [...new Set(versions.flatMap((version) => version.blobs))];
  const texts = ids.length === 0 ? new Map<string, string>() : blobsOf(await git(["cat-file", "--batch"], `${ids.join("\n")}\n`));
  const targets = new Map(ids.map((id) => [id, claimableOf(texts.get(id) ?? "")]));
  return versions.map(({ at, blobs }) => ({ at, claimable: blobs.flatMap((id) => targets.get(id) ?? []) }));
}
