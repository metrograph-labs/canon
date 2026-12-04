import { type EntityRecord, findRoot, type Ontology, pathOfId, programHashOf, readOntology, trialRecord, type TrialState } from "@mark1russell7/canon-ontology";
import { describe, expect, it } from "vitest";
import { kindDataOf, siteRecordsOf } from "../scripts/kind-data.ts";

const base = readOntology(findRoot(import.meta.dirname) ?? ".");

/** This function gives an ontology with the grammar of the repository and the records `records` only. */
function ontologyOf(records: readonly EntityRecord[]): Ontology {
  return { ...base, records: records.map((record) => ({ path: pathOfId(record.id), record })) };
}

/**
 * The JSON text of a Vex program: a target at each function that exists and has no entry. The site has no Vex, so the
 * test keeps the text. The tests of the ontology make the same program with Vex (`kinds.test.ts`).
 */
const ENTRY_PROGRAM = JSON.stringify({
  tag: "app",
  op: "if",
  args: [
    {
      tag: "app",
      op: "and",
      args: [
        { tag: "app", op: "eq", args: [{ tag: "ref", path: ["attrs", "state"] }, { tag: "lit", value: "exists" }] },
        { tag: "app", op: "eq", args: [{ tag: "app", op: "ifError", args: [{ tag: "ref", path: ["attrs", "entry"] }, { tag: "lit", value: "" }] }, { tag: "lit", value: "" }] },
      ],
    },
    {
      tag: "rec",
      fields: {
        title: { tag: "app", op: "concat", args: [{ tag: "lit", value: "Name the entry of the function " }, { tag: "ref", path: ["attrs", "name"] }] },
        home: { tag: "lit", value: "metrograph-labs/canon" },
        size: { tag: "lit", value: "S" },
        acceptance: {
          tag: "rec",
          fields: {
            text: { tag: "app", op: "concat", args: [{ tag: "lit", value: "The record of the function has an entry: " }, { tag: "ref", path: ["attrs", "name"] }] },
            checks: { tag: "lit", value: ["pnpm check:ontology"] },
          },
        },
        why: { tag: "lit", value: "A contributor finds the code of a function from its entry." },
      },
    },
    { tag: "lit", value: false },
  ],
});

/** A target kind of the contributor Octocat with the program `program`. */
function kind(program = ENTRY_PROGRAM, id = "target-kind.octocat.function-entry"): EntityRecord {
  return {
    id,
    kind: "target-kind",
    attrs: { title: "The entry of each function", subject: "function", why: "A function with no entry has no path to its code.", proposer: "Octocat", program },
  };
}

/** The trial record of the kind `record` in the state `state`. */
function trialOf(record: EntityRecord, state: TrialState): EntityRecord {
  return trialRecord({ kind: record.id, programHash: programHashOf(record), started: "2026-12-01", state, reason: "The test gives the state.", samples: [] });
}

function fn(slug: string, attrs: Readonly<Record<string, unknown>>): EntityRecord {
  return {
    id: `function.acme.rigor.${slug}`,
    kind: "function",
    attrs: { name: slug, summary: `The ${slug} of a list.`, state: "exists", ...attrs },
    edges: [{ type: "part-of", to: "repository.acme.rigor" }],
  };
}

const records: readonly EntityRecord[] = [
  { id: "repository.acme.rigor", kind: "repository", attrs: { owner: "acme", name: "rigor", url: "https://github.com/acme/rigor", exists: true } },
  fn("median", {}),
  fn("mean", { entry: "@acme/stats" }),
];

const PREFIX = "target.kind.octocat.function-entry.";

describe("kindDataOf", () => {
  it("derives the targets of a live kind, and the kind gives points to its proposer", () => {
    const entries = kind();
    const data = kindDataOf(ontologyOf([...records, entries, trialOf(entries, "live")]));
    expect(data.targets.map((target) => [target.id, target.attrs.gap, target.attrs.claimable])).toEqual([[`${PREFIX}acme.rigor.median`, "kind", true]]);
    expect(data.kinds).toEqual([{ prefix: PREFIX, proposer: "Octocat" }]);
  });

  it("derives the targets of a kind in trial, and the kind gives points", () => {
    const data = kindDataOf(ontologyOf([...records, kind()]));
    expect(data.targets.map((target) => target.id)).toEqual([`${PREFIX}acme.rigor.median`]);
    expect(data.kinds).toEqual([{ prefix: PREFIX, proposer: "Octocat" }]);
  });

  it("gives no target and no points for a refused kind or a kind with a program that is not valid", () => {
    const entries = kind();
    expect(kindDataOf(ontologyOf([...records, entries, trialOf(entries, "refused")]))).toEqual({ targets: [], kinds: [] });
    expect(kindDataOf(ontologyOf([...records, kind("{\"tag\":\"nothing\"}")]))).toEqual({ targets: [], kinds: [] });
  });
});

describe("siteRecordsOf", () => {
  it("gives each record of the ontology, then the targets of the kinds", () => {
    const ontology = ontologyOf([...records, kind()]);
    const ids = siteRecordsOf(ontology).map((record) => record.id);
    expect(ids).toEqual([...records.map((record) => record.id), "target-kind.octocat.function-entry", `${PREFIX}acme.rigor.median`]);
  });
});
