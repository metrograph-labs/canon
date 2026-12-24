// The ontology of the clone and its targets, kept between the calls of the tools while no file changes.
import { type Ontology, ontologyStamp, readOntology, type TargetRecord, targetsOf } from "@mark1russell7/canon-ontology";

/**
 * The least age of the last change of a file before the snapshot is kept, in milliseconds. Two changes in one tick of
 * the file clock give the same stamp, so a read immediately after a change is not kept.
 */
export const SETTLE_MS = 100;

/** The reads of the tools: the ontology of the clone and the targets of its target query. */
export interface OntologySnapshot {
  /** This function gives the ontology of the clone. */
  readonly ontology: () => Ontology;
  /** This function gives the targets of the ontology. */
  readonly targets: () => readonly TargetRecord[];
}

/** One read of the ontology, with the stamp of its files. The targets come at their first use. */
interface Read {
  readonly stamp: string;
  readonly ontology: Ontology;
  targets?: readonly TargetRecord[];
}

/**
 * This function makes the reads of one clone. Each call takes the stamp of the files. While the stamp stays the same, the
 * call gives the ontology and the targets of the last read. After a change of a file, the call reads the clone again, so
 * a pull of the clone shows at once. The old read goes away before the new read, so the memory has one ontology.
 */
export function ontologySnapshot(root: string): OntologySnapshot {
  let kept: Read | undefined;
  const read = (): Read => {
    // The stamp comes before the read: a change during the read gives a new stamp at the next call
    const now = Date.now();
    const { text, changedMs } = ontologyStamp(root);
    if (kept?.stamp === text) return kept;
    kept = undefined;
    const fresh: Read = { stamp: text, ontology: readOntology(root) };
    if (changedMs + SETTLE_MS <= now) kept = fresh;
    return fresh;
  };
  return {
    ontology: () => read().ontology,
    targets: () => {
      const last = read();
      last.targets ??= targetsOf(last.ontology);
      return last.targets;
    },
  };
}
