# The storage of the ontology

This file is the design of the storage of canon for 1,000 to 1,000,000 targets. The measures come from the workflow `rungs.yml`. It grows the real records with seeded copies to each rung.

## The decision

1. **Git keeps the source.** The source is the grammar, the records that people write, the kinds, their trials and the results with their certificates. Each record is one JSON file.
2. **The target query makes the targets of a kind.** It does this work at each read. No commit has them.
3. **The site publishes an index of the targets.** The index is a set of files with content hashes. A reader with no checkout reads the index and not the source.
4. **A gate builds the index again.** The same records give the same bytes, so `pnpm canon index --check <folder>` compares each file.
5. **The claims stay on the target board of GitHub.** An issue has one writer for each change.
6. **GitHub Pages keeps the pages of the site.** The files that a page reads on demand have gzip, and the browser unpacks them. A gate holds room for ten times the targets of today.
7. **The ledger keeps the closed targets.** A closed target has one record in `ontology/closed/`. The daily import writes it. The points, the done number and the cups of the globe read these records.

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

After the fix, the query reads each relation from a map that it builds one time. The site keeps its records in data files. These are the measures of one CI run on 2026-12-24 with the two changes:

| Measure | 937 targets | 2,950 targets | 10,087 targets |
| --- | --- | --- | --- |
| `canon targets --json` | 0.82 s, 207 MiB | 0.68 s, 248 MiB | 1.51 s, 381 MiB |
| `canon check` | 0.92 s, 211 MiB | 0.72 s, 226 MiB | 1.37 s, 291 MiB |
| `canon index` | 0.87 s, 218 MiB | 0.77 s, 253 MiB | 1.70 s, 365 MiB |
| The tools of the MCP server | 1.01 s, 217 MiB | 0.84 s, 243 MiB | 1.98 s, 354 MiB |
| `git clone --depth 1` | 0.17 s | 0.26 s | 1.17 s |
| The JSON of the records | 2.3 MiB | 8.0 MiB | 28.3 MiB |
| The build of the site | 9.3 s, 483 MiB | 12.4 s, 891 MiB | 68.4 s, 1,118 MiB |
| All files of the site | 5.7 MiB | 15.2 MiB | 48.7 MiB |
| The largest file of the site | 0.7 MiB | 0.7 MiB | 0.8 MiB |
| The page, from its open to its scene | 4.0 s | 3.8 s | 5.3 s |

The real records had 5,975 targets on that day, most of them rows of fact sets. Thus the rungs of 1,000 and 3,000 targets were not possible with all of the rows. The driver keeps the first 40 rows of each fact set, and it then adds the copies. The gate refuses a rung that is more than 25% away from its goal.

The build of the site had a third cause at 10,087 targets. The import policies read all records again for each repository. On one shared computer, that was 23 s of a build of 27 s. The policies come from one read of the records at this time, and the same build takes 4 s there. In CI, the next run of that day took 12.2 s and 717 MiB at 10,087 targets.

These are the measures of run 52573383717 of 2026-12-29, on the runner `ubuntu-latest`, with two rounds. Each step holds, and the gate of the laws passes:

| Measure | 1,089 targets | 3,080 targets | 9,958 targets |
| --- | --- | --- | --- |
| `canon targets --json` | 0.66 s, 214 MiB | 0.82 s, 253 MiB | 1.42 s, 344 MiB |
| `canon check` | 0.72 s, 217 MiB | 0.89 s, 231 MiB | 1.49 s, 279 MiB |
| `canon count --json` | 0.64 s, 206 MiB | 0.78 s, 228 MiB | 1.32 s, 283 MiB |
| The board | 0.65 s, 206 MiB | 0.76 s, 227 MiB | 1.34 s, 282 MiB |
| `canon index` | 0.71 s, 222 MiB | 0.88 s, 251 MiB | 1.76 s, 325 MiB |
| The tools of the MCP server | 0.77 s, 222 MiB | 1.01 s, 241 MiB | 2.12 s, 319 MiB |
| `git clone --depth 1` | 0.28 s | 0.40 s | 0.99 s |
| The build of the site | 9.29 s, 501 MiB | 8.48 s, 556 MiB | 12.24 s, 708 MiB |
| All files of the site | 6.8 MiB | 16.7 MiB | 51.0 MiB |
| The page, from its open to its scene | 3.40 s | 3.78 s | 5.61 s |

The first runs of CI with the rung of 100,000 targets are from 2026-12-29. Run 52601565265 is from before the repair of the build of the site, and run 52613827135 is from after it. Each step holds at each rung in the two runs.

These are the measures of run 52660436879 of 2026-12-30, with three rounds. Each step holds at each rung. The gate of the laws passed, but its rounds of `git gc` were not equal. The section "The time of `git gc`" tells why. Run 52727651596 has equal rounds. Its gate also passed: 99 laws are within, no law is above, and the gate cannot decide 11. The table has the measures of the first run:

| Measure | 1,089 targets | 9,958 targets | 30,049 targets | 99,915 targets |
| --- | --- | --- | --- | --- |
| `canon targets --json` | 0.49 s, 219 MiB | 1.69 s, 349 MiB | 2.34 s, 530 MiB | 6.26 s, 1,140 MiB |
| `canon check` | 0.53 s, 213 MiB | 1.72 s, 283 MiB | 2.29 s, 439 MiB | 5.93 s, 1,014 MiB |
| `canon count --json` | 0.47 s, 207 MiB | 1.56 s, 285 MiB | 2.13 s, 437 MiB | 5.68 s, 992 MiB |
| The board | 0.48 s, 207 MiB | 1.57 s, 284 MiB | 2.09 s, 428 MiB | 5.62 s, 969 MiB |
| `canon index` | 0.51 s, 219 MiB | 1.97 s, 326 MiB | 2.79 s, 525 MiB | 7.75 s, 1,163 MiB |
| The tools of the MCP server | 0.56 s, 220 MiB | 2.44 s, 320 MiB | 3.77 s, 571 MiB | 11.05 s, 1,488 MiB |
| `canon targets --write`, one round | 0.55 s, 210 MiB | 2.11 s, 293 MiB | 2.80 s, 539 MiB | 9.47 s, 1,314 MiB |
| `git add`, one round | 0.14 s | 2.40 s | 5.38 s | 21.04 s |
| `git gc` of the new records, the round on the repository | 0.18 s | 4.48 s | 11.04 s | 53.39 s |
| `git gc` of a packed repository | 0.03 s | 0.16 s | 0.41 s | 1.29 s |
| `git clone --depth 1` | 0.15 s | 1.46 s | 3.08 s | 10.16 s |
| The pack of git | 1.9 MiB | 9.7 MiB | 25.1 MiB | 77.3 MiB |
| The JSON of the records | 2.9 MiB | 29.4 MiB | 89.4 MiB | 298.2 MiB |
| The build of the site | 8.65 s, 504 MiB | 10.48 s, 719 MiB | 16.20 s, 1,179 MiB | 24.72 s, 2,643 MiB |
| All files of the site, with gzip | 3.8 MiB | 20.0 MiB | 58.4 MiB | 184.5 MiB |
| The largest file of the site | 767 KiB | 769 KiB | 818 KiB | 1.2 MiB |
| All scripts of the site | 724 KiB | 724 KiB | 724 KiB | 724 KiB |
| The page, from its open to its scene | 3.06 s | 4.74 s | 4.72 s | 7.26 s |

The computer of the rung of 10,000 targets was slower than the three others in that run. So its times are high, and its sizes and its memory are not.

The repair of the build changes only the site. These are its costs before the repair, in run 52601565265:

| Measure | 1,089 targets | 9,958 targets | 30,049 targets | 99,915 targets |
| --- | --- | --- | --- | --- |
| The build of the site | 9.37 s, 491 MiB | 10.32 s, 729 MiB | 14.52 s, 1,290 MiB | 123.02 s, 3,291 MiB |
| All files of the site | 6.8 MiB | 51.0 MiB | 151.7 MiB | 502.4 MiB |
| The largest file of the site | 755 KiB | 769 KiB | 1.9 MiB | 6.2 MiB |
| All scripts of the site | 774 KiB | 1.3 MiB | 2.5 MiB | 6.7 MiB |
| The page, from its open to its scene | 3.72 s | 5.93 s | 6.79 s | 20.65 s |

The sizes of the site in that table are from before the files with gzip. Run 52613827135 is from after the repair and before gzip. Its build took 23.12 s with a peak of 3,062 MiB at 99,915 targets.

A profile of the old build shows the cause. On one shared computer, the function `canonOf` used 19 s of a build of 40 s at 99,915 targets. For each record it made a new copy of the list of all records of the same kind. The function adds to one list at this time, and it needs 0.12 s in CI at that rung. The section "The site" tells the repair of the largest file.

Each rung has the step `profile: site build`. It builds the site one more time with the profiler of V8. The artifact of the rung has the 25 functions with the most time in the file `site-build-profile.json`. This step only measures, so it has no law.

Before the folders `ids/` and `words/`, the index of 100,000 targets had 208 files and 114 MiB. With them, it has 608 files and 125.9 MiB, by the count of 2026-12-28. The sizes of the site in the table of 2026-12-24 are from before these two folders.

## The counts of each read

A time changes with the computer. A count of files and rows does not. Thus the first gate of a rung is a count, and the times come second.

The file `packages/gates/data/ontology-shape.json` has the shape of the real records: the records, the attributes, the relations and the sources of each kind. A rung is a seeded copy with that shape. The command `count` compares each rung with its base. It refuses a rung with other counts of records, attributes or relations, or with records that are more than 15% larger or smaller. The file is the record of one day, because an import changes the counts each day.

The file also has the lengths of the texts of each kind, and the same shape for the targets of each rule. The command `count` compares these two with the base. Its first comparison found a fault of the copies: the texts of a repository were 26% shorter than the real texts. A copy has texts of the same lengths at this time.

A rung is not equal to the real ontology in one point. On 2026-12-29 the real ontology had 6,019 targets, and 5,613 of them came from the rows of one fact set. A rung has 40 rows of each fact set, so most of its targets come from records. That makes a rung heavier. On one shared computer, `canon index` passes in a heap of 50 MiB for the real 6,019 targets. A rung of 5,976 targets needs 81 MiB.

Thus the memory of a rung is a high estimate of the memory of the real ontology at the same count.

The command `count` of `rungs-main.ts` makes the rungs in memory, and counts the files and the rows of each read of the target index. The seed of these counts is `rungs-1`. The computer was one shared computer with an AMD Ryzen 9 9950X. The same commit gives the same counts on each computer.

The counts at 1,089 and 9,958 targets are from 2026-12-29, after the repair of the lengths of the texts. The counts at 99,939 targets are from 2026-12-28, before that repair. At 9,958 targets the repair made the index 4% larger, from 12.4 MiB to 12.9 MiB. It also changed the rows of the searches. The calls stayed equal. Thus the sizes and the searches at 99,939 targets are a low estimate.

| Read | Plan | 1,089 targets | 9,958 targets | 99,939 targets |
| --- | --- | --- | --- | --- |
| Open | `index.json` | 1 file, 0 rows | 1 file, 0 rows | 1 file, 0 rows |
| Count of one facet value | `facets/<facet>.json` | 1 file, 11 rows | 1 file, 11 rows | 1 file, 11 rows |
| First page of a list | One chunk | 1 file, 500 rows | 1 file, 500 rows | 1 file, 500 rows |
| Last page of a list | One chunk | 1 file, 89 rows | 1 file, 458 rows | 1 file, 439 rows |
| One target by its id | `ids/<bucket>.json`, one chunk | 2 files, 880 rows | 2 files, 998 rows | 2 files, 994 rows |
| Search of all words of one id | `words/<bucket>.json` for each word, the chunks of the page | 4 files, 1,771 rows | 9 files, 1,513 rows | 11 files, 623 rows |
| Search of a common word | `words/<bucket>.json`, one chunk | 2 files, 913 rows | 2 files, 630 rows | 2 files, 509 rows |
| Files that a change of one claim changes | | 3 files | 3 files | 3 files |
| The full index | | 17 files, 1.4 MiB | 68 files, 12.9 MiB | 608 files, 125.9 MiB |
| Calls of the target query | | 292,746 | 2,544,956 | 26,421,878 |

These reads are the reads of the target index, for a reader with no clone. The MCP server and the commands do not use the index. They hold all records in memory and start the target query. Their costs are in the tables of the times. The row of the calls is the count of that query.

The claims of a target are on the target board of GitHub, so no read of this table gets a claim. A search needs one file for each word, and at most one chunk for each target of its page.

The plan is the list of files that a read gets. No read gets all chunks, so no read is a full scan. In the counts of 2026-12-28, the calls of the target query grow with the power 1.00 of the records. The first query, which read all relations for each record, had the power 2.00 in the same count.

One more count on the same day had 299,957 targets. One target needs 2 files and 994 rows there, and the search needs 12 files and 586 rows. The query has 79,282,769 calls, which is again the power 1.00. No count has 1,000,000 targets: the driver needs approximately 16 GB of memory there, and the shared computer did not have it.

Each read has a limit of files, and of rows for each chunk. The calls have a limit of 1.15 for their growth. The tests of the package `gates` start the rungs of 1,000 and 10,000 targets on each request. Each rung of `rungs.yml` has the same counts in the steps `reads` and `calls`, with the time of each read. These two steps only measure. So their own time and memory have no law, and they are no first stop.

### The times of the reads in CI

These are the times of run 52340052649 of 2026-12-28, on the runner `ubuntu-latest`, with two rounds. Each step of the run holds at the three rungs, and the gate of the laws passes.

| Read | 931 targets | 2,933 targets | 10,031 targets |
| --- | --- | --- | --- |
| Open the index | 0.04 ms | 0.06 ms | 0.05 ms |
| Count of one gap | 0.41 ms | 0.47 ms | 0.41 ms |
| First page of a list | 1.76 ms | 1.73 ms | 1.65 ms |
| Last page of a list | 1.42 ms | 1.53 ms | 0.21 ms |
| One target by its id | 1.93 ms | 1.84 ms | 1.69 ms |
| Search of all words of one id | 2.71 ms | 3.29 ms | 4.04 ms |
| Search of a common word | 2.38 ms | 1.97 ms | 2.77 ms |
| First read of all records | 0.07 s | 0.20 s | 0.45 s |
| A read after no change | 0.03 s | 0.08 s | 0.24 s |
| A read after a change of one claim | 0.03 s | 0.08 s | 0.22 s |

The files of the index are in memory in this step, so these times have no network and no disk. No read of the index grows with the targets, except the search, which gets more files of words.

### The predictions

The predictions of each rung are in `packages/gates/data/rung-predictions.json`. The commit with them came before the first count. A prediction holds when it is within a factor of 1.5.

At the rungs from 1,000 to 100,000 targets, 43 of 51 predictions of the counts hold. These are wrong:

- **The last page of a list.** The prediction was one half of a chunk. The real count is the rest of a division, so it can be each number from 1 to 500.
- **The search at 1,000 targets.** The prediction was 8 files, and the first count was 13. Two words of the id were in one file, and the query got that file again for each word. The query gets each file one time at this time, so the count is 3.
- **The calls of the target query.** The prediction was 150 calls for each target, and the count is 264. The growth is correct, and the constant is not.

The command `laws` scores the predicted times, so each run of `rungs.yml` has that score in its summary. In run 52613827135, 5 of 24 predicted times hold. The predictions stay as they are, and these are the measures next to them:

| Read | Prediction at 10,000 targets | Measure at 9,958 | Prediction at 100,000 targets | Measure at 99,915 |
| --- | --- | --- | --- | --- |
| Open the index | 0.5 ms | 0.04 ms | 1.5 ms | 0.21 ms |
| Count of one gap | 0.5 ms | 0.37 ms | 1 ms | 0.38 ms |
| First page of a list | 6 ms | 1.27 ms | 6 ms | 1.39 ms |
| Last page of a list | 6 ms | 1.08 ms | 6 ms | 1.24 ms |
| One target by its id | 6 ms | 1.34 ms | 6 ms | 1.71 ms |
| Search of all words of one id | 9 ms | 3.11 ms | 8 ms | 4.32 ms |
| Search of a common word | 7 ms | 1.95 ms | 12 ms | 4.25 ms |
| A read after a change of one claim | 150 ms | 204 ms | 1,500 ms | 2,099 ms |

Each wrong prediction at these two rungs was too high. The two times after a change hold, but they were too low by a factor of 1.4. In the slower run 52601565265 that factor was 2.

### The costs that stay linear

- A call of the MCP server looks at the size and the times of each record file. It reads only the contents of the files that changed. At 5,355 files, a second read got no file, and a read after a change of one claim got one file.
- A build makes the full index again. A change of one claim changes 3 files of the index.
- `index.json` has the hash of each other file. It has 55 KiB at 100,000 targets.
- The list of a common word has the number of each target with that word, as ranges.

## The site

The scripts of the site have the boxes of the homes and the areas, and the count of each stack. They have no record, no target and no package. The size of each script stays the same from 1,000 to 100,000 targets.

The build writes the rest into small files, and a page reads only the files that it shows:

| File | Content | Read by |
| --- | --- | --- |
| `data/records/<count>/<n>.json.gz` | Approximately 40 records or fewer, with the first 100 relations of each group. The hash of the id gives `n`. | A link to a record, and an open row |
| `data/rows/<hash>/<n>.json.gz` | 500 rows of open targets, stack by stack | A list of targets |
| `data/boxes/<hash>/<n>.json.gz` | 2,000 boxes of packages, with their parents | The live globe, before its first scene |
| `data/relations/<hash>/<n>.json.gz` | 500 relations of one record that has more than 100 of one type | A press on "Show 500 more" in the panel of that record |
| `data/spaces.json` | The address and the count of each home, area and package | A site that shows the map of another site |
| `data/points.json` | The points of each person, from the ledger | The view of the points |
| `data/targets/` | The target index | A reader with no clone |

Until 2026-12-29, one script had each box of the map, and one record had all of its relations in its own file. At 99,915 targets these two were the largest files of the site: 6.2 MiB for the script. The keys of the new files are the number of the box and the number of the relation. The page has both keys already.

- The hash in a path is the hash of the contents. So a page of one build cannot read a file of a different build.
- The panel of a record shows the full count of each group of relations, and the first 100 of them. Each press gives 500 more.
- The panel of a home shows the same counts as before. A test compares the search, the headers and the counts with the answers of the model at 10,000 targets.
- A still picture of a map with more than 2,000 packages shows the homes and the areas only. The real map has approximately 100 packages, so its still pictures do not change.
- If the page cannot read the boxes, it keeps the still picture and reports the error.

One file still grows in step with the records: `data/spaces.json` has 1.2 MiB at 99,915 targets. Other sites read its format, so a split of it is a change for them too.

A search of a list reads each file of rows of that list. The rung driver compares the target index of each build with the records.

## The store of the pages

A record has no HTML file. Its page is the link `/#<id>`, and the browser makes that page from one file of records. So the address of a page does not tell its store, and a new store breaks no link.

The site had 6,019 targets on 2026-12-29. The columns of the cost are for the targets of that day, ten times and one hundred times. The files with gzip have 9.2 MB today. The law of the rungs gives approximately 135 MB and 1.4 GB for the two other counts. The pages of the providers gave the limits and the prices on the same day.

| Store | Limit of the size | Cost each month: 6,019 targets | 60,190 targets | 601,900 targets | How a page goes stale |
| --- | --- | --- | --- | --- | --- |
| GitHub Pages, plain JSON files | [1 GB for a site, 100 GB of traffic each month, 10 minutes for a deployment][pages] | $0 | $0 | Not possible: 3.2 GB | A deployment replaces all files. A cache keeps a file for 10 minutes. |
| **GitHub Pages, files with gzip, a page made in the browser** | The same limits | $0 | $0 | Not possible: 1.4 GB | The same |
| Cloudflare Pages | [20,000 files, or 100,000 files on a paid plan, and 25 MiB for a file][cf-pages] | $0 | $0 | [$5 or more][cf-price], for approximately 70,000 files | A deployment replaces all files |
| Cloudflare R2, with a domain | [No limit near these sizes][r2] | [$1 for the domain][domain] | $1 for the domain | $1 for the domain | [A cache keeps a file until its end or a purge][r2-public] |
| Backblaze B2 | [No limit near these sizes][b2] | $0 | $0 | $0 | A new upload replaces a file. A cache in front of it has its own time. |

[pages]: https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
[cf-pages]: https://developers.cloudflare.com/pages/platform/limits/
[cf-price]: https://developers.cloudflare.com/workers/platform/pricing/
[r2]: https://developers.cloudflare.com/r2/pricing/
[r2-public]: https://developers.cloudflare.com/r2/buckets/public-buckets/
[domain]: https://porkbun.com/products/domains
[b2]: https://www.backblaze.com/cloud-storage/pricing

- **Cloudflare R2** gives 10 GB, one million writes and ten million reads free each month. More storage is $0.015 for each GB, and $0.0185 from 2027. Its free address is only for tests, so a public site needs a domain. A `.org` domain costs $11.84 for each year at Porkbun, approximately $1 each month.
- **Backblaze B2** gives 10 GB free. More storage is $6.95 for each TB. Its traffic is free up to three times the storage, and then $0.01 for each GB.
- **An old browser.** The page unpacks the files with `DecompressionStream`, which each large browser has from May 2023. An older browser gets a text that tells the cause.
- **The first byte.** Five requests from one computer to each of three files of the live site took 4 ms to 11 ms from the cache. The first request of each file took 29 ms to 165 ms. These are not measures of CI. The other stores need an account, so they have no measure.

### The choice

GitHub Pages with gzip files costs nothing. It needs no new account, no key and no second deployment. The start of the page does not change, because a page reads these files only on demand. The start files have 8.3 KiB at each rung.

At 30,049 targets, the files with gzip have 66.7 MB, and the plain files have 158.3 MB. These sizes come from one shared computer. The size of these files does not change with the computer. The file `runs.json` is different: it has 0.8 MB in a build of CI, and it is empty in a build with no token of GitHub.

These facts change the choice:

- The gate of the size fails. Then the next step is gzip for the chunks of the target index. They have 36.5 MB of the 66.7 MB at 30,049 targets, and gzip makes 2.5 MB of them. The limit is then at approximately 1,000,000 targets. This step changes a public format, so each reader of the index needs a new version first.
- A deployment takes more than 10 minutes, or the traffic is more than 100 GB in a month. Then Cloudflare R2 is the next store, because it has no cost for traffic.

### The switch

The variable `SITE_STORE` of the build gives the store of the files on demand. `compact` is the default, and `plain` gives the JSON files with no gzip. The build writes its store into the site, so the page and its files always agree. The two stores give the same page at the same link.

These files stay plain in each store:

- The HTML pages, the scripts, the styles and the four pictures of the globe. Search engines and the first paint read them.
- `data/targets/`, `data/points.json` and `data/spaces.json`. Readers outside the site get them.

A search engine does not read the part of a link after `#`. So no search engine had a page of one record before this change, and none has it after the change.

### The gate of the size

The file `packages/gates/data/site-size.json` has the size of the site at four rungs, and the size of `runs.json` apart. A law of these sizes predicts the site at ten times the real targets of the commit. The gate fails when the upper end of that prediction is over the limit of the store. The tests of the package `gates` start this gate on each request:

```sh
node packages/gates/src/rungs-main.ts site .
```

On 2026-12-29 the prediction is 112.9 MiB at 60,190 targets, from 109.5 to 116.3 MiB. The limit is 953.7 MiB, which is 1 GB. The site reaches it at approximately 500,000 targets. No rung measured that count. The sizes come from run 52638892269, and its largest rung has 99,915 targets and 183.7 MiB.

The command `laws` starts the same gate with the sizes of its run. It also fails when a size of the run is more than 10% away from the law of the file. Then the file is old, and a person writes the new sizes into it. A request does not build the rungs. So a test of the site compares the real files of each request with the same law. The real site has 64% of the size that the law gives, because a rung is heavier. Thus that test finds files that are two times as large, and the next run of the rungs finds a smaller change.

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

Each comparison with a limit gives one of three answers:

- **within**: the full interval is under the limit.
- **above**: the full interval is over the limit. Only this answer makes the gate fail.
- **cannot decide**: the interval holds the limit. A time or a memory peak with too few rounds for an interval also gets this answer.

Outside the rungs of a law, the error of the law at an unseen rung widens the interval.

In run 52660436879, the growth of 98 laws is within the limit, no law is above, and the gate cannot decide 12. Each of the 12 is a time or a memory peak with one round, or a time of the page. The answer for `git gc` does not stand, because its rounds were not equal.

### The time of `git gc`

An older driver measured `git gc` one time at each rung. The growth was 1.00 in run 52601565265 and 1.74 in run 52613827135, against a limit of 1.45. The records of the two runs are the same. So one measure decided the answer of the gate.

Run 52660436879 measured three rounds at each rung. Its gate gave a growth of 1.07, with an interval of 0.92 to 1.20. That interval is too narrow, because the rounds were not equal. Two rounds packed a copy of the repository, and one round packed the repository of the rung. Git tells the time of each part of its work:

| Part of `git gc` | 1,089 targets | 9,958 targets | 30,049 targets | 99,915 targets |
| --- | --- | --- | --- | --- |
| The full time, on the repository | 0.18 s | 4.48 s | 11.04 s | 53.39 s |
| The full time, on the two copies | 0.28 s, 0.19 s | 2.99 s, 3.38 s | 6.44 s, 6.22 s | 42.31 s, 20.56 s |
| The read of the objects, and the search for similar objects | 0.08 s | 1.58 s | 3.05 s | 9.74 s |
| The write of the pack | 0.03 s | 0.53 s | 1.02 s | 2.88 s |
| The removal of the loose objects, on the repository | 0.03 s | 1.92 s | 5.93 s | 37.16 s |
| The removal of the loose objects, on the two copies | 0.03 s, 0.03 s | 0.38 s, 0.38 s | 0.95 s, 0.95 s | 24.35 s, 3.39 s |

The parts with no second row are from the repository. These are the answers from that run:

| Rounds that count | Growth | Answer at a limit of 1.45 |
| --- | --- | --- |
| All rounds, as the gate read them | 1.07 (0.92 to 1.20) | within, but the rounds are not equal |
| The repository only | 1.01 | cannot decide: one round at each rung |
| The repository only, with no rung of the slow computer | 1.25 | cannot decide |
| The removal of the loose objects only | 1.58 | above |

So no reading of the full time is above the limit, and no equal rounds prove that it is within. In that run, one part grows faster than the targets: the removal of the loose objects. It is 70% of the time at 99,915 targets. The work of all processors was 30 s to 35 s in each round there, so the removal waits for the disk.

An older text of this page told that the search for similar objects grows faster than the targets. These rounds do not show it. On one shared computer, one thread or a smaller search window changed the time by less than 5%.

After that run, the driver does the full work in each round: `git add`, `git commit` and `git gc`, from the same start. The gate refuses a rung with fewer than three equal rounds, so it refuses run 52660436879 at this time. The limit stays at 1.45.

Run 52666276576 has equal rounds at 1,000, 3,000 and 10,000 targets. The growth is 0.87, with an interval of 0.77 to 0.97: within. At 10,000 targets the removal took 0.18 s to 0.24 s in each round, and not 1.92 s.

[Run 52727651596](https://github.com/metrograph-labs/canon/actions/runs/52727651596) of 2026-12-30 has three equal rounds at each rung up to 99,915 targets. This table gives the lowest and the highest of the three rounds:

| Part of `git gc` | 1,089 targets | 9,958 targets | 30,049 targets | 99,915 targets |
| --- | --- | --- | --- | --- |
| The full time | 0.21 s to 0.28 s | 2.60 s to 3.11 s | 7.27 s to 7.30 s | 73.32 s to 85.41 s |
| The read of the objects, and the search for similar objects | 0.09 s | 1.25 s to 1.30 s | 4.13 s to 4.22 s | 22.67 s to 24.43 s |
| The write of the pack | 0.06 s to 0.13 s | 0.52 s to 0.80 s | 1.24 s to 1.25 s | 3.63 s to 4.45 s |
| The removal of the loose objects | 0.02 s | 0.38 s to 0.54 s | 0.80 s to 0.81 s | 42.69 s to 52.34 s |

The growth of the full time is 1.15, with an interval of 1.05 to 1.49. The limit is 1.45, so the gate cannot decide. It does not fail.

The removal has a step between 30,049 and 99,915 targets. The count of targets is 3.3 times larger, and the removal takes 53 to 65 times longer. Each of the three rounds shows it, so the age of the objects is not the cause: each round starts with new objects. The work of all processors is 46 s to 48 s in each round, so the removal waits for the disk. A possible cause is a repository with more loose objects than the memory of the runner can hold. No run proves this cause.

**Who pays this cost.** No read of canon starts `git gc`. The person or the job that commits very many new records at one time pays it, one time. Git starts it in the background after such a commit, when the repository has more than approximately 6,700 loose objects. A clone and a fetch get a pack, so a reader does not pay it. Each later `git gc` took 1.29 s at 99,915 targets.

**Which setting changes it.** `git config maintenance.auto false` stops the start in the background. That is the best choice for a computer that writes a rung and then goes away. The driver uses it for its commits. A repository that stays needs no setting at 99,915 targets, because it pays 73 s to 85 s one time. For more targets, `git maintenance run --task=loose-objects` packs the loose objects in groups. No run measured that command.

On 2026-12-24 the largest growth of a size was 1.04, for the bytes that `canon targets --write` prints. The largest growth of a time was 1.06, for `git gc`.

The laws of the times are weak in that run. The computer of the smallest rung was slower than the computer of the second rung. Thus the best form of many times is a constant, with an error of 39% to 71% at an unseen rung. The law of the site build had an error of 215%, and the gate accepted its growth. The table of the measures and a profile showed the slow part of the build. The laws of the memory peaks and of the sizes have small errors, because they do not change with the speed of a computer.

### The rung of 1,000,000 targets

The laws also tell which step stops first at 1,000,000 targets. They compare each cost with the limits of the runner of the run. A step has 30 minutes, a heap of three quarters of the memory, and the free disk. The step `grow` measures the memory, the free disk and the free count of files.

GitHub promises 14 GiB of disk, and older texts of this page used that number. The runners of the run of 2026-12-29 had 85 GiB of free disk. With that disk, `git clone` and the build of the site do not stop. Another runner can have less. So the driver reads the free disk before each clone, and a clone with too little disk gives a line with its reason.

The driver has a time budget. A step with a fault does not start again in the next round. A step with no time or no disk left gives a line with its reason. Thus a rung of 1,000,000 targets gives a line for each step.

The laws of the run of 2026-12-24 show `canon targets --json` as the first stop, with approximately 18.5 GiB of memory. The MCP tools need approximately 15 GiB there, and `canon index --check` needs 18 GiB. The disk is also a limit: the law of `git clone` gives 22 GiB. No run of 1,000,000 targets measured these costs.

Two limits of V8 come before the memory of the runner, and the laws did not show them:

- **The length of one text.** V8 refuses a text of 2^29 characters. `canon targets --json` made one text of all targets, with approximately 1,430 characters for each target. Thus its limit was approximately 370,000 targets. No run measured that count. The command writes groups of 500 targets at this time, with the same bytes. The fact `largestWriteBytes` of each rung shows that the largest write does not grow.
- **The default limit of the heap.** V8 sets it to approximately 4 GiB or less, also on a computer with 16 GiB. The driver of the rungs starts each step of Node.js with a heap of three quarters of the memory.

The reads of the targets also hold less at one time. `canon targets --json`, `canon count` and `canon index` do not keep the target files, because the query does not use them. `canon index` makes, compares and writes one file at a time. These are the smallest heaps in which each command passes, at 10,087 targets on one shared computer. They are not measures of CI:

| Command | Before | After |
| --- | --- | --- |
| `canon targets --json` | 112 MiB | 96 MiB |
| `canon count --json` | 112 MiB | 96 MiB |
| `canon index --check` | 124 MiB | 96 MiB |

The memory peaks of the table above change little at this rung, because V8 frees its memory late while the heap has room. The laws of the CI run of 2026-12-25 have these changes at 1,000,000 targets:

- The memory of `canon targets --json` goes from approximately 18.5 GiB to 16.2 GiB. The memory of `canon index --check` goes from 18 GiB to 15.4 GiB.
- The largest write of `canon targets --json` stays at approximately 1.3 MiB. All of its output is 1.3 GiB.
- The first stop is `canon targets --write`, with 13.8 GiB against a heap of 12 GiB.

Two more changes came after that run:

- **The rows of the target kinds.** The query gives each record a list for each type of relation. Before, it made each empty list again for each record. That was 239 MiB at 100,000 targets, the largest part of the memory of the query. All records share one empty list at this time, and the rows need 91 MiB.
- **The write and the check of the target files.** They read the path of each old target file, and hold no record of it.

These are the smallest heaps in which each command passes on one shared computer. They are not measures of CI. The two columns of each count come from one day and the same records. The values of the table above come from an older commit, so do not compare the two tables:

| Command | 10,087 targets, before | After | 99,940 targets, before | After |
| --- | --- | --- | --- | --- |
| `canon targets --write`, with no old file | 112 MiB | 104 MiB | 768 MiB | 640 MiB |
| `canon targets --check` | 128 MiB | 104 MiB | 944 MiB | 640 MiB |
| `canon targets --json` | 128 MiB | 104 MiB | 768 MiB | 640 MiB |

The laws of run 52660436879 have these two changes. `canon targets --write` then needs 7,697 MiB or less at 1,000,000 targets, against a heap of 11,987 MiB. No run measured that rung.

The laws of the run of 2026-12-25 show that a standard runner does not hold this rung. At 100,000 targets, `canon targets --json` needs 2.4 GiB at most by its law, and the build of the site needs approximately 3.0 GiB. The first run of CI at this count is from 2026-12-29. It measured peaks of 1.1 GiB and 3.0 GiB.

An older law gave the MCP tools 33 GiB. That server read all of the records again at each call of a tool. The server keeps its last read while no file changes. Each call looks at the size, the inode and the times of each file, and reads no contents. A changed file gives a new read, so a pull of the clone shows at once.

### The memory that a step needs

A memory peak is more than the need of a step, because V8 frees its memory late while the heap has room. So the peak does not tell if a step stops. Some steps with the name `heap:` start with a flag of V8 that collects the heap each time it grows by 10%. The most memory in use directly after a collection is the live heap.

The query needs less memory from 2026-12-29. Relations with no fields share one object, and the index of the relations makes no new key text for each relation. These are the smallest heaps in which each step passes at 9,958 targets, on one shared computer. They are not measures of CI. The search has steps of 4 MiB.

| Step | Before | After | Live heap after |
| --- | --- | --- | --- |
| `canon index` | 109 MiB | 93 MiB | 93 MiB |
| `canon targets --json`, `canon count --json` and the board | 109 MiB | 93 MiB | |
| `canon check` | 93 MiB | 89 MiB | 86 MiB |
| The tools of the MCP server | 120 MiB | 116 MiB | 107 MiB |
| The reads of the index | 128 MiB | 120 MiB | 122 MiB |
| `canon engine` | 109 MiB | 109 MiB | 97 MiB |

The smallest heap is 0.98 to 1.12 times the live heap. The gate uses a factor of 1.5, so it has room for a larger rung.

The laws of the memory peaks in run 52523007721 give 12,551 MiB for `canon index --check` at 1,000,000 targets, against a heap of 12,288 MiB. That is 2% over the limit, and the error of the law is 8%. An older text of this page called it the first stop. The new answer is that the laws cannot decide it from the peak.

The need of a step is from the low end of its live heap to 1.5 times the high end. Run 52660436879 has the live heaps at four rungs. It is the first run with the live heap of the site build and of the write of the targets. The heap of a step on the smallest runner of that run is 11,987 MiB. These are the answers at 1,000,000 targets:

| Step | Live heap at 99,915 targets | Law at 1,000,000 targets | Need, with the error of the law | Answer |
| --- | --- | --- | --- | --- |
| `canon check` | 485.6 MiB | 4,405 MiB | 4,300 to 6,765 MiB | within |
| `canon targets --json` | 585.1 MiB | 5,675 MiB | 5,100 to 9,376 MiB | within |
| `canon count --json` | 565.8 MiB | 4,454 MiB | 4,151 to 7,134 MiB | within |
| The board | 569.1 MiB | 4,408 MiB | 4,016 to 7,200 MiB | within |
| `canon index` | 574.3 MiB | 5,490 MiB | 5,298 to 8,523 MiB | within |
| `canon index --check` | 585.2 MiB | 5,630 MiB | 5,364 to 8,844 MiB | within |
| `canon engine` | 669.2 MiB | 6,107 MiB | 4,770 to 11,165 MiB | within |
| `canon targets --check` | 585.1 MiB | 5,689 MiB | 5,194 to 9,278 MiB | within |
| `canon targets --write` | 581.6 MiB | 4,764 MiB | 4,398 to 7,697 MiB | within |
| The tools of the MCP server | 806.3 MiB | 7,366 MiB | 5,580 to 13,727 MiB | cannot decide |
| The build of the site | 1,265.1 MiB | 11,936 MiB | 11,021 to 19,278 MiB | cannot decide |

The error of these laws at an unseen rung is 2% to 24%.

The live heap of the build is 66, 181, 391 and 1,265 MiB at the four rungs. Its growth is 0.96, so it grows in step with the targets. One shared computer measured 412 MiB and 1,300 MiB for the last two rungs. At 99,915 targets, the build failed there with a heap of 1,200 MiB and passed with 1,400 MiB. Thus the factor of 1.5 also has room for the build.

The laws then give the count of targets at which the heap stops a step. The command `laws` writes this table for each run:

| Step | Holds up to | Live heap at the limit | Stops at each count from |
| --- | --- | --- | --- |
| The build of the site | 620,000 | 1,004,000 | 1,088,000 |
| The tools of the MCP server | 872,000 | 1,631,000 | 2,155,000 |
| `canon engine` | 1,074,000 | 1,969,000 | 2,523,000 |

Each other step holds up to 1,280,000 targets or more. No run measured these counts.

## The index

| File | Contents |
| --- | --- |
| `index.json` | The format, the hash of the source, the count of the targets, and the SHA-256 of each other file |
| `facets/<facet>.json` | For each value of the facet, the numbers of its targets as ranges |
| `targets/<chunk>.json` | 500 targets, in the order of the target query |
| `ids/<bucket>.json` | The number of each target by its id. The hash of the id gives the bucket. |
| `words/<bucket>.json` | For each word, the numbers of its targets as ranges. The hash of the word gives the bucket. |

The facets are the gap, the home, the area, the size, the state, the target kind and `after`. The facet `after` is the graph of the targets: its value is a target that comes first. `readTargetIndex` gets only the facets of its filters and the chunks of its answer. It compares the hash of each file, so files of two builds give an error and not a wrong answer.

`openTargetIndex` opens an index one time, and then it gives a count, a page of a list, or one target. A page can have filters and words. A target agrees with a search when it has each word. An id gives one word for each part between its signs. A text with signs only finds no target. The answer has the order of the target query and no rank. For a rank, `@mark1russell7/text/bm25` ranks the texts of the chunks with no server.

## The lists that grow

Nine places of the package made a list by a copy of the old list for each new element. The cost of such a list grows with the square of its length. Each place adds to one list inside its function at this time.

A test counts the values that each place reads. The count is the same on each computer:

| List | 1,000 elements, before | After | 10,000 elements, before | After |
| --- | --- | --- | --- | --- |
| The parts of a split | 500,500 | 1,000 | 50,005,000 | 10,000 |
| The repositories of one name | 501,500 | 2,000 | 50,015,000 | 20,000 |
| The targets of one work | 501,500 | 2,000 | 50,015,000 | 20,000 |
| The areas of the clone report | 504,521 | 5,017 | 50,045,021 | 50,017 |
| The functions of one file | 1,007,013 | 4,013 | 100,070,013 | 40,013 |
| The relations of one function | 502,512 | 3,011 | 50,025,012 | 30,011 |
| The results of one problem | 502,500 | 3,000 | 50,025,000 | 30,000 |
| The clone classes of different functions | 523,522 | 23,022 | 50,235,014 | 230,014 |
| The clone classes of one file | 528,528 | 28,028 | 50,285,028 | 280,028 |

These counts are from 2026-12-30. The test `list-growth.test.ts` holds the growth of each count, and not its value. It permits 12 times more values for 10 times more elements. A copy for each element gives approximately 100 times more, so the test fails for each of the old forms.

The times of the rungs show no gain from this change. `canon check` took 5.64 s before it and 5.93 s after it at 99,915 targets, on different computers.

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

- `LIVE_COUNT_LIMIT` can go up from 10,000 to 99,915. Each reader holds at each rung of run 52660436879, and the command `live` gives that count. The constant is still 10,000, because a person changes it.
- No answer goes past a measure, so a larger limit needs a rung above 100,000 targets. The first limit after that count comes at approximately 170,000 targets.
- The live globe shows its scene at 99,915 targets in 7.3 s, with no error in three rounds.

This table gives the count of targets at which each limit comes, from the laws of run 52660436879. The interval has the error of the law. No run measured these counts:

| Limit | Count of targets | Interval |
| --- | --- | --- |
| The build of the site has a memory peak of 4 GiB, the default heap | 170,000 | 159,000 to 184,000 |
| The tools of the MCP server have a memory peak of 4 GiB | 284,000 | 275,000 to 308,000 |
| The live heap of the build of the site is 4 GiB | 340,000 | 209,000 to 369,000 |
| `canon targets --json` has a memory peak of 4 GiB | 401,000 | 309,000 to 494,000 |
| `canon check` has a memory peak of 4 GiB | 465,000 | 450,000 to 495,000 |
| The site has 1 GB with gzip, the limit of GitHub Pages | 516,000 | 501,000 to 532,000 |
| The tools of the MCP server need 60 s | 1,815,000 | 971,000 to 4,698,000 |
| The build of the site needs 10 minutes | 3,339,000 | 1,970,000 to 4,412,000 |
| `canon index` needs 60 s | 4,761,000 | 2,168,000 to 16,379,000 |

The low end for the live heap of the build has the factor of 1.5. The build holds up to that count.

The laws of the times changed much from run 52613827135, because each run has different computers. That run gave 564,000 targets for the tools of the MCP server at 60 s. The counts from the memory peaks changed by 20% or less.

These are the costs at 100,000 targets that the laws of run 52573383717 predicted, from rungs of 10,000 targets or fewer. The next columns have the measures at 99,915 targets: before the repair of the site, after it, and in run 52660436879. The limit is the limit of a reader:

| Step | Prediction | Measure before | Measure after | Measure of 2026-12-30 | Limit |
| --- | --- | --- | --- | --- | --- |
| `canon targets --json` | 9.1 s, 1,671 MiB | 9.62 s, 1,137 MiB | 5.95 s, 1,139 MiB | 6.26 s, 1,140 MiB | 60 s, 4,096 MiB |
| `canon check` | 9.3 s, 918 MiB | 9.02 s, 1,012 MiB | 5.64 s, 1,015 MiB | 5.93 s, 1,014 MiB | 60 s, 4,096 MiB |
| `canon count --json` | 8.3 s, 1,061 MiB | 8.75 s, 988 MiB | 5.26 s, 986 MiB | 5.68 s, 992 MiB | 60 s, 4,096 MiB |
| The board | 8.3 s, 1,050 MiB | 8.82 s, 968 MiB | 5.36 s, 1,013 MiB | 5.62 s, 969 MiB | 60 s, 4,096 MiB |
| `canon index` | 12.2 s, 1,366 MiB | 12.34 s, 1,159 MiB | 7.57 s, 1,157 MiB | 7.75 s, 1,163 MiB | 60 s, 4,096 MiB |
| The tools of the MCP server | 15.6 s, 1,294 MiB | 17.23 s, 1,485 MiB | 10.78 s, 1,495 MiB | 11.05 s, 1,488 MiB | 60 s, 4,096 MiB |
| `git clone --depth 1` | 8.3 s | 14.36 s | 7.86 s | 10.16 s | 60 s |
| The build of the site | 9.4 s, 2,552 MiB | 123.02 s, 3,291 MiB | 23.12 s, 3,062 MiB | 24.72 s, 2,643 MiB | 10 minutes, 4,096 MiB |
| All files of the site | 500 MiB | 502.4 MiB | 489.5 MiB | 184.5 MiB with gzip | 954 MiB |
| The page, from its open to its scene | 28.1 s | 20.65 s | 7.57 s | 7.26 s | |

The time of the build was the worst prediction: the first measure was 13 times larger. Three small rungs did not show the part that grew with the square of the targets. The code of the commands is the same in the runs before and after the repair, so their different times come from the computers.

These are the costs at 1,000,000 targets that the laws of run 52660436879 predict, with no measure. The section "The memory that a step needs" tells why a peak is more than the need:

| Step | Time | Memory peak | Need of memory against a heap of 11,987 MiB, or the size |
| --- | --- | --- | --- |
| `canon check` | 16 s (9 to 26 s) | 8,740 MiB | 4,300 to 6,765 MiB, within |
| `canon targets --json` | 18 s (10 to 30 s) | 9,888 MiB | 5,100 to 9,376 MiB, within |
| `canon count --json` | 15 s (8 to 26 s) | 8,102 MiB | 4,151 to 7,134 MiB, within |
| The board | 15 s (8 to 25 s) | 7,915 MiB | 4,016 to 7,200 MiB, within |
| `canon index` | 25 s (14 to 39 s) | 7,837 MiB | 5,298 to 8,523 MiB, within |
| The tools of the MCP server | 41 s (25 to 64 s) | 15,125 MiB | 5,580 to 13,727 MiB, cannot decide |
| `canon targets --write` | 90 s (51 to 130 s) | 11,376 MiB | 4,398 to 7,697 MiB, within |
| `git add` | 273 s (179 to 367 s) | | |
| `git gc` of the new records | 336 s (96 to 1,076 s) | | |
| `git clone --depth 1` | 83 s (56 to 113 s) | | |
| The build of the site | 186 s (141 to 267 s) | 21,817 MiB | 11,021 to 19,278 MiB, cannot decide |
| The pack of git | | | 543 to 760 MiB of disk, within |
| The files of the records | | | 10,509 MiB of disk, within |
| All files of the site, with gzip | | | 1.9 GB against 1 GB of GitHub Pages, above |

The times of the reads are low there. The slow computer at 10,000 targets makes a law of a smaller growth. The laws of run 52613827135 gave 49 s to 106 s for the same reads. Each of these times is far under the limit of a step.

This table gives the first step that stops at each rung:

| Rung | First stop | Proof |
| --- | --- | --- |
| 1,000 to 100,000 targets | No step stops | Run 52660436879 of CI |
| 1,000,000 targets | The site on GitHub Pages: 1.9 GB of 1 GB | The law of the size in run 52660436879, with no measure |

The size of the site passes the limit at approximately 516,000 targets, and its law has an error of 3%. The build of the site holds up to 620,000 targets on a standard runner. It stops at each count from 1,088,000 targets. The laws cannot decide the counts between, and 1,000,000 is one of them. An older text of this page gave 418,000 targets for the stop of the build, from its memory peak.

At 1,000,000 targets, no law shows a stop because of time or disk. Each reading of the time of `git gc` is within the 30 minutes of a step. A checkout and one clone need approximately 5.4 million files, and the runner has 17.6 million free.

The command `live` of `rungs-main.ts` tells if that limit can go up. The workflow `rungs.yml` writes its answer to the summary of each run. A rung holds when each reader holds with its default settings:

- Each read takes 60 seconds or less. An MCP client stops a call after that time by default.
- The build of the site takes 10 minutes or less.
- No step uses more than 4 GiB of memory, which is approximately the default heap of V8.
- The site has 1 GB or less, and the page opens its scene with no error.

A missing measure is not a pass. The answer goes no higher than the largest rung that holds, with each smaller rung. A person then changes the limit.

The workflow starts for a change of the rung driver, and not for a change of the read path. The file `notes/rungs-paths-of-the-read-path.patch` adds the files of the read path to its start.

Two schedules start the large rungs. Each month, the rungs go from 1,000 to 100,000 targets. Each quarter, one round goes up to 1,000,000 targets.
