# @mark1russell7/canon-ontology

## 0.10.2

### Patch Changes

- 248f6ab: The packages use `@procedures/gh` 0.78. On some machines, the name of the GitHub API resolves to a loopback address for a time. The client then looks the name up again for at most 30 seconds, and it does not connect to that address. When no lookup gives a good address, the error names the host, the address and the resolver. A program with a meter provider gets the count of these lookups in the metric `http.host.lookups`.
- ccae484: The trial of a target kind ends when the kind gives fewer targets than the trial can draw. Before, such a trial had no end. The trial waits for new targets until the days of its last draw are over. Then the limits apply to the samples that it has, and the kind is live or refused. The limits have the new optional field `poor`, which holds the chance that a poor kind goes live.

## 0.10.1

### Patch Changes

- 6d8c2b5: The target query, the check, the clone report and the clone facts make each list one time. Before, nine places copied the full list for each new value, so 10,000 values under one key made approximately 50,000,000 copies. The outputs do not change.

## 0.10.0

### Minor Changes

- 34754c0: The limits of a trial come from a measured share of closes. `CLOSE_SAMPLE` is the record of that share, with the counts of each public repository and no name of a person. `trialPlanOf` gives the wave, the count, the days and the floor from a share with its interval, a power and an error. `trialLimits` gives the limits of today: 25 open samples, 100 samples in all, 30 days and the floor 0.0102.
  
  - Removed: `TRIAL_WAVE`, `TRIAL_MOST`, `TRIAL_DAYS`, `TRIAL_FLOOR`, `TRIAL_LIMITS` and `trialLimitsOf`. Use `trialLimits` and `trialPlanOf`.
  - `mergerClassOf` gives the class of the account that merged a close: the owner, another person, a bot or the author. A close that its author or a bot merged does not close a sample. `mergeCounts` now needs the field `author`.
  - `decideTrial` makes a kind live only when its closes reach the floor also if no other sample closes. A gone sample keeps its place in the count.
  - `withMergers` adds the account that merged to each close.

### Patch Changes

- d279f99: `cloneFacts` gives one row for a function with copies in two or more files of one repository. The draft of the kind `clone-classes` asks that repository to keep one copy. Copies with different names give no row. A finding with the attribute `settles` can close such a row when the copies must stay.
- d279f99: The fact set of the exported functions has more functions of the homes. It now has each exported constant with a function type, and each function with an exported name that is not the name of its declaration. The command `facts --exports` reads one file at a time, so its memory does not grow with the size of a home.

## 0.9.9

### Patch Changes

- 7c4410e: The target query needs less memory. Relations with no qualifiers and no envelope share one frozen empty object, and the index of the relations makes no new key text for each relation. At 9,958 targets, the smallest heap in which `canon index` passes goes from 109 MiB to 93 MiB. The targets and the index have the same bytes.

## 0.9.8

### Patch Changes

- fad0b43: The fact set `clone-classes` gives one row for one decision. A copy that a live record of kind `function` names gives no row, because the target query has a target for it. Such a record also gives the home of its class. The record of a folder does so only when the home has the function too. Classes of files that move together give one row, and a record that settles the row closes the full row. Also, a class in which no function has a name gives no row. On the 38 classes of 2026-12-25, the function `cloneFacts` gives 2 rows.
- fad0b43: The fact set `computation-ranges` has only the ranges after the largest public check of each statement. Each plan names that check and its source, and each row has them in the facts `known` and `knownSource`. The set has 150 ranges of 3 statements. It had 332 ranges of 7 statements, and other people checked 6 of the statements further. The statement `oeis-157237` is false, so it has no plan.
- 850aa26: The check of the ontology refuses a result about a problem when its scope is finite and its check command does not name the two ends of the scope. It also refuses a scope with no last value when the check command names a larger number. Before, a scope with more values than its check examines removed open ranges from the fact set `computation-ranges`.
- 83ec9da: The index of the targets has two new folders: `ids/` gives the number of a target by its id, and `words/` gives the targets of each word of the ids, the titles and the homes. The new function `openTargetIndex` uses them for a count, for each page of a list, for one target and for a search. Each query reads a few files and never all targets, and the option `onRead` gives the plan of the query. The new function `ontologyReader` reads the ontology again after a change, and it gets the contents of the changed files only.

## 0.9.7

### Patch Changes

- fbfbfd7: The target query and the write of the target files need less memory for a large ontology.
  
  - `kindSpace` shares one empty list between all records, so a record with no relation makes no list of its own. At 100,000 targets, the rows go from 239 MiB to 91 MiB.
  - `canon targets --write`, `canon targets --check`, `canon board` and `canon claim` hold no record of a derived target file.
  - `readOntology` has the new option `onDerivedTarget`: with `derivedTargets: false`, it gets the path of each file that the read leaves out. `planWrite` has the new optional parameter `owned` for these paths.

## 0.9.6

### Patch Changes

- 594c21b: The lanes of the spaces: in which spaces a change merges, and the guards that it does not have.
  
  - `laneVerdict`, `laneVerdicts` and `guardsOfChange` of canon-ontology give the verdicts, and `canon spaces --lanes` shows them.
  - The new tool `lanes` of canon-mcp gives the same verdicts. With `repository`, it also gives the guards that the last read of that repository does not show.
  - `readTestGates` also reads the merge rule of the branch, into the new field `merge_rule` of `test_gates`. So `guardGapsOf` also names the guards `pull-request` and `review`. A repository can now have two rows: the guards that the read does not find, and the guards that have no read.
  - Each tool of canon-mcp gives a span when the program has an OpenTelemetry SDK. Before, a call gave only a metric point.
- 594c21b: `limitsRead` tells if the limits of a trial agree with the measured share of the targets that close, and `trialChances` gives the chance that a kind goes live at a share.

## 0.9.5

### Patch Changes

- 30bcf08: The reads of the targets hold less memory for a large ontology.
  
  - `canon targets --json` writes groups of 500 targets. The bytes stay the same. V8 refuses one text of approximately 370,000 targets.
  - `readOntology` has the option `derivedTargets`. With `false`, it leaves out the targets that the query wrote. The function `isDerivedTarget` tells which records these are.
  - `targetIndexFiles` gives the files of the target index one at a time. `targetIndexDrift` accepts them, and it accepts a reader of one file.
  - The text of `ontologyStamp` is a hash, so it does not grow with the count of files.
  
  The level is PATCH: new exports and a new optional parameter before 1.0.0.
- 30bcf08: The packages use the 0.75 versions of the `@procedures` packages. Their API does not change. The level is PATCH: a dependency update with no change of the public API.

## 0.9.4

### Patch Changes

- c800f84: The function `cutFactSet` gives a fact set with its first rows and their hash. A test or a measure uses it to make a small ontology.
- c800f84: The function `importPoliciesOf` reads the records a fixed number of times. Before, it read all records again for each repository. The policies are the same.

## 0.9.3

### Patch Changes

- 0b82ffa: The MCP server reads the records one time while no file of the clone changes. Before, each call of a tool read all of the records again. A pull of the clone or an edit of a record shows at the next call, as before. The ontology package has the new function `ontologyStamp`, which gives the state of the files with no read of their contents. The level is PATCH: before 1.0.0, a new feature raises PATCH.
- 0b82ffa: A proposal or a finding closes the target of a clone class with no home: its attribute `settles` has the id of the row. `canon facts --write` and the daily import then leave the row out of `fact-set.clone-classes`. A finding has the new claim `one-home` for copies that stay. `canon kinds --draft` reads no record, so `canon kinds --draft <name> --proposer <login> > ontology/target-kind/<file>` works while the file is empty. The level is PATCH: before 1.0.0, a new feature raises PATCH.

## 0.9.2

### Patch Changes

- 0fc2469: The ontology has the kind `closed`: a ledger of the targets that a merged pull request closed. Each record has the target, its size, the pull request, its author and the commit of the change. `closedTargetsOf` reads the ledger, `newClosedTargets` finds the targets that it does not have, and `githubPullSearch` reads the merged pull requests that name a target. The level is PATCH: before 1.0.0, a new feature raises PATCH.
- 0fc2469: A target kind can read a fact set: a record with rows of facts from outside the ontology, with its source and the hash of its rows. The new command `canon facts` shows and writes the sets, and `canon kinds --draft` prints the record of a kind that reads one. `factSetRecord`, `readFactRows` and `factSubjectsOf` give the same in code. The level is PATCH: before 1.0.0, a new feature raises PATCH.
- 0fc2469: The ids use `kebabCase` of `@mark1russell7/text`. A run of capital letters before a small letter ends one letter earlier, so `HTMLParser` gives `html-parser` and not `htmlparser`. No id of canon changes. The level is PATCH: the exports do not change.
- 300a12a: The new function `importPoliciesOf` gives the import policy of each home, with only the packages that the home cannot import without a vet. The level is PATCH: before 1.0.0, a new feature raises PATCH.
- 0fc2469: The target query reads each relation from an index that it builds one time. A read of 10,000 targets takes 0.3 s and not 24 s, and its result does not change. The level is PATCH: the public API does not change.
- 0fc2469: The package comes from a build with newer versions of the build tools. Its API does not change.
- 0fc2469: The new command `canon outside` shows the use of canon by people who are not of the team: the stars, the pull requests, the agents, the closed targets and the homes. The level is PATCH: before 1.0.0, a new feature raises PATCH.
- 0fc2469: The new command `canon index` builds an index of the targets as files with content hashes, and `canon index --check` builds it again and compares it. `buildTargetIndex`, `readTargetIndex` and `targetIndexDrift` give the same in code. The level is PATCH: before 1.0.0, a new feature raises PATCH.

## 0.9.1

### Patch Changes

- 5192cb1: `importPolicyOf` and `canon spaces --policy <owner/name>` give the spaces, the packages and the vets as data for the option `spaces` of `@mark1russell7/boundaries`. With this data, the import check of a repository refuses a dependency on a less strict space that no vet covers. A record of the kind `vet` has the new optional field `integrity`, the hash of the archive in a lockfile. PATCH: new backward compatible features before 1.0.0.

## 0.9.0

### Minor Changes

- d68f0ee: A close of a trial now needs a merger that is not the proposer of the kind. `TargetClose` has the new field `mergedBy`, and a close with no `mergedBy` does not count. The search of `githubCloseSearch` takes a set of targets, and then it reads the merger of each close. `closeRateOf` measures the share of the targets that close in a number of days, and `trialLimitsOf` gives the limits of a trial from that share.
- d68f0ee: A new gap `split-target`: each claimable target of the size L or XL gives a target to split it into small targets. A proposal has the new optional attribute `splits` with the id of the large target. The check refuses a split that loses a check of the large target, that has a part that is not small, or whose targets wait for each other. The large target waits for its open parts. The new exports are `checkSplits`, `splitsOf`, `uncoveredChecks`, `waitLoops`, `PART_SIZES` and `LEAST_PARTS`.

### Patch Changes

- d68f0ee: `planBoard` gives each target kind its own share of the board. Before, the targets of all the kinds shared one share, so one kind could fill it.
- d68f0ee: `readKindNotices` reads the count of the targets of each target kind of a pull request from the check run `Target named`. The entries `.` and `./live` export it, with `kindNoticeCommand`, `kindNoticeText` and `readKindNotice`.
- d68f0ee: `problemResultsOf` gives each problem with its result records, and `canon results --problems` shows the count. The read of the test gates finds a speed gate only by the marker `gate: speed` of a summary job. A job with the word `bench` in a command is not a speed gate now, because a bench can report and never fail.
- d68f0ee: A repository of canon is in a space: a set of repositories with the same guards and the same merge rule. The new kinds `space` and `vet` and the relation `in-space` give the spaces as data. `isAtLeastAsStrict`, `dependencyVerdict` and `resultTrustOf` read them, and `canon spaces` shows them. A result can have a `certificate`, the published output of a long run.

## 0.8.0

### Minor Changes

- adf511a: The release train: the ranges of @mark1russell7/conventions, @mark1russell7/files, @mark1russell7/text change to a version outside the old range. This release has breaking changes.

### Patch Changes

- 440b54e: The new entry `./count` gives `countTargets` and the other functions of the count of the targets. It imports no module of Node.js, so a page in a browser can count the targets as the command `canon count` does.

## 0.7.0

### Minor Changes

- d7d56e9: A new target kind starts in a trial: the new kind `trial` of the grammar. The daily import draws samples of the kind, and only the samples are claimable. The closes of the samples decide if the kind goes live or is refused. The field `state` of a target kind is removed, so a record with it is not valid. `TargetCounts` has the new field `byKind`, and a count record has the rows `by_kind`. The engine keeps the keyword `maxItems`. New exports: `planTrial`, `decideTrial`, `readTrial`, `trialRecord`, `trialIdOf`, `trialStatusOf`, `kindStatesOf`, `programHashOf`, `kindTargetPrefix`, `namesOf`, `closesOfItem`, `githubCloseSearch`, their constants and their types. The command `canon trials` shows each trial, and `canon trials --write --commit <sha>` writes the next version of each trial.
- 8405475: A contributor proposes a target kind: the kind `target-kind` of the grammar. Its program is a Vex expression that the target query evaluates at each record of one kind. Its targets have the gap `kind` and no file. The type `Gap` has a new member, so a `Record<Gap, T>` of a user needs a value for `kind`. New exports: `kindTargetsOf`, `kindProgram`, `kindSpace`, `evaluateKind`, `kindTargetId`, `textsOf`, `workKey`, their constants and their types. The command `canon kinds` shows each kind with the count of its targets and its failures. The MCP tool `get_target` gives the `target_kind` of a target.

## 0.6.1

### Patch Changes

- fe63dae: The ontology exports `GAPS`, the one list of the kinds of gap, and the type `Gap` comes from it. The tool `list_targets` of the MCP server reads the kinds from `GAPS`, so a new kind of gap changes one file. A test holds the gap enums of `schema/grammar.json` and `schema/engine/` equal to `GAPS`.

## 0.6.0

### Minor Changes

- 790b6bd: A contributor proposes a target: the kind `proposal` of the grammar, and the gap `proposed` of the target query. The type `Gap` has a new member, so a `Record<Gap, T>` of a user needs a value for `proposed`. The MCP tool `get_target` gives the `proposer` of a target.

### Patch Changes

- 44f2a80: The command `canon count` shows the count of the targets and of the claimable targets by gap, and the next goal of the supply. `canon count --write` writes the count of the UTC date as a record of the new kind `count`, when the counts change. New exports: `countTargets`, `nextGoal`, `SUPPLY_GOALS`, `countRecord`, `sameCounts`, `latestCount` and their types.

## 0.5.2

### Patch Changes

- 1b5e399: The packages use the `@procedures` packages 0.70.1. The install has one copy of `@procedures/client`, because the verify gate also uses `@procedures/shell` 0.70.1.
- a7e3318: The command `targets --pick` gives one random claimable target of size XS or S, with no claim and no open pull request. The functions `pickCandidates` and `pickTarget` are new exports.

## 0.5.1

### Patch Changes

- b1271b9: The packages use the `@procedures` packages 0.70.0. These versions take `@mark1russell7/service` `^0.13.7`, so the install gives no peer warning for `@mark1russell7/otel-ts`.

## 0.5.0

### Minor Changes

- a0f348d: The engine keeps each rule of canon, with `@mark1russell7/ontology` 0.3.0. `engineRegistry` permits only the pairs of ends of canon, and keeps the public audience. `loadIntoEngine` refuses a source that is not a record id. The check of an envelope compares its times in nanoseconds.

## 0.4.1

### Patch Changes

- cdb4baf: The dependency `@mark1russell7/text` moves from ^0.0.31 to ^0.0.32. The public API does not change.
- 3631951: The new list `TEAM` of the entry `./live` names each account of the team of canon: the people, the test accounts and the apps. From this version, the live numbers count a pull request or a claim from outside only when its account is not in `TEAM`. Before, the test account of the fork proof counted as from outside. `MAINTAINERS` gives the people of `TEAM`.
- 023e3f6: The read of the speed gate takes the marker of the template: a summary job whose step `gate-summary` has the input `gate: speed`. In a repository with a marked job, the marked jobs give the speed gate and its checks, and the word rule is not used. A repository with no marker keeps the word rule.
- 4e4d507: The read of the test gates also reads the classic protection of each branch. The necessary checks are the checks of the rulesets and of the classic protection.
- 4aabe4e: The texts of the targets write the title of an area with a small first letter inside a sentence. A title that starts a sentence keeps its capital, and an acronym keeps its form.

## 0.4.0

### Minor Changes

- 1f8f23d: The data of canon loads into the ontology engine `@mark1russell7/ontology` with no loss. The kinds of canon are an add-on of the engine.
  
  - `engineAddOn(grammar)` gives the kinds, the relations and the facets of the grammar as an add-on of the engine. `engineRegistry(grammar)` gives the registry of the engine with the spine and this add-on.
  - `engineAddOn` throws an `EngineGrammarError` when the grammar has a rule that the engine cannot keep. Each problem has the path of the rule in the grammar.
  - `loadIntoEngine(registry, records)` loads each record and each relation. It gives a problem for each value that the engine changes or refuses.
  - `pnpm canon engine` loads the records and checks the generated files of `schema/engine/`. `pnpm canon engine --write` writes these files again.
  - `checkOntology` refuses a `valid_from` after its `valid_to`. `timesInOrder` compares the two instants, also with two offsets.
  - The grammar closes the shapes of a scope and of a test gate. The patterns of a time and of an address are the full rules. Records that the check accepted before can fail, so this change can break a caller.
- 5d1b1e6: The import keeps each text of the map of homes as the map gives it. The notes of the map in `@mark1russell7/conventions` 0.62.6 name no roadmap item, so the removal of the ids stops.
  
  - `@mark1russell7/canon-ontology` does not export `publicText`. A caller of `publicText` breaks.
  - A data test still refuses each record with the id of a roadmap item in a text.

### Patch Changes

- 71ea49a: The read of the test gates follows a call of a workflow of the same repository (`uses: ./.github/workflows/<file>`). A check that needs the call, for example `CI OK` of `pull-request.yml`, holds the gate of the called workflow.
- 01adc50: The new entry `./live` gives the live numbers of canon from the answers of GitHub. They are the open, claimed and done targets of the board, the pull requests from outside and the agents. The entry uses no API of Node.js, so a browser reads it.
- 46d162a: The time of a read of the test gates comes from `utcText` of the entry `/clock` of `@mark1russell7/algebra`. The text stays the same: RFC 3339 to the second.

## 0.3.0

### Minor Changes

- effb6f4: A proof board gives its agents the full Lean name of a statement, for example `Erdos242.erdos_242`. canon finds a problem by that name.
  
  - `@mark1russell7/canon-ontology` exports `findProblem`, `problemIdOf`, `leanKey` and `formalKeyOf`. The entry `/targets` exports `problemIdOf` and `leanKey` for a page.
  - `checkOntology` refuses two live problems with one formal name. A short name, for example `conjecture`, names many statements. Records that the check accepted before can fail, so this change can break a caller.
  - `@mark1russell7/canon-mcp` has the tool `get_problem`. It gives the problem, the verified computations about it and the target to compute more.

## 0.2.0

### Minor Changes

- 1b4ae36: The import reads the duplication atlas of codeatlas. Each match of the atlas in a repository is a record of the new kind `candidate`, with the commit and the places of the functions. A candidate gives a find-copy target, and its number of places gives the size of the target. The board fills each free place with a target of the gap that has the fewest targets on the board. The grammar has the version 0.1.2.
- 9c6e3b5: Each claim has a scope: the values of one integer variable that a result settles, or that the statement of a problem covers. The new module `scope.ts` gives `readScope`, `canonicalScope`, `sameScope`, `inScope` and `scopeText`.
  
  A status claim is `checked` only when a result has the scope of its problem. A result of another scope gives the new state `partial`, and the target of the problem lists it in `partial`. `claimFails` tells which claims fail the gate. This change breaks the API, because the type `ClaimState` gets a new member and `ResultClaim` gets the field `full`. The tool `get_target` of `canon-mcp` gives the field `partial`.
- ffa4311: The import reads each URL through `polite-crawler/api`, at the pace of its host. The new function `politeFetch` gives this fetch. Only the requests to the API of GitHub send the token `githubToken`.
  
  This change breaks the API: `readHomeFacts` now gives a promise, and its default fetch is `politeFetch`. Its fetch, and the field `fetch` of `CliOptions`, can give the answers at once or in a promise (`UrlFetch`). The command `import` also uses `CliOptions.fetch`.
- b9de4b7: The import reads the test gates of each home repository: `mutation`, `property`, `speed` and `rigs`. Each repository record gets the attribute `test_gates`, with the time of the read and the necessary checks of the branch. The new module `test-gates.ts` gives `readTestGates`, `gatesOf`, `withTestGates` and their parts.
  
  The target query gets the gap `test-gate`. A home with no mutation, property or speed gate, or with a gate that is not a necessary check, gives one target in that home. This change breaks the API, because the type `Gap` gets a new member. The tool `list_targets` of `canon-mcp` accepts the gap `test-gate`.

### Patch Changes

- 7f383c3: The new command `canon clones` reads the duplication atlas. It shows the classes of cloned code that no area of the map of homes covers, as Markdown, with the repositories, the files and the functions of each copy. `cloneGroups` and `cloneReport` give the groups and the text. `readAtlas` also reads the classes of the atlas. `CliOptions` has the optional field `fetch`.
- 44b9734: The import gives a record to each public repository that is not a fork and not archived, with its description. `PublicRepository` has the optional fields `description`, `fork` and `archived`. `WritePlan` has the new field `keep`: the files of the records that a person wrote. `planWrite` does not write over them.
- 5173354: A move-copy target of an area with a planned home comes after the first-package target of that home. Before, the target was not claimable, and it named no target that it waited for.
- ca0cf9c: The entry `./targets` gives the target query with no API of Node.js: `compareTargets`, `SIZES`, `targetsOf` and the types of a target. A page in a browser can import it. The root entry reads files with `node:fs`.
- 34b1105: The reason of a compute-problem target with partial results puts a full stop after the text of the computation, before the count of the partial results.
- e1d18b7: The new query `resultClaimsOf` gives each claim that needs a result record, with its state: `checked` or `not checked`. A claim is a problem with the status `solved` or `disproved`, or a relation `solves`. The command `canon results` shows the claims. `canon results --check` gives exit code 1 when a claim is not checked.

## 0.1.0

### Minor Changes

- d20fa7e: The ontology is a public package on npm: `@mark1russell7/canon-ontology`. It has the grammar, the read and the check of the records, the import of the map of homes and the target query.
