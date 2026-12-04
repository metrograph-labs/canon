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

Each `npm`, `corepack`, `pnpm` and `npx` command of this page has a record of kind `command` in `ontology/command/`. The record gives the memory, the CPUs and the time limit of the smallest computer for the command. The workflow `Commands` starts each command in CI with these limits, and it fails when a command does not fit. Before you start a command on a small computer, read its record.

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
- the files in `ontology/target/`,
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
| `proposer` | The contributor who proposed the work. Only a target of the gap `proposed` has it. |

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

### The gaps `build-function`, `move-copy`, `compute-problem` and `proposed`

The work of these gaps is in the `home` repository. Only a proposal can have canon as its home.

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

### The gaps that the maintainer closes

Only the maintainer closes the gaps `correct-map`, `first-package`, `first-release`, `make-repository` and `find-home`, and the targets that make a test gate necessary. A contributor cannot claim their targets.

## 4. Open the pull request

1. Open the pull request in the `home` repository of the target.
2. Put this line in the body: `Target: <the id of the target>`.
   When the map no longer has the target, you get one point on the page About of the site.
   A pull request of canon that closes no target names a row of `docs/ROADMAP.md` with the line `Roadmap: <id>`.
   A pull request that proposes a target names its proposal with the line `Proposal: <id>`. Section 6 tells the steps.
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
- Do not add or change a file in `ontology/count/`. The daily import writes the count of the targets.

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

The gate `Target named` knows the line `Proposal: <id>` only when your pull request adds that record and the id names your login.

After the merge, the target of your proposal is in the list with your login as its `proposer`.

To close the target, open a pull request of canon with the line `Target: <id>`. It adds the attribute `closed_by` to the proposal: the merged pull request of the home that does the work. The maintainer reads that pull request before the merge.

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
