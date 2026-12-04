// The name lines of the body of a pull request: `Target: <id>`, `Roadmap: <id>`, `Proposal: <id>` and `Kind: <id>`.
// The target gate and the trial of a target kind read the same lines.

/** The kind of a name line. */
export type NameKind = "target" | "roadmap" | "proposal" | "kind";

/** One name of a body: the kind of its line and the id. */
export interface Name {
  readonly kind: NameKind;
  readonly id: string;
}

const LINE = /^[ \t>*-]*(Target|Roadmap|Proposal|Kind)[ \t]*:[ \t]*`?([^\s`]+)`?[ \t]*$/gimu;

/**
 * This function finds each line `Target: <id>`, `Roadmap: <id>`, `Proposal: <id>` and `Kind: <id>` of a body. The key word ignores
 * case, and code font around the id is permitted. A line in a code block counts too: the body is plain text for this rule.
 */
export function namesOf(body: string | null): Name[] {
  const names: Name[] = [];
  for (const match of (body ?? "").matchAll(LINE)) {
    names.push({ kind: (match[1] ?? "").toLowerCase() as NameKind, id: match[2] ?? "" });
  }
  return names;
}
