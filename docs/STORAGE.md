# The storage of the ontology

This file is the design of the storage of canon for 1,000 to 1,000,000 targets. The measures come from the workflow `rungs.yml`. It grows the real records with seeded copies to each rung.

## The decision

1. **Git keeps the source.** The source is the grammar, the records that people write, the kinds, their trials and the results with their certificates. Each record is one JSON file.
2. **The target query makes the targets of a kind.** It does this work at each read. No commit has them.
3. **The site publishes an index of the targets.** The index is a set of files with content hashes. A reader with no checkout reads the index and not the source.
4. **A gate builds the index again.** The same records give the same bytes, so `pnpm canon index --check <folder>` compares each file.
5. **The claims stay on the target board of GitHub.** An issue has one writer for each change.
6. **The ledger keeps the closed targets.** A closed target has one record in `ontology/closed/`. The daily import writes it. The points, the done number and the cups of the globe read these records.

## The measures

The first rungs started before the query had an index of its relations. Each time is one process on a runner of CI.

| Measure | 1,000 targets | 10,000 targets | 100,000 targets |
| --- | --- | --- | --- |
| A read that computes the targets, before | 0.57 s | 38 s | over 30 minutes |
| `canon check` | | 1.4 s | 4.4 s |
| `git add` of all records | | | 12.9 s |
| `git clone --depth 1` | | | 7.1 s |
| The pack of git | | | 52 MiB |
| The JSON of the records | 2.6 MiB | | 168 MiB |
| The build of the site | 10.8 s | 16 s, 1.9 GiB | 536 s, 9.7 GiB |
| The largest file of the site | | 23.4 MiB | 141.6 MiB |
| The page, from its open to its scene | 5.6 s | 6.8 s | no scene in 60 s |

Two causes gave almost all of the cost. The query read all relations to find the relations of one record. The site put each record in its scripts.

After the fix, the query reads each relation from a map that it builds one time. The site keeps its records in data files. These are the measures of one CI run on 2026-12-22 with the two changes. A second run took up to two times as long:

| Measure | 1,002 targets | 3,015 targets | 9,969 targets |
| --- | --- | --- | --- |
| `canon targets --json` | 0.48 s, 216 MiB | 0.81 s, 255 MiB | 1.19 s, 376 MiB |
| `canon check` | 0.54 s, 210 MiB | 0.83 s, 226 MiB | 1.09 s, 290 MiB |
| `canon index` | 0.52 s, 219 MiB | 0.87 s, 254 MiB | 1.29 s, 364 MiB |
| The tools of the MCP server | 0.63 s, 218 MiB | 1.24 s, 285 MiB | 2.15 s, 518 MiB |
| `git clone --depth 1` | 0.14 s | 0.40 s | 0.70 s |
| The JSON of the records | 2.9 MiB | 8.6 MiB | 28.2 MiB |
| The build of the site | 8.7 s, 481 MiB | 9.5 s, 546 MiB | 10.6 s, 696 MiB |
| All files of the site | 6.2 MiB | 15.6 MiB | 48.2 MiB |
| The largest file of the site | 0.7 MiB | 0.7 MiB | 0.8 MiB |
| The page, from its open to its scene | 3.0 s | 3.8 s | 4.8 s |

The rung of 100,000 targets has no new measure yet. On a shared computer, the query needs 3 s to 8 s there. That number is not a measure of CI.

The index of 100,000 targets has 208 files and 114 MiB. A read by home and state gets 4 files and 0.7 MiB.

## The site

The scripts of the site have the boxes of the map and the count of each stack. They have no record and no target, so their size does not grow with the targets.

The build writes the rest into small files, and a page reads only the files that it shows:

| File | Content | Read by |
| --- | --- | --- |
| `data/records/<count>/<n>.json` | Approximately 40 records or fewer, with their relations. The hash of the id gives `n`. | A link to a record, and an open row |
| `data/rows/<hash>/<n>.json` | 500 rows of open targets, stack by stack | A list of targets |
| `data/points.json` | The points of each person, from the ledger | The view of the points |
| `data/targets/` | The target index | A reader with no clone |

A search of a list reads each file of rows of that list. The rung driver compares the target index of each build with the records.

## The ledger of the closed targets

A target leaves the map when its gap is closed, so its record goes away. The ledger keeps what the points need: the target, its size, its home, the pull request, the author and the commit of the change.

The daily import compares two maps: the targets of the last import and the targets of this import. The history of git gives each target file that left the map. The index of the last import gives the targets of the kinds, because they have no file.

A target gets a record only when a merged pull request names it in the line `Target: <id>`. The first merge gets the target. A target that left the map with no such pull request gets no record.

The import refuses a run when the search of GitHub fails, so a fault gives no gap in the ledger. The next import finds the same targets again.

One limit stays. A target of a kind that comes and goes between two imports has no file and no index, so the ledger does not get it.

## The laws

Three rungs or more give a law of each cost over the count of targets. The forms are a constant, a logarithm, a line and a power. The form with the smallest error at a rung that its fit did not see wins. The rounds give an interval of 95%.

The gate of `rungs.yml` holds the growth of each law at the largest rung. A growth of 1 is linear, and the limit is 1.3. The first query had a growth of 2.3, so this gate refuses it.

Each rung has its own computer of CI. Two runs of the same `git add` took 1.1 s and 2.3 s at 10,000 targets. Thus the limit of a time is higher: 1.6 for rungs from 1,000 to 10,000 targets, and 1.45 to 100,000.

A law gives a cost at a count that no run measured. The table marks that cost, because no measure confirms it.

On 2026-12-22 the largest growth of a size was 1.03, for the bytes that `canon targets --write` prints. The largest growth of a time was 1.32, for `git add` in a run with a slow computer.

### The rung of 1,000,000 targets

The laws also tell which step stops first at 1,000,000 targets. They compare each cost with the limits of a standard runner: 30 minutes for a step, 16 GiB of memory and 14 GiB of disk.

The driver has a time budget. A step with a fault does not start again in the next round. A step with no time or no disk left gives a line with its reason. Thus a rung of 1,000,000 targets gives a line for each step.

The laws of the rungs to 10,000 targets show the MCP tools as the first stop, with approximately 33 GiB of memory. The build of the site needs approximately 23 GiB there. No run of 1,000,000 targets measured these two costs.

Those rungs measured a server that read all of the records again at each call of a tool. The server keeps its last read while no file changes. Each call looks at the size, the inode and the times of each file, and reads no contents. A changed file gives a new read, so a pull of the clone shows at once. No rung measured the server with this change. The next run of the rungs gives its new law.

## The index

| File | Contents |
| --- | --- |
| `index.json` | The format, the hash of the source, the count of the targets, and the SHA-256 of each other file |
| `facets/<facet>.json` | For each value of the facet, the numbers of its targets as ranges |
| `targets/<chunk>.json` | 500 targets, in the order of the target query |

The facets are the gap, the home, the area, the size, the state, the target kind and `after`. The facet `after` is the graph of the targets: its value is a target that comes first. `readTargetIndex` gets only the facets of its filters and the chunks of its answer. It compares the hash of each file, so files of two builds give an error and not a wrong answer.

The index has no text search. A search of words reads the titles that the page has. For more words, `@mark1russell7/text/bm25` ranks the texts of the chunks with no server.

## The options

| Option | For | Against |
| --- | --- | --- |
| Derived files of the targets in git | A reader needs no query | At 100,000 targets, one folder has 100,000 entries. Each import writes a new tree object of 11 MB. The recursive tree API of GitHub stops at 100,000 entries. |
| One SQLite file in git | One read gives each index | A binary file has no review and no merge. Each import adds a full copy to the pack. |
| A database server | Each query is fast at each count | It needs an account, a cost and an operator. A clone alone does not then give the full map. |
| **Records in git, and a derived index on the site** | The source has a review. The index has a gate, and it needs no server. | A reader of the site sees the index of the last deployment. |

## The case against

A critic can say that the index has no necessary user. After the first fix, a clone computes 10,000 targets in less than 1 s, so the index saves almost nothing for an agent with a clone. That is correct. Thus the commands of canon do not read the index, and no command depends on it.

The index is for a reader with no clone. That reader gets a small file and one chunk, and not each record. If no reader uses the index, delete `target-index.ts` and its step in the site build. No record changes.

A second critic can say that one file for each record does not hold at 1,000,000 targets. The law of the records gives approximately 2.8 GiB there, which is more than the size that GitHub recommends. That count needs a second design. The best first step is a pack of the imported records of one home in one file, because no person writes them.

## The limits

- The site of GitHub Pages has a limit of 1 GB. The files of the site grow by approximately 4.8 KiB for each target. Thus they reach the limit at approximately 200,000 targets. No rung measured that count.
- The live globe draws one satellite for each open target. No rung shows its scene at 100,000 targets yet.
- `LIVE_COUNT_LIMIT` stays at 10,000 until a new run measures the rung of 100,000 targets.
