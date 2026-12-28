// The ontology of the clone and its targets, kept between the calls of the tools while no file changes.
import { type Ontology, ontologyReader, type TargetRecord, targetsOf } from "@mark1russell7/canon-ontology";

/** The reads of the tools: the ontology of the clone and the targets of its target query. */
export interface OntologySnapshot {
  /** This function gives the ontology of the clone. */
  readonly ontology: () => Ontology;
  /** This function gives the targets of the ontology. */
  readonly targets: () => readonly TargetRecord[];
  /** This function gives the target with the id `id`, or undefined. It looks at no other target. */
  readonly target: (id: string) => TargetRecord | undefined;
}

/** The options of a snapshot. */
export interface SnapshotOptions {
  /** The snapshot starts this function after each look at the files, with the count of the files whose contents it got. */
  readonly onRead?: (filesRead: number) => void;
}

/** The targets of one ontology. The targets come at their first use, and their ids at the first use of `target`. */
interface Query {
  readonly ontology: Ontology;
  targets?: readonly TargetRecord[];
  byId?: ReadonlyMap<string, TargetRecord>;
}

/**
 * This function makes the reads of one clone. Each call looks at the size and the times of the files. While no file
 * changes, the call gives the ontology and the targets of the last read. After a change, the call gets the contents of
 * the changed files only, and it starts the target query again. So a pull of the clone shows at once.
 */
export function ontologySnapshot(root: string, { onRead }: SnapshotOptions = {}): OntologySnapshot {
  const reader = ontologyReader(root);
  let last: Query | undefined;
  const read = (): Query => {
    const { ontology, filesRead } = reader();
    onRead?.(filesRead);
    if (last?.ontology !== ontology) last = { ontology };
    return last;
  };
  const targetsIn = (query: Query): readonly TargetRecord[] => (query.targets ??= targetsOf(query.ontology));
  return {
    ontology: () => read().ontology,
    targets: () => targetsIn(read()),
    target: (id) => {
      const query = read();
      query.byId ??= new Map(targetsIn(query).map((target) => [target.id, target]));
      return query.byId.get(id);
    },
  };
}
