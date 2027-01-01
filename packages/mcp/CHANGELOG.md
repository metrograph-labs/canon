# @mark1russell7/canon-mcp

## 0.1.26

### Patch Changes

- 248f6ab: The packages use `@procedures/gh` 0.78. On some machines, the name of the GitHub API resolves to a loopback address for a time. The client then looks the name up again for at most 30 seconds, and it does not connect to that address. When no lookup gives a good address, the error names the host, the address and the resolver. A program with a meter provider gets the count of these lookups in the metric `http.host.lookups`.
- Updated dependencies [248f6ab]
- Updated dependencies [ccae484]
  - @mark1russell7/canon-ontology@0.10.2

## 0.1.25

### Patch Changes

- Updated dependencies [6d8c2b5]
  - @mark1russell7/canon-ontology@0.10.1

## 0.1.24

### Patch Changes

- Updated dependencies [d279f99]
- Updated dependencies [d279f99]
- Updated dependencies [34754c0]
  - @mark1russell7/canon-ontology@0.10.0

## 0.1.23

### Patch Changes

- Updated dependencies [7c4410e]
  - @mark1russell7/canon-ontology@0.9.9

## 0.1.22

### Patch Changes

- 83ec9da: The tool `list_targets` has two new optional inputs: `words` gives the targets that have each word of a search, and `offset` gives a later page of the list. After a change of one record, the server gets the contents of that file only. Before, it read each file of the ontology again. The tools `get_target`, `claim` and `get_problem` find a target with a map of the ids. The new metric `canon.ontology.files.read` gives the count of the files that each look at the clone reads.
- Updated dependencies [fad0b43]
- Updated dependencies [fad0b43]
- Updated dependencies [850aa26]
- Updated dependencies [83ec9da]
  - @mark1russell7/canon-ontology@0.9.8

## 0.1.21

### Patch Changes

- fbfbfd7: The target query and the write of the target files need less memory for a large ontology.
  
  - `kindSpace` shares one empty list between all records, so a record with no relation makes no list of its own. At 100,000 targets, the rows go from 239 MiB to 91 MiB.
  - `canon targets --write`, `canon targets --check`, `canon board` and `canon claim` hold no record of a derived target file.
  - `readOntology` has the new option `onDerivedTarget`: with `derivedTargets: false`, it gets the path of each file that the read leaves out. `planWrite` has the new optional parameter `owned` for these paths.
- Updated dependencies [fbfbfd7]
  - @mark1russell7/canon-ontology@0.9.7

## 0.1.20

### Patch Changes

- 594c21b: The lanes of the spaces: in which spaces a change merges, and the guards that it does not have.
  
  - `laneVerdict`, `laneVerdicts` and `guardsOfChange` of canon-ontology give the verdicts, and `canon spaces --lanes` shows them.
  - The new tool `lanes` of canon-mcp gives the same verdicts. With `repository`, it also gives the guards that the last read of that repository does not show.
  - `readTestGates` also reads the merge rule of the branch, into the new field `merge_rule` of `test_gates`. So `guardGapsOf` also names the guards `pull-request` and `review`. A repository can now have two rows: the guards that the read does not find, and the guards that have no read.
  - Each tool of canon-mcp gives a span when the program has an OpenTelemetry SDK. Before, a call gave only a metric point.
- Updated dependencies [594c21b]
- Updated dependencies [594c21b]
  - @mark1russell7/canon-ontology@0.9.6

## 0.1.19

### Patch Changes

- 30bcf08: The reads of the targets hold less memory for a large ontology.
  
  - `canon targets --json` writes groups of 500 targets. The bytes stay the same. V8 refuses one text of approximately 370,000 targets.
  - `readOntology` has the option `derivedTargets`. With `false`, it leaves out the targets that the query wrote. The function `isDerivedTarget` tells which records these are.
  - `targetIndexFiles` gives the files of the target index one at a time. `targetIndexDrift` accepts them, and it accepts a reader of one file.
  - The text of `ontologyStamp` is a hash, so it does not grow with the count of files.
  
  The level is PATCH: new exports and a new optional parameter before 1.0.0.
- 30bcf08: The packages use the 0.75 versions of the `@procedures` packages. Their API does not change. The level is PATCH: a dependency update with no change of the public API.
- Updated dependencies [30bcf08]
- Updated dependencies [30bcf08]
  - @mark1russell7/canon-ontology@0.9.5

## 0.1.18

### Patch Changes

- Updated dependencies [c800f84]
- Updated dependencies [c800f84]
  - @mark1russell7/canon-ontology@0.9.4

## 0.1.17

### Patch Changes

- 0b82ffa: The MCP server reads the records one time while no file of the clone changes. Before, each call of a tool read all of the records again. A pull of the clone or an edit of a record shows at the next call, as before. The ontology package has the new function `ontologyStamp`, which gives the state of the files with no read of their contents. The level is PATCH: before 1.0.0, a new feature raises PATCH.
- Updated dependencies [0b82ffa]
- Updated dependencies [0b82ffa]
  - @mark1russell7/canon-ontology@0.9.3

## 0.1.16

### Patch Changes

- Updated dependencies [0fc2469]
- Updated dependencies [0fc2469]
- Updated dependencies [0fc2469]
- Updated dependencies [300a12a]
- Updated dependencies [0fc2469]
- Updated dependencies [0fc2469]
- Updated dependencies [0fc2469]
- Updated dependencies [0fc2469]
  - @mark1russell7/canon-ontology@0.9.2

## 0.1.15

### Patch Changes

- Updated dependencies [5192cb1]
  - @mark1russell7/canon-ontology@0.9.1

## 0.1.14

### Patch Changes

- Updated dependencies [d68f0ee]
- Updated dependencies [d68f0ee]
- Updated dependencies [d68f0ee]
- Updated dependencies [d68f0ee]
- Updated dependencies [d68f0ee]
- Updated dependencies [d68f0ee]
  - @mark1russell7/canon-ontology@0.9.0

## 0.1.13

### Patch Changes

- Updated dependencies [440b54e]
- Updated dependencies [adf511a]
  - @mark1russell7/canon-ontology@0.8.0

## 0.1.12

### Patch Changes

- 8405475: A contributor proposes a target kind: the kind `target-kind` of the grammar. Its program is a Vex expression that the target query evaluates at each record of one kind. Its targets have the gap `kind` and no file. The type `Gap` has a new member, so a `Record<Gap, T>` of a user needs a value for `kind`. New exports: `kindTargetsOf`, `kindProgram`, `kindSpace`, `evaluateKind`, `kindTargetId`, `textsOf`, `workKey`, their constants and their types. The command `canon kinds` shows each kind with the count of its targets and its failures. The MCP tool `get_target` gives the `target_kind` of a target.
- Updated dependencies [d7d56e9]
- Updated dependencies [8405475]
  - @mark1russell7/canon-ontology@0.7.0

## 0.1.11

### Patch Changes

- fe63dae: The ontology exports `GAPS`, the one list of the kinds of gap, and the type `Gap` comes from it. The tool `list_targets` of the MCP server reads the kinds from `GAPS`, so a new kind of gap changes one file. A test holds the gap enums of `schema/grammar.json` and `schema/engine/` equal to `GAPS`.
- Updated dependencies [fe63dae]
  - @mark1russell7/canon-ontology@0.6.1

## 0.1.10

### Patch Changes

- 790b6bd: A contributor proposes a target: the kind `proposal` of the grammar, and the gap `proposed` of the target query. The type `Gap` has a new member, so a `Record<Gap, T>` of a user needs a value for `proposed`. The MCP tool `get_target` gives the `proposer` of a target.
- Updated dependencies [44f2a80]
- Updated dependencies [790b6bd]
  - @mark1russell7/canon-ontology@0.6.0

## 0.1.9

### Patch Changes

- 695f413: The field `page` of a record links to the page About of the site (`/about/#<id>`). The link no longer uses the forward of the home page, so a change of the home page does not break it.

## 0.1.8

### Patch Changes

- 1b5e399: The packages use the `@procedures` packages 0.70.1. The install has one copy of `@procedures/client`, because the verify gate also uses `@procedures/shell` 0.70.1.
- Updated dependencies [1b5e399]
- Updated dependencies [a7e3318]
  - @mark1russell7/canon-ontology@0.5.2

## 0.1.7

### Patch Changes

- b1271b9: The packages use the `@procedures` packages 0.70.0. These versions take `@mark1russell7/service` `^0.13.7`, so the install gives no peer warning for `@mark1russell7/otel-ts`.
- Updated dependencies [b1271b9]
  - @mark1russell7/canon-ontology@0.5.1

## 0.1.6

### Patch Changes

- Updated dependencies [a0f348d]
  - @mark1russell7/canon-ontology@0.5.0

## 0.1.5

### Patch Changes

- Updated dependencies [cdb4baf]
- Updated dependencies [3631951]
- Updated dependencies [023e3f6]
- Updated dependencies [4e4d507]
- Updated dependencies [4aabe4e]
  - @mark1russell7/canon-ontology@0.4.1

## 0.1.4

### Patch Changes

- Updated dependencies [1f8f23d]
- Updated dependencies [5d1b1e6]
- Updated dependencies [71ea49a]
- Updated dependencies [01adc50]
- Updated dependencies [46d162a]
  - @mark1russell7/canon-ontology@0.4.0

## 0.1.3

### Patch Changes

- e7d8a45: The README tells that CI starts the published server with the line of an agent after each release, and compares it with the source.

## 0.1.2

### Patch Changes

- effb6f4: A proof board gives its agents the full Lean name of a statement, for example `Erdos242.erdos_242`. canon finds a problem by that name.
  
  - `@mark1russell7/canon-ontology` exports `findProblem`, `problemIdOf`, `leanKey` and `formalKeyOf`. The entry `/targets` exports `problemIdOf` and `leanKey` for a page.
  - `checkOntology` refuses two live problems with one formal name. A short name, for example `conjecture`, names many statements. Records that the check accepted before can fail, so this change can break a caller.
  - `@mark1russell7/canon-mcp` has the tool `get_problem`. It gives the problem, the verified computations about it and the target to compute more.
- 743e63b: A folder out of a clone of canon gives a usage error that names the file `schema/grammar.json`. The error also tells the two fixes: pull an old clone, or clone the repository.
- Updated dependencies [effb6f4]
  - @mark1russell7/canon-ontology@0.3.0

## 0.1.1

### Patch Changes

- 9c6e3b5: Each claim has a scope: the values of one integer variable that a result settles, or that the statement of a problem covers. The new module `scope.ts` gives `readScope`, `canonicalScope`, `sameScope`, `inScope` and `scopeText`.
  
  A status claim is `checked` only when a result has the scope of its problem. A result of another scope gives the new state `partial`, and the target of the problem lists it in `partial`. `claimFails` tells which claims fail the gate. This change breaks the API, because the type `ClaimState` gets a new member and `ResultClaim` gets the field `full`. The tool `get_target` of `canon-mcp` gives the field `partial`.
- b9de4b7: The import reads the test gates of each home repository: `mutation`, `property`, `speed` and `rigs`. Each repository record gets the attribute `test_gates`, with the time of the read and the necessary checks of the branch. The new module `test-gates.ts` gives `readTestGates`, `gatesOf`, `withTestGates` and their parts.
  
  The target query gets the gap `test-gate`. A home with no mutation, property or speed gate, or with a gate that is not a necessary check, gives one target in that home. This change breaks the API, because the type `Gap` gets a new member. The tool `list_targets` of `canon-mcp` accepts the gap `test-gate`.
- Updated dependencies [1b4ae36]
- Updated dependencies [9c6e3b5]
- Updated dependencies [7f383c3]
- Updated dependencies [44b9734]
- Updated dependencies [5173354]
- Updated dependencies [ca0cf9c]
- Updated dependencies [34b1105]
- Updated dependencies [ffa4311]
- Updated dependencies [e1d18b7]
- Updated dependencies [b9de4b7]
  - @mark1russell7/canon-ontology@0.2.0

## 0.1.0

### Minor Changes

- 42506b6: The server of the Model Context Protocol of canon is a public package on npm: `@mark1russell7/canon-mcp`. It gives five tools: `list_targets`, `get_target`, `claim`, `rules` and `check`.

### Patch Changes

- Updated dependencies [d20fa7e]
  - @mark1russell7/canon-ontology@0.1.0
