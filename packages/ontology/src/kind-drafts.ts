// The programs of the target kinds that read the fact sets of canon. A contributor makes the record of a kind from a
// draft, and proposes it in a pull request of its own. Then the kind starts in a trial, as each other kind.
import { app, type Expr, lit, rec, ref, serialize } from "@mark1russell7/vex";
import { FACT_SET_KIND } from "./fact-sets.ts";
import { CLONE_FACTS, COMPUTATION_FACTS, EXPORT_FACTS } from "./fact-sources.ts";
import { ONTOLOGY_REPOSITORY } from "./targets.ts";
import type { EntityRecord } from "./types.ts";

/** The draft of a target kind: each attribute of its record but the proposer. */
export interface KindDraft {
  readonly title: string;
  readonly subject: string;
  readonly why: string;
  readonly program: Expr;
}

const fact = (name: string): Expr => ref(["attrs", name]);

/**
 * This function joins texts and the values of facts. A part that starts with `@` is the name of a fact, and a part that
 * is an expression keeps its value. The op
 * `concat` joins two texts and ignores each other argument, so each part has a `concat` of its own.
 */
const text = (...parts: readonly (string | Expr)[]): Expr => parts.map((part) => (typeof part !== "string" ? part : part.startsWith("@") ? fact(part.slice(1)) : lit(part))).reduce((left, right) => app("concat", left, right));

/** This function gives an expression for the size of a move: S for a small class, else M. */
const sizeOfNodes: Expr = app("if", app("lt", fact("nodes"), lit(400)), lit("S"), lit("M"));

/** The work of a class with a home in another repository. */
const homedCloneWork: Expr = rec({
  title: text("Replace the copy of `", "@name", "` in ", "@repository", " with the code of the home ", "@home"),
  home: fact("repository"),
  area: fact("area"),
  size: sizeOfNodes,
  acceptance: rec({
    text: text("@repository", " keeps no copy of `", "@name", "`: ", "@places", ". It uses the home ", "@home", "."),
    checks: lit(["The duplication atlas gives no copy of the class in the repository.", "The tests of the repository pass with the code of the home."]),
  }),
  why: text("The duplication atlas finds the same code in the home of the area \"", "@areaTitle", "\". The home fixes a fault one time for each user."),
});

/** The work of a class with all copies in one repository. */
const innerCloneWork: Expr = rec({
  title: text("Keep one copy of `", "@name", "` in ", "@repository"),
  home: fact("repository"),
  size: sizeOfNodes,
  acceptance: rec({
    text: text("One file of ", "@repository", " has the code of `", "@name", "`, and the other files import it. The copies are at these places: ", "@places", ". When a copy must stay, a finding of canon tells why, and its attribute `settles` has the id `", ref(["id"]), "`."),
    checks: lit(["The duplication atlas gives no class with two of these copies.", "The tests of the repository pass."]),
  }),
  why: text("The duplication atlas finds more than one copy of this code in ", "@repository", ". A fix in one copy does not go to the others."),
});

/** The program of the clone classes. A fact that only one branch reads is safe, because Vex evaluates only the branch that it takes. */
const cloneProgram: Expr = app(
  "if",
  fact("homed"),
  app("if", app("eq", fact("repository"), fact("home")), innerCloneWork, homedCloneWork),
  rec({
    title: text("Choose a home for the cloned code of `", "@name", "` in ", "@repositories"),
    home: lit(ONTOLOGY_REPOSITORY),
    size: lit("S"),
    acceptance: rec({
      text: text("The cloned code has one home or a reason to stay: ", "@places", ". The attribute `settles` of the new record has the id `", ref(["id"]), "`."),
      checks: lit([
        "A proposal record names the home that gets the function, or a finding tells why the copies stay.",
        "`pnpm canon facts --write` removes the row of the class, and `pnpm canon check` passes.",
      ]),
    }),
    why: text("The duplication atlas finds this code in ", "@repositories", ", and no area of the map of homes covers it."),
  }),
);

/** The program of the exported functions with no property test. */
const exportProgram: Expr = rec({
  title: text("Test `", "@name", "` of ", "@entry", " with a property"),
  home: fact("repository"),
  size: lit("S"),
  acceptance: rec({
    text: text("A `fast-check` property in the tests of ", "@repository", " holds `", "@name", "` of `", "@entry", "`."),
    checks: lit(["The property fails when the function has a fault that the author adds for one run. The pull request tells the fault.", "The test gate of the repository runs the property on each pull request."]),
  }),
  why: text("`", "@name", "` is a public function of ", "@package", ", and no property test names it. An example test holds only the values that its author knows."),
});

/** The program of the ranges of a statement. */
const computationProgram: Expr = rec({
  title: text("Compute the range ", "@range", ": ", "@title"),
  home: lit(ONTOLOGY_REPOSITORY),
  size: lit("S"),
  acceptance: rec({
    text: text("Result records about `", "@problem", "` settle each value of `", "@variable", "` from ", "@from", " to ", "@to", ", with a certificate."),
    checks: lit([
      "The verify gate runs each computation again and gets the same hash, or the check command accepts the certificate.",
      "The scope of the problem has the variable of the results.",
      "`pnpm canon facts --write` removes the row of the range.",
    ]),
  }),
  why: text("The statement is open: ", "@statement", ". No result record of canon settles this range. Other work can know the range, and the certificate lets each reader check it."),
});

/** The drafts of the target kinds, by the name of the kind. */
export const KIND_DRAFTS: Readonly<Record<string, KindDraft>> = {
  "clone-classes": {
    title: "One place for each class of cloned code",
    subject: `${FACT_SET_KIND}.${CLONE_FACTS}`,
    why: "The duplication atlas finds each class of cloned code. A class with a home needs a move, and a class with no home needs a home.",
    program: cloneProgram,
  },
  "property-tests": {
    title: "A property test for each exported function",
    subject: `${FACT_SET_KIND}.${EXPORT_FACTS}`,
    why: "A property test holds a function for many inputs. Each row is a public function of a home that no property test names.",
    program: exportProgram,
  },
  "computation-ranges": {
    title: "A certificate for each range of an open statement",
    subject: `${FACT_SET_KIND}.${COMPUTATION_FACTS}`,
    why: "A statement about each integer has one computation for each range. The verify gate checks each result again.",
    program: computationProgram,
  },
};

/** This function makes the record of a target kind from the draft `name`, with the GitHub login of its proposer. */
export function kindRecordOf(name: string, proposer: string): EntityRecord | undefined {
  const draft = Object.hasOwn(KIND_DRAFTS, name) ? KIND_DRAFTS[name] : undefined;
  if (draft === undefined) return undefined;
  const program = serialize(draft.program);
  if (!program.ok) throw new Error(`The draft ${name} has no JSON text: ${program.error.message}.`);
  return { id: `target-kind.${proposer.toLowerCase()}.${name}`, kind: "target-kind", attrs: { title: draft.title, subject: draft.subject, why: draft.why, proposer, program: program.value } };
}
