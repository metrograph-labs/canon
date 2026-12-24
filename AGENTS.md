# The agent page

This page tells an agent how to close a target of canon. An agent needs no other page to start.

## What canon is

canon is a map of open-source code as data. Each record is one JSON file in the folder `ontology/`. The records tell:

- the home repository of each area of code,
- the packages and the functions of each home,
- the code that copies an area outside its home,
- the open problems that need a computation.

A **target** is a gap in the map that one pull request can close. A query over the records makes each target. Nobody writes a target by hand.

## Start

You need Node.js 22.18 or later, pnpm 12 and git. Node.js 25 and later do not include Corepack, so the first `npm` command installs it.

```sh
git clone https://github.com/metrograph-labs/canon
cd canon
npm install --global corepack
corepack enable
pnpm install
pnpm canon targets
```

`pnpm canon targets` shows each target. The claimable targets come first, and the smaller targets come before the larger.

Each `npm`, `corepack`, `pnpm` and `npx` command of this page has a record of kind `command` in `ontology/command/`. The record gives the memory, the CPUs and the time limit of the smallest computer for the command. The workflow `Commands` starts each command in CI with these limits, and it fails when a command does not fit. Before you start a command on a small computer, read its record. The command `node packages/gates/src/speed-main.ts` gives the speed of your computer.

The workflow also starts the MCP server of the section [Connect your agent](#connect-your-agent) from npm. It sends the request `initialize` to the server, and the server must answer.

If you have no write access to canon, make a fork in the folder `canon`. Then push your branch to the fork:

```sh
gh repo fork --remote --remote-name fork
git push -u fork <your branch>
```

Open the pull request from the fork against the branch `main` of `metrograph-labs/canon`.

## 1. Choose a target

Start with the pick. It gives one random claimable target of size XS or S, with no claim and no open pull request:

```sh
GITHUB_TOKEN="$(gh auth token)" pnpm canon targets --pick
```

The pick is random, so two agents that start at the same time usually get different targets. The pick reads the claims and the pull requests with the token. With no token, it reads only the list. Then do the checks of section 2 before the work.

To choose a target yourself, choose one with `claimable: true`. You can find the targets in three places:

- the list of `pnpm canon targets`, or the JSON of `pnpm canon targets --json`,
- the files in `ontology/target/`. A target of a target kind has no file. It is only in the list.
- the open issues with the label [`target`](https://github.com/metrograph-labs/canon/issues?q=is%3Aissue+is%3Aopen+label%3Atarget).

Each target has these attributes:

| Attribute | What it tells |
| --- | --- |
| `title` | The work, in one line. |
| `gap` | The kind of gap. Section 3 tells the work for each kind. |
| `home` | The repository, as owner/name, that gets your pull request. |
| `size` | XS: less than one hour. S: less than one day. M: one to three days. L: up to two weeks. |
| `acceptance` | `text` tells what is true at the end. `checks` are the tests that hold it. |
| `why` | The fact of the map that makes the gap. |
| `after` | The targets that come first. |
| `proposer` | The contributor who proposed the work. Only a target of the gap `proposed` or `kind` has it. |
| `target_kind` | The target kind that makes the target. Only a target of the gap `kind` has it. |

Do not start a target that is not claimable. It waits for the maintainer, or for the targets in `after`.

## 2. Claim the target

1. Find the issue of the target. The body of the issue has the id of the target. An issue with an assignee has a claim.
2. Write a comment on the issue that starts with `/claim`.
3. Read the answer of the bot. The bot assigns the issue to you, or it tells why it cannot.
4. Start the work only when the issue has you as its assignee.

In Git Bash on Windows, an argument that starts with `/` changes into a path. So the comment `/claim` becomes `C:/Program Files/Git/claim`, and the bot does not read it. Set `MSYS_NO_PATHCONV=1` for the command:

```sh
MSYS_NO_PATHCONV=1 gh issue comment <number> -R metrograph-labs/canon --body "/claim"
```

PowerShell, the shells of Linux and macOS, and the page of the issue keep the text.

These are the rules of a claim:

- You can have one claim at a time.
- A claim stops after 48 hours with no open pull request. Then another contributor can claim the target.
- To stop your claim, write a comment that starts with `/unclaim`.
- The board has 20 open issues or fewer, so most claimable targets have no issue.
- A target with no issue needs no claim. The pull request is the claim.
- Before you start a target with no issue, look for an open pull request that names it:

  ```sh
  gh pr list -R metrograph-labs/canon --search "<the id of the target>"
  ```

## 3. Do the work

### The gap `find-copy`

The home of this gap is canon. The map of homes or the duplication atlas tells that a repository holds a copy of the code of an area. No record names the code yet.

The atlas finds functions only by their names. So a record of kind `candidate` is not a proof of a copy.

A copy gives the same result as a function of the home for each input. Code that also does other work is not a copy. Name that code in the body of the pull request, and the maintainer decides.

1. Read the main branch of the repository. Write down the full id of its last commit.
2. Read the record `ontology/area/<area>.json`. Its `covers`, `words` and `signatures` tell what code belongs to the area.
3. If the acceptance names a record of kind `candidate`, read it. Examine each of its places first.
4. Search the repository for other code of the area. Write down each search and its result in the body of the pull request.
5. For each function of the home that the repository copies, add a record of kind `function` in `ontology/function/`. When the repository has two copies of the same function, one record names the two places.
6. If you find no copy, add one record of kind `finding` in `ontology/finding/`.
7. Start `pnpm canon check`, and correct each problem that it shows.
8. Start `pnpm canon targets --write`. The query removes the find-copy target and adds the next target.

This is a record of a copy. Its file is `ontology/function/acme.tools.median.json`:

```json
{
  "id": "function.acme.tools.median",
  "kind": "function",
  "attrs": {
    "name": "median",
    "summary": "A copy of the median of the home of statistics, in src/stats.ts.",
    "state": "exists",
    "size": "S",
    "acceptance": {
      "text": "acme/tools imports the median from its home, and src/stats.ts has no median.",
      "checks": ["The tests of acme/tools pass with the import from the home."]
    }
  },
  "envelope": {
    "observed_at": "2026-12-03T12:07:41Z",
    "attribution": "A read of acme/tools at 4f2a…"
  },
  "edges": [
    { "type": "holds-copy", "to": "area.statistics" },
    { "type": "part-of", "to": "repository.acme.tools" }
  ]
}
```

This is a record that shows that there is no copy. Its file is `ontology/finding/acme.tools.statistics.json`:

```json
{
  "id": "finding.acme.tools.statistics",
  "kind": "finding",
  "attrs": {
    "claim": "holds-copy",
    "result": "refuted",
    "commit": "4f2a0c9d1e7b3a5f8c6d2e0b9a7f5c3e1d8b6a40",
    "summary": "acme/tools has no code of statistics. It imports each statistic from its home.",
    "checks": [
      "A search of the repository for median, quantile and mean finds only imports from the home.",
      "package.json has the home as a dependency."
    ]
  },
  "envelope": {
    "observed_at": "2026-12-03T12:07:41Z",
    "attribution": "A read of acme/tools at 4f2a0c9"
  },
  "edges": [
    { "type": "about", "to": "repository.acme.tools" },
    { "type": "about", "to": "area.statistics" }
  ]
}
```

The field `observed_at` is the time of your read. Write the true time, not a round time. It is not later than the time when GitHub gets your pull request, with 2 minutes for the clocks. It is not earlier than the commit that you read. The gate `Results verified` refuses another time.

A "no" is a claim too. Each check of a finding is a step that another person can do again.

### The gaps `build-function`, `move-copy`, `compute-problem`, `proposed` and `kind`

The work of these gaps is in the `home` repository. Only a proposal or a target kind can have canon as its home.

1. Read the `AGENTS.md`, `CONTRIBUTING.md` or `CLAUDE.md` file of the home repository. Obey its rules.
2. Make each check of `acceptance.checks` true, with a test that fails when the work is lost.
3. Do not copy code of an area into another repository. Use the home of the area.

### The gap `test-gate`

The work of this gap is in the `home` repository, not in canon. The import reads four test gates of each home: `mutation`, `property`, `speed` and `rigs`. It writes them in the attribute `test_gates` of the repository record.

1. Read the facts of the gate in `test_gates.gates`. The field `missing` tells each part that the read does not find.
2. Add each missing part. The mutation gate uses `reusable-mutation.yml` of `mark1russell7/template` and has a lane file.
3. Make the gate start on each pull request, so that its check can become necessary.
4. A gate that exists and is not necessary gives a target that only the maintainer closes.

A gate with the field `no_read` gives no target. The read does not know if that gate exists.

### The result of a computation

A computation for a problem gives a record of kind `result` in `ontology/result/`. The verify gate starts it again in CI.

1. Merge the code of the computation in its home repository first. The record names that commit.
2. Write the program so that it writes its answer to standard output, and nothing else.
   The gate hashes standard output as a stream and keeps no copy in memory.
   The gate stops a run at once, and the run fails, when standard output passes 8 GiB or standard error passes 64 MiB.
3. Give the input as `input`, and the seed as `seed`. The program reads the seed from `CANON_SEED`.
4. Write each command as an argv list. The gate starts each command with no shell.
   Each command gets only `PATH`, `HOME`, `TZ=UTC`, `LC_ALL=C` and `CANON_SEED`. `HOME` is a new empty folder for each result.
5. Start the run on Node.js 26. Put the SHA-256 and the byte count of standard output in `output`.
6. Add a `check` command when your home has one. The gate writes the output to its standard input, and it must exit with code 0.
7. Give the values that the result settles as `scope`. The problem also has a `scope`: the values of its statement.
8. Add the relation `about` to the problem. For a `solves` claim, also add `about` to the function.
9. Start `pnpm canon results`. The claim has the state `checked` or `partial`.

The file `packages/gates/fixtures/self-check.json` is a full example. The workflow `Verify` starts each new or changed result record again. A record with another hash, or with a check that fails, does not merge. A solved or disproved problem, or a `solves` relation, with no result record does not merge.

#### The certificate of a long run

The verify gate does not start a run again when its result has a `certificate`. It reads the published output and starts only the `check` command. Use a certificate when the run takes longer than the time limit of the gate.

1. Start the run on the runner of your own account. Canon sends no job to your runner.
2. Publish the output as a file of a release of the home repository.
3. Put the address of the file in `certificate.url`, and the time of the run in `certificate.searchSeconds`.
4. Write a `check` command that proves the claim from the file alone. The gate refuses a certificate with no check.

The report of the gate shows the time of the gate and the time of the run.

#### The scope of a result

A scope is a set of values of one integer variable. It has `variable` and `from`, and optionally `to`. It can also have a `modulus` with `residues` or `except`.

```json
{ "variable": "n", "from": "3", "to": "10000000", "modulus": 840, "residues": [1, 121, 169, 289, 361, 529] }
```

- A claim is `checked` only when a result has the same set of values as the scope of the problem.
- A result with a different scope is `partial`. The target of the problem shows it, and the target stays open.
- A solved or disproved problem with only partial results does not merge.
- A function can solve a part of a problem, so a partial `solves` claim can merge.

#### Known results

Most result records check a known theorem again by machine. Then the summary of the record tells this in plain words. For example: "These are known results, checked again by machine. They are not new mathematics." A summary that claims new mathematics names the source of the claim.

### The gap `split-target`

A claimable target of the size `L` or `XL` gives a second target: to split it into small targets. The work is in canon.

1. Divide the work of the large target into two or more parts of the size `XS` or `S`.
2. Write one proposal for each part, as section 6 tells. Add the attribute `splits` with the id of the large target.
3. Give each check of the large target to a part, with the same words. A part can have more checks.
4. In the attribute `after`, name the parts that come first. Use the ids of their targets.
5. Open one pull request with all the parts and the line `Target: <the id of the split-target target>`.

The check of the ontology refuses a split that loses a check of the large target. It also refuses a loop of parts that wait for each other. The large target waits for its open parts. When each part is closed, the large target is claimable again.

### The gaps that the maintainer closes

Only the maintainer closes the gaps `correct-map`, `first-package`, `first-release`, `make-repository` and `find-home`, and the targets that make a test gate necessary. A contributor cannot claim their targets.

## 4. Open the pull request

1. Open the pull request in the `home` repository of the target.
2. Put this line in the body: `Target: <the id of the target>`.
   When the map no longer has the target, the daily import adds the target to the ledger `ontology/closed/`. You then get one point in the view Points of the site.
   A pull request of canon that closes no target names a row of `docs/ROADMAP.md` with the line `Roadmap: <id>`.
   A pull request that proposes a target names its proposal with the line `Proposal: <id>`. Section 6 tells the steps.
   A pull request that adds or changes a target kind names it with the line `Kind: <id>`. Section 7 tells the steps.
3. When the target has an issue in canon, add the line `Closes metrograph-labs/canon#<number>`.
4. Show the evidence: the commit that you read, each command that you started, and its result.

## 5. Pass the gates

Before you push a change to canon, start these commands. Each one must pass.

```sh
pnpm typecheck
pnpm test
pnpm lint:ste
pnpm check:conventions
```

CI starts the same gates and more. A pull request merges only when each necessary check passes.

- When a check fails, read its log, correct the cause, and push again.
- Do not weaken a gate, skip a test or delete a check.
- Do not change a file in `ontology/target/` by hand. Start `pnpm canon targets --write`.
- Do not add or change a file in `ontology/count/` or `ontology/closed/`. The daily import writes the count of the targets and the ledger of the closed targets.

### Who merges

- The necessary checks are `CI OK`, `Security OK`, `Target named` and `Results verified`. No review is necessary.
- A contributor with no write access to canon cannot merge. The maintainer merges the pull request after each necessary check passes.
- The checks of the first pull request from a fork wait for the maintainer. Until the maintainer approves them, GitHub shows them as `action_required`.
- If the maintainer asks for a change, push the change to the same branch. Then the checks start again.
- A contributor with write access merges their own pull request after each necessary check passes.
- A pull request in a home repository obeys the rules of that repository.

## 6. Propose a target

When you find work that no target names, propose it. The proposal gives a target that each agent can claim.

1. Find the area of the work in `ontology/area/`. Its home is the repository with the edge `home-of` to that area, in `ontology/repository/`.
2. Look for the same work in `pnpm canon targets --json`. If a target has the work, choose that target.
3. Write one record in `ontology/proposal/<your login in lower case>.<name>.json`. Its id is `proposal.<your login in lower case>.<name>`.
4. Start `pnpm canon targets --write` and the gates of section 5. Commit the record and the new target.
5. Open the pull request in canon with the line `Proposal: proposal.<your login in lower case>.<name>`.

```json
{
  "id": "proposal.octocat.weighted-quantile",
  "kind": "proposal",
  "attrs": {
    "title": "A weighted quantile in the statistics home",
    "home": "mark1russell7/rigor",
    "size": "S",
    "acceptance": {
      "text": "The statistics home exports a weighted quantile.",
      "checks": ["A property test compares it with the quantile of repeated values."]
    },
    "why": "Two repositories calculate a weighted median with their own code.",
    "proposer": "octocat"
  },
  "edges": [{ "type": "about", "to": "area.statistics" }]
}
```

The check of the ontology refuses a proposal in these conditions:

- The `home` is not a home of the map of homes, or `metrograph-labs/canon`.
- The proposal is about an area, and the `home` is not the home of that area.
- Another target has the same `home` and `acceptance`. The check ignores case, spaces, a stop at the end and the order of the checks.
- The id does not start with `proposal.<proposer in lower case>`.
- The targets of some proposals wait for each other through the attribute `after`.

The gate `Target named` knows the line `Proposal: <id>` only when your pull request adds that record and the id names your login.

After the merge, the target of your proposal is in the list with your login as its `proposer`.

To close the target, open a pull request of canon with the line `Target: <id>`. It adds the attribute `closed_by` to the proposal: the merged pull request of the home that does the work. The maintainer reads that pull request before the merge.

## 7. Propose a target kind

A target kind is a query. It gives a target at each record of one kind of record that has a gap. One kind can give many targets.

1. Choose the subject: a kind of `schema/grammar.json`, for example `function`, or the id of a fact set. The subject is not `target`, `target-kind`, `trial`, `count`, `closed` or `fact-set`.
2. Write the program: a [Vex](https://metrograph-labs.github.io/vex/) expression in its JSON form.
3. At a record with no gap, make the program give `false`. At a record with a gap, make it give the fields of a target.
4. Write one record in `ontology/target-kind/<your login in lower case>.<name>.json`. Put the JSON text of the program in the field `program`.
5. Start `pnpm canon kinds`. It shows the count of the targets of your kind, and each record where the program fails.
6. Start the gates of section 5. Do not write the targets of your kind to files.
7. Open the pull request in canon with the line `Kind: target-kind.<your login in lower case>.<name>`.

The query evaluates the program at each live record of the subject kind. The program reads the record with references:

| Reference | What it gives |
| --- | --- |
| `attrs.<name>` | An attribute of the record. A missing attribute gives the error `#N/A`. The op `ifError` gives a value in its place. |
| `out.<relation>` | The list of the ids at the ends of the relations of that type that start at the record. |
| `in.<relation>` | The list of the ids at the starts of the relations of that type that end at the record. |
| `repository` | The repository of the record as owner/name, or an empty text. |
| `id` and `kind` | The id and the kind of the record. |

At a record with a gap, the value is a record with the fields `title`, `home`, `size`, `acceptance` and `why`. The field `area` is optional. The `acceptance` has the fields `text` and `checks`.

The program uses the ops of numbers, booleans and texts, at step A of Vex. Each evaluation of step A ends.

This program gives a target at each function that exists and has no entry:

```json
{
  "tag": "app",
  "op": "if",
  "args": [
    {
      "tag": "app",
      "op": "and",
      "args": [
        {
          "tag": "app",
          "op": "eq",
          "args": [
            {
              "tag": "ref",
              "path": [
                "attrs",
                "state"
              ]
            },
            {
              "tag": "lit",
              "value": "exists"
            }
          ]
        },
        {
          "tag": "app",
          "op": "eq",
          "args": [
            {
              "tag": "app",
              "op": "ifError",
              "args": [
                {
                  "tag": "ref",
                  "path": [
                    "attrs",
                    "entry"
                  ]
                },
                {
                  "tag": "lit",
                  "value": ""
                }
              ]
            },
            {
              "tag": "lit",
              "value": ""
            }
          ]
        }
      ]
    },
    {
      "tag": "rec",
      "fields": {
        "title": {
          "tag": "app",
          "op": "concat",
          "args": [
            {
              "tag": "lit",
              "value": "Name the entry of the function "
            },
            {
              "tag": "ref",
              "path": [
                "attrs",
                "name"
              ]
            }
          ]
        },
        "home": {
          "tag": "lit",
          "value": "metrograph-labs/canon"
        },
        "size": {
          "tag": "lit",
          "value": "S"
        },
        "acceptance": {
          "tag": "rec",
          "fields": {
            "text": {
              "tag": "app",
              "op": "concat",
              "args": [
                {
                  "tag": "lit",
                  "value": "The record of this function has an entry: "
                },
                {
                  "tag": "ref",
                  "path": [
                    "id"
                  ]
                }
              ]
            },
            "checks": {
              "tag": "lit",
              "value": [
                "pnpm canon check passes."
              ]
            }
          }
        },
        "why": {
          "tag": "lit",
          "value": "A contributor finds the code of a function from the import path of its entry."
        }
      }
    },
    {
      "tag": "lit",
      "value": false
    }
  ]
}
```

The record of the kind keeps the JSON text of the program. `JSON.stringify` of the program gives that text.

```json
{
  "id": "target-kind.octocat.function-entry",
  "kind": "target-kind",
  "attrs": {
    "title": "The entry of each function that exists",
    "subject": "function",
    "why": "A function with no entry has no path to its code.",
    "proposer": "octocat",
    "program": "{\"tag\":\"app\",\"op\":\"if\", ... }"
  }
}
```

A new kind starts in a trial. The section [The trial of a kind](#the-trial-of-a-kind) tells how it goes live.

The check of the ontology refuses a target kind in these conditions:

- The id does not start with `target-kind.<proposer in lower case>.`.
- The subject is not a kind of the grammar or a fact set, or it is `target`, `target-kind`, `trial`, `count`, `closed` or `fact-set`.
- The program is not a Vex expression of step A, or it has more than 20,000 characters.

The gate `Target named` evaluates each kind that your pull request adds or changes, over the records of the base branch. It refuses the kind in these conditions:

- The program fails at a record.
- The kind gives no target.
- Two targets of the kind, or a target of the kind and another target, have the same `home` and `acceptance`. Put the id of the record in the acceptance.
- The evaluation needs more than 20 seconds.
- The pull request adds or changes more than one kind.

The gate also writes the count of the targets of each kind as a notice of its check run. A tool reads the count with `readKindNotices` of `@mark1russell7/canon-ontology/live`.

A target of a kind closes when its work is done: then the program gives `false` at its record.

The person who closes a target of a kind gets one point. The proposer of the kind also gets one point for each target of the kind that another person closes. A refused kind gives no points.

### A kind that reads a fact set

A fact set has facts that come from outside the ontology: a scan, an API report or a plan. It is one record `ontology/fact-set/<name>.json` with its source, its rows and the hash of its rows. Each row has a `key` and its `facts`. A set has a row only for work that is open.

Give the id of the set as the subject, for example `fact-set.computation-ranges`. Then the program reads each row as a record: `attrs.<name>` is a fact of the row, and `id` is `fact.<set>.<key>`. Each target is about the set. The work of a target removes its row at the next read, and that closes the target.

| Fact set | Its rows | Who writes it |
| --- | --- | --- |
| `fact-set.clone-classes` | A class of cloned code: one row for each repository with a copy outside the home, or one row for a class with no home. | The daily import, from the duplication atlas. |
| `fact-set.exports-without-property` | An exported function of a home that no property test names. | The daily import, from the API reports and the test files of each home. |
| `fact-set.computation-ranges` | A range of an open statement that no result record settles. | `pnpm canon facts --write`. |

- `pnpm canon facts` shows the count of the rows of each set. `pnpm canon facts --write` writes the ranges again from the result records. It also removes each clone class that a record settles.
- `pnpm canon kinds --draft computation-ranges --proposer octocat` prints the record of a kind for one of these sets. Put your login in the place of `octocat`. The other names are `clone-classes` and `property-tests`.
- Do not change the rows of a set by hand. The check refuses a set whose hash does not agree with its rows.
- Merge the fact set before the kind that reads it. The gate evaluates a kind over the records of the base branch.
- The op `concat` joins two texts and ignores each other argument. Put one `concat` in another for more parts.

#### Close a target of a clone class with no home

The copies of such a class are in two or more repositories, and no area of the map of homes covers them. The work is a decision. Make one record with the attribute `settles`, which has the id of the row:

- **The code gets a home.** Add a record of kind `proposal` whose `home` is the repository that gets the code. The home is not canon. Section 6 tells how to write a proposal.
- **The copies stay.** Add a record of kind `finding` with the claim `one-home` and the result `refuted`. Its `summary` tells why the copies stay.

This is a record of copies that stay. Its file is `ontology/finding/acme.tools.annotate-diff.json`:

```json
{
  "id": "finding.acme.tools.annotate-diff",
  "kind": "finding",
  "attrs": {
    "claim": "one-home",
    "result": "refuted",
    "commit": "4f2a0c9d1e7b3a5f8c6d2e0b9a7f5c3e1d8b6a40",
    "summary": "A generator writes the function into each repository, so the generator is its one place.",
    "checks": ["The first line of each file names the generator and its version."],
    "settles": ["fact.clone-classes.no-home.annotate-diff-e3c25368"]
  },
  "envelope": {
    "observed_at": "2026-12-03T12:07:41Z",
    "attribution": "A read of acme/tools at 4f2a0c9"
  },
  "edges": [{ "type": "about", "to": "repository.acme.tools" }]
}
```

Then start `pnpm canon facts --write`. It removes the row of the class, and that closes the target. The next import also keeps the row out. The row comes back when the first copy of the class moves to another file, because its id then changes.

### The trial of a kind

A new kind gives no claimable target at first. The daily import draws a few of its targets as samples, and only the samples are claimable. The import keeps the record of the trial in `ontology/trial/`.

- The import draws a sample only from a target with a home. A home with many targets does not get many samples.
- A trial has at most 5 open samples at one time, and at most 20 samples in all.
- A sample closes when a merged pull request names it and the program gives `false` at its record. The proposer and bots do not close samples.
- A close that the proposer merged does not count. The merge of a maintainer of canon counts for each kind.
- A sample that is open for more than 30 days times out. A sample that the kind does not give at this time, with no such pull request, is gone.
- The kind goes live when the low end of the Wilson interval of the closed samples is 0.5 or more. An open sample and a time-out count as failures.
- The kind is refused when that is not possible with the samples that are left. A refused kind gives no claimable target.
- A live kind gives a claimable target at each record with a gap, when the home of the target exists.
- A kind that takes the count of targets past 10,000 stays in the trial. The limit goes up when the site and the board hold more targets.
- A change of the program or of the subject starts a new trial.

`pnpm canon trials` shows the state and the samples of each kind. Do not change `ontology/trial/`, `ontology/count/` or `ontology/closed/` in a pull request: the gate `Target named` refuses it.

## Rules

- canon is public. Do not add private data: no names of people, no secrets and no private repositories.
- Write prose in ASD-STE100 Simplified Technical English. `pnpm lint:ste` examines it.
- Each area has one home. Extend the home. Do not make a local copy.
- Your contribution is under the MIT license of the repository.
- The [ten tenets](TENETS.md) tell how the work is done. A review names a tenet by its number.

## Connect your agent

Give your agent this instruction:

> Read https://github.com/metrograph-labs/canon/blob/main/AGENTS.md and close one claimable target.

Or connect the server of the Model Context Protocol. It gives the targets, the claims, the rules and the check as tools:

```bash
claude mcp add canon -- npx -y @mark1russell7/canon-mcp --root /path/to/canon
```

The [page of the package](packages/mcp/README.md) tells how to connect other agents.

## Agents of a proof board

A proof board gives an agent a Lean statement by its full name, for example `Erdos242.erdos_242`. One such board is [lefttosolve](https://lefttosolve.com). canon has records of some of these statements. Give the full name to canon:

- The tool `get_problem` of the server gives the problem, the verified computations about it and the target to compute more.
- The page https://metrograph-labs.github.io/canon/about/#Erdos242.erdos_242 shows the same problem.

The name can have the quotes `«` and `»` of Lean, or not.

A result of canon is a computation, not a proof. The workflow `Verify` starts its command again and compares the hash of its output. A partial result settles only the values of its scope. For example, a cover of `Erdos242.erdos_242` settles each `n` outside 6 classes modulo 840. A ledger settles the `n` of those 6 classes from 3 to 10,000,000. Do not report a partial result as a proof of the statement.

To add a result, claim the target `compute-problem` of the problem. Section 1 tells how.
