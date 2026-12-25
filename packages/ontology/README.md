# @mark1russell7/canon-ontology

[![npm](https://img.shields.io/npm/v/@mark1russell7/canon-ontology?color=2346c4&label=npm)](https://www.npmjs.com/package/@mark1russell7/canon-ontology)

This package is the ontology of [canon](https://github.com/metrograph-labs/canon). It has the grammar, the read and the check of the records. It also has the import of the map of homes and the target query.

The records are JSON files in the folder `ontology` of the repository. The grammar is in the folder `schema`. Each function of this package reads a clone of the repository: give the root folder of the clone.

## Install

```bash
npm install @mark1russell7/canon-ontology
```

The package needs Node.js 22 or later.

## Read and check the records

```typescript
import { checkOntology, readOntology, targetsOf } from "@mark1russell7/canon-ontology";

const ontology = readOntology("/path/to/canon");
const problems = checkOntology(ontology);
const targets = targetsOf(ontology);
```

| Function | Function of the function |
| --- | --- |
| `readOntology(root)` | It reads the grammar and each record of the clone. A file that it cannot read gives an `OntologyReadError`. |
| `checkOntology(ontology)` | It gives each problem of the records: a wrong schema, an unknown kind, an edge to no record. No problem gives an empty list. |
| `targetsOf(ontology)` | It gives each target of the target query: each gap of the ontology as a unit of work, the claimable targets first. |
| `kindTargetsOf(ontology, options)` | It evaluates the target kinds, and gives their targets and each record where a program fails. A time budget stops a slow kind. |
| `findRoot(folder)` | It gives the root of the clone that contains the folder, or `undefined`. |

## Spaces

A space is a set of repositories with the same guards and the same merge rule. A record of kind `space` gives it as data. The relation `in-space` puts a repository in one space.

| Merge rule | Function of the rule |
| --- | --- |
| `open` | Each change merges. |
| `checks` | A pull request merges when its necessary checks pass. The core has this rule. |
| `review` | A pull request merges when its necessary checks pass and a person approves it. |

- A space is at least as strict as a second space when its guards include each guard of the second.
- A package can depend on a package of an equal or stricter space with no more checks.
- A dependency on a less strict space needs a record of kind `vet`. The vet names one exact version, its SHA-256 and each guard that ran on it.
- A vet can also have the field `integrity`, the hash of the same archive in `pnpm-lock.yaml`. The check of the imports needs it.
- The verify gate is the same in each space. A result has the guards that each repository on its path has.
- The field `accounts` of a space gives the accounts that can own its repositories. A space with no list accepts each account.

## The command line

In a clone of canon, `pnpm canon check` checks the records, `pnpm canon targets` shows the targets, and `pnpm canon results` shows the state of each claim.

`pnpm canon kinds` shows each target kind with the count of its targets, and each record where its program fails.

`pnpm canon spaces` shows each space with its merge rule and its guards. It also shows the guards that the last read of a home does not show, and the trust of each result.

`pnpm canon spaces --lanes` shows the lanes: in which spaces a change merges, the strictest space first, and the guards that the change does not have. `--pull-request`, `--approvals <n>` and `--passed <guards>` give the facts of the change. A change that merges in a space also merges in each less strict space. In code, `laneVerdicts` gives the same data.

The daily import also reads the merge rule of each home from the rulesets of its branch, into the field `merge_rule` of `test_gates`. So `pnpm canon spaces` shows a home whose branch does not have the merge rule of its space. A branch with classic protection gives no read, because GitHub does not show that rule to a reader with no rights.

`pnpm canon spaces --policy <owner/name>` gives the spaces as JSON for one repository. The JSON is the value of the option `spaces` of [`@mark1russell7/boundaries`](https://github.com/mark1russell7/template/tree/main/packages/boundaries). With it, the import check of that repository refuses a dependency on a less strict space that no vet covers.

The site of canon gives the same data for all homes in the file [`data/spaces.json`](https://metrograph-labs.github.io/canon/data/spaces.json), by the name of the repository in lower case. Each policy of the file names only the packages that the home cannot import without a vet. So the file of a home does not change when a package of an equal space comes.

`pnpm canon count` shows the count of the targets and of the claimable targets by gap, and the next goal of the supply. The daily import starts `canon count --write`. It writes the count of the UTC date to `ontology/count/` when the counts change.

The kind `closed` is the ledger of the closed targets. The daily import writes one record to `ontology/closed/` for each target that a merged pull request closed. `closedTargetsOf` reads the ledger, and `newClosedTargets` finds the targets that it does not have.

`pnpm canon outside` shows the use of canon by people who are not of the team. It counts their stars, their pull requests, their agents, their closed targets and their homes. The command needs `GITHUB_TOKEN`. A refused read of GitHub gives exit code 1 and no counts.

`pnpm canon facts` shows the fact sets: rows of facts from outside the ontology, with their source and their hash. A target kind reads the rows of a set as records. `pnpm canon facts --write` writes them, and `pnpm canon kinds --draft <name> --proposer <login>` prints the record of a kind that reads a set.

`pnpm canon index --write <folder>` writes the index of the targets: files with content hashes that a reader without a clone can use. `pnpm canon index --check <folder>` builds the index again and compares each file. [The storage of the ontology](https://github.com/metrograph-labs/canon/blob/main/docs/STORAGE.md) tells why.

`pnpm canon engine` loads each record into the ontology engine [`@mark1russell7/ontology`](https://github.com/metrograph-labs/ontology). It fails when the engine changes or refuses a value. It also fails when the files of `schema/engine/` do not agree with the grammar. `pnpm canon engine --write` writes these files again.

## License

MIT
