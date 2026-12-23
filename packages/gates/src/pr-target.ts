// The target gate: each pull request names the target or the roadmap item that it closes, or the proposal or the target
// kind that it adds. A pull request of a person does not change the folders that only the daily import writes.
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { type NameKind, namesOf } from "@mark1russell7/canon-ontology";
import { textOf } from "@mark1russell7/optional/read";
import { listOf } from "@mark1russell7/text/english";

/** The folder of the target records, relative to the root of the repository. */
export const TARGET_FOLDER = "ontology/target";

/** The folder of the proposal records, relative to the root of the repository. */
export const PROPOSAL_FOLDER = "ontology/proposal";

/** The folder of the target kinds, relative to the root of the repository. */
export const KIND_FOLDER = "ontology/target-kind";

/** The roadmap file, relative to the root of the repository. */
export const ROADMAP_FILE = "docs/ROADMAP.md";

/** The branch prefixes of the maintenance tools and of the daily import. Only a branch of this repository gets this exception. */
export const EXEMPT_BRANCH_PREFIXES: readonly string[] = ["release-train/", "import/"];

/** The folders that only the daily import writes: the trials of the target kinds, the counts and the ledger of the closed targets. */
export const MACHINE_FOLDERS: readonly string[] = ["ontology/trial/", "ontology/count/", "ontology/closed/"];

/** The most paths that a problem of the machine folders names. */
const PATHS_SHOWN = 3;

/** The facts of a pull request that the gate reads. */
export interface PullRequestFacts {
  /** The text of the body. GitHub gives `null` for an empty body. */
  readonly body: string | null;
  /** The login of the author. */
  readonly author: string;
  /** The account type of the author, as GitHub gives it: `User`, `Bot` or `Organization`. */
  readonly authorType: string;
  /** The full name of the repository of the head branch. A fork has a different name. */
  readonly headRepo: string;
  /** The full name of the repository of the base branch. */
  readonly baseRepo: string;
  /** The name of the head branch. */
  readonly headRef: string;
  /**
   * The paths that the pull request changes, with the old path of each renamed file. Without the paths, the gate does
   * not examine the machine folders.
   */
  readonly files?: readonly string[];
}

/** The ids that a pull request can name. */
export interface KnownIds {
  /** The id of each target record. */
  readonly targets: ReadonlySet<string>;
  /** The id of each row of the roadmap. */
  readonly items: ReadonlySet<string>;
  /** The id of each proposal record that the pull request adds. Without a read of the head, no proposal is known. */
  readonly proposals?: ReadonlySet<string>;
  /** The id of each target kind that the pull request adds or changes. Without a read of the head, no kind is known. */
  readonly kinds?: ReadonlySet<string>;
  /** The sentence that tells why no target kind of the base branch gives a target, by the id of the target. */
  readonly reasons?: ReadonlyMap<string, string>;
  /**
   * The large target of each new part of a split, by the id of the proposal. The map has only the large targets that
   * are not open on the base branch. The query gives no target for such a part, so the gate refuses it.
   */
  readonly strays?: ReadonlyMap<string, string>;
}

/** One name that a pull request gives, with its line. */
export interface NamedId {
  /** The kind of the line: `Target: <id>`, `Roadmap: <id>`, `Proposal: <id>` or `Kind: <id>`. */
  readonly kind: NameKind;
  readonly id: string;
  /** This field is `true` when the id is a known id of its kind. */
  readonly known: boolean;
}

/** The result of the gate for one pull request. */
export interface TargetVerdict {
  /** `named`: each name is known. `exempt`: a maintenance tool opened it. `refused`: the gate fails. */
  readonly verdict: "named" | "exempt" | "refused";
  readonly names: readonly NamedId[];
  /** One sentence for each problem. The list is empty unless the verdict is `refused`. */
  readonly problems: readonly string[];
  /** This field tells why the pull request is exempt. */
  readonly reason?: string;
}

/** This function gives the problem of the paths of the machine folders that a pull request changes, or `undefined` when it changes none. */
function machineProblem(files: readonly string[]): string | undefined {
  const paths = [...new Set(files.filter((path) => MACHINE_FOLDERS.some((folder) => path.startsWith(folder))))].sort();
  if (paths.length === 0) return undefined;
  const rest = paths.length - PATHS_SHOWN;
  const named = paths.slice(0, PATHS_SHOWN).map((path) => `\`${path}\``);
  const folders = MACHINE_FOLDERS.map((folder) => `\`${folder}\``);
  return `The pull request changes ${listOf(rest > 0 ? [...named, `${String(rest)} more`] : named)}. Only the daily import writes ${listOf(folders)}, so remove these changes from the pull request.`;
}

/** This function tells if the proposal `id` is known: the pull request adds it, and its id names the author. */
function isOwnProposal(id: string, author: string, known: KnownIds): boolean {
  return known.proposals?.has(id) === true && id.startsWith(`proposal.${author.toLowerCase()}.`);
}

/** This function tells if the target kind `id` is known: the pull request adds or changes it, and its id names the author. */
function isOwnKind(id: string, author: string, known: KnownIds): boolean {
  return known.kinds?.has(id) === true && id.startsWith(`target-kind.${author.toLowerCase()}.`);
}

/** This function tells if a name is known. */
function isKnown(kind: NameKind, id: string, author: string, known: KnownIds): boolean {
  if (kind === "proposal") return isOwnProposal(id, author, known);
  if (kind === "kind") return isOwnKind(id, author, known);
  return (kind === "target" ? known.targets : known.items).has(id);
}

/** This function gives the problem of a name that is not known. For a target of a target kind, it tells why the kind does not give it. */
function unknownName(name: NamedId, author: string, reasons: KnownIds["reasons"]): string {
  const login = author.toLowerCase();
  const reason = name.kind === "target" ? reasons?.get(name.id) : undefined;
  if (reason !== undefined) return `The target \`${name.id}\` is not open on the base branch. ${reason}`;
  if (name.kind === "target") return `The target \`${name.id}\` is not a record of \`${TARGET_FOLDER}/\` on the base branch, and no target kind of the base branch gives it.`;
  if (name.kind === "roadmap") return `The roadmap item \`${name.id}\` is not a row of \`${ROADMAP_FILE}\` on the base branch.`;
  if (name.kind === "proposal") return `The proposal \`${name.id}\` is not a record that the pull request adds to \`${PROPOSAL_FOLDER}/\` with an id that starts with \`proposal.${login}.\`.`;
  return `The target kind \`${name.id}\` is not a record that the pull request adds to or changes in \`${KIND_FOLDER}/\` with an id that starts with \`target-kind.${login}.\`.`;
}

/** This function tells why a pull request needs no name, or gives `undefined` when it needs one. */
export function exemption(pr: PullRequestFacts): string | undefined {
  if (pr.authorType === "Bot" || pr.author.endsWith("[bot]")) return `the author ${pr.author} is a bot`;
  const ownBranch = pr.headRepo === pr.baseRepo;
  const prefix = EXEMPT_BRANCH_PREFIXES.find((p) => pr.headRef.startsWith(p));
  if (ownBranch && prefix !== undefined) return `the branch ${pr.headRef} of this repository is a maintenance branch`;
  return undefined;
}

/** This function gives the verdict of the gate for a pull request and the known ids of the base branch. */
export function checkPullRequest(pr: PullRequestFacts, known: KnownIds): TargetVerdict {
  const reason = exemption(pr);
  if (reason !== undefined) return { verdict: "exempt", names: [], problems: [], reason };
  const names: NamedId[] = namesOf(pr.body).map(({ kind, id }) => ({ kind, id, known: isKnown(kind, id, pr.author, known) }));
  const problems: string[] = [];
  if (names.length === 0) {
    problems.push(
      "The body names no target. Add the line `Target: <id>` with the id of a record of `ontology/target/`. " +
        "A maintenance change of the roadmap adds the line `Roadmap: <id>` with the id of its row. " +
        "A pull request that proposes work adds the line `Proposal: <id>` with the id of its proposal. " +
        "A pull request that adds a target kind adds the line `Kind: <id>` with the id of its kind.",
    );
  }
  for (const name of names) if (!name.known) problems.push(unknownName(name, pr.author, known.reasons));
  for (const [id, target] of known.strays ?? []) problems.push(`The proposal \`${id}\` is a part of the target \`${target}\`, which is not a record of \`${TARGET_FOLDER}/\` on the base branch. Correct the attribute \`splits\`.`);
  const machine = machineProblem(pr.files ?? []);
  if (machine !== undefined) problems.push(machine);
  return { verdict: problems.length === 0 ? "named" : "refused", names, problems };
}

/** This function gives the id of each row of the tables of a roadmap: the text of the first cell of the row. */
export function roadmapIds(text: string): Set<string> {
  const ids = new Set<string>();
  for (const match of text.matchAll(/^\|[ \t]*([A-Za-z][A-Za-z0-9.-]*\d)[ \t]*\|/gmu)) ids.add(match[1] ?? "");
  return ids;
}

/** This function gives the JSON object of a text, or `undefined` for a text that is not a JSON object. It does not throw an error. */
function objectOf(text: string): { readonly id?: unknown; readonly kind?: unknown } | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null ? value : undefined;
  } catch {
    return undefined;
  }
}

/** A record of a folder, as the gate reads it: an object with a text id. */
export interface FolderRecord {
  readonly id: string;
  readonly kind: string;
  readonly attrs?: unknown;
}

/**
 * This function gives each record of kind `kind` in the folder `folder` of the checkout `root`, by its id. A missing
 * folder gives no records. The files can come from a pull request, so the function reads only the regular files of the
 * real folder: a link gives no record. A file that is not a JSON object gives no record, and the check of the ontology
 * reports it.
 */
function recordsIn(root: string, folder: string, kind: string): Map<string, FolderRecord> {
  const records = new Map<string, FolderRecord>();
  const path = join(root, folder);
  if (!existsSync(path) || realpathSync(path) !== join(realpathSync(root), folder)) return records;
  // The order of a folder depends on the file system, so the names are sorted
  const entries = readdirSync(path, { withFileTypes: true }).sort((one, other) => (one.name < other.name ? -1 : one.name > other.name ? 1 : 0));
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
    const record = objectOf(readFileSync(join(path, entry.name), "utf8"));
    if (record?.kind === kind && typeof record.id === "string") records.set(record.id, record as FolderRecord);
  }
  return records;
}

/** This function gives the id of each record of kind `kind` in the folder `folder` of the checkout `root`. */
function idsIn(root: string, folder: string, kind: string): Set<string> {
  return new Set(recordsIn(root, folder, kind).keys());
}

/**
 * This function gives the records that a pull request adds or changes. They are the records of kind `kind` in the
 * folder `folder` of the checkout `head`. The checkout `root` does not have them with the same JSON.
 */
export function changedRecordsOf(root: string, head: string, folder: string, kind: string): readonly FolderRecord[] {
  const old = recordsIn(root, folder, kind);
  return [...recordsIn(head, folder, kind).values()].filter((record) => JSON.stringify(record) !== JSON.stringify(old.get(record.id)));
}

/**
 * This function reads the known ids of the repository at `root`. They are the `id` of each target record in
 * `ontology/target/` and the id of each row of `docs/ROADMAP.md`. A missing folder or file gives no ids. With the
 * checkout `head` of the pull request, the proposals are the proposal records of `head` that `root` does not have.
 * The kinds are the target kinds of `head` that `root` does not have with the same JSON. The strays are the new
 * proposals whose attribute `splits` names a target that `root` does not have.
 */
export function readKnownIds(root: string, head?: string): KnownIds {
  const targets = idsIn(root, TARGET_FOLDER, "target");
  const roadmap = join(root, ROADMAP_FILE);
  const items = existsSync(roadmap) ? roadmapIds(readFileSync(roadmap, "utf8")) : new Set<string>();
  if (head === undefined) return { targets, items };
  const old = idsIn(root, PROPOSAL_FOLDER, "proposal");
  const added = [...recordsIn(head, PROPOSAL_FOLDER, "proposal").values()].filter((record) => !old.has(record.id));
  const proposals = new Set(added.map((record) => record.id));
  const strays = new Map(
    added.flatMap((record): [string, string][] => {
      const target = textOf(record.attrs, "splits");
      return target === undefined || targets.has(target) ? [] : [[record.id, target]];
    }),
  );
  const kinds = new Set(changedRecordsOf(root, head, KIND_FOLDER, "target-kind").map((record) => record.id));
  return { targets, items, proposals, kinds, strays };
}

/** This function gives the report of a verdict as Markdown, for the summary of the CI job. */
export function reportOf(result: TargetVerdict): string {
  const lines = ["### The target gate", ""];
  if (result.verdict === "exempt") {
    lines.push(`The pull request needs no target: ${result.reason ?? "it is exempt"}.`);
    return lines.join("\n");
  }
  for (const name of result.names) {
    const label = name.kind.charAt(0).toUpperCase() + name.kind.slice(1);
    lines.push(`- ${label} \`${name.id}\`: ${name.known ? "known" : "not known"}`);
  }
  if (result.names.length > 0) lines.push("");
  lines.push(...result.problems);
  if (result.verdict === "named") lines.push("Each name is known. The gate passes.");
  return lines.join("\n");
}
