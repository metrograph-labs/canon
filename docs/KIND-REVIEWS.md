# The review of each target kind

A review tells if the targets of a kind are good. An agent of the proposer opens a sample of the targets and judges each one. The numbers of the sample give the verdict: `keep`, `change` or `drop`.

A review is not the trial record of the kind. In `ontology/trial/`, other people close samples, and only the daily import writes that state. Those trials have no verdict at this time. A review changes no trial record, and it makes no kind live. It tells if the work of the trial is worth the time of other people.

## The plan

This plan is from 2026-12-28, before the first judgment. The commit of the plan has no judgment.

| | `clone-classes` | `computation-ranges` |
| --- | --- | --- |
| Rows of the set | 38 | 332 |
| Sample | 15 rows | 2 ranges of each of the 7 statements |
| Seed | `kind-review/clone-classes/1` | `kind-review/computation-ranges/1` |
| Predicted good targets | 1 to 3 of 15 | 0 to 3 of 14 |
| Predicted verdict | `drop` | `drop` |
| Predicted main fault | `has-home` | `known-range` |

The files `clone-classes-1.json` and `computation-ranges-1.json` in `packages/gates/data/kind-reviews/` have the plan, the rows and the sample. The prediction is not blind. The first run of the kinds in [the kind runs](KIND-RUNS.md) showed the 19 copies of `ste-lint`. The names of the rows were also visible.

### The measure

A target is good when the three answers are yes:

| Question | A clone class | A computation |
| --- | --- | --- |
| Is it right? | At the pinned commit, each place has the function, and the functions do the same for each input. No home of the map has the code. | The range is part of the statement, and no record settles it. A true certificate can close the row. |
| Is it new? | No record, page or generator has the decision. No row with an earlier key needs the same decision. | No published source has a check of the full range. |
| Is it possible in one session? | One record or one small move closes it. | One program and one run of the verify gate close it. |

Two rows need the same decision when their functions are in the same files, or in one folder that a person copies as a unit.

### The limits

The share of good targets has a Wilson interval at 95%. The floor of a review is 0.5. It is not the floor of a trial: the limits of a trial come from the measured share of closes.

- **`keep`**: the low end is 0.5 or more. That is 12 of 15, or 11 of 14.
- **`drop`**: the high end is less than 0.5. That is 3 or fewer of 15, or 3 or fewer of 14.
- **`change`**: each other result.

When one fault has one cause in the generator, the change repairs the generator one time. A second review then draws a new sample with a new seed, and its verdict is the last one. When no repair is possible, the verdict of round 1 is the last one.

### The case against each kind

- **`clone-classes`**: one decision settles many rows. The kind counts a copied file one time for each of its functions. It calls code homeless when its home is one of the repositories of the class.
- **`computation-ranges`**: each range is below 1,000,000,000. Other people checked these statements much further, so a certificate for a range gives no new fact.

## The clone classes

### Round 1

| Target | Right | New | One session | Class of the fault |
| --- | --- | --- | --- | --- |
| `no-home.tokenize-e31ca7db` | no | no | yes | `has-home` |
| `no-home.find-passives-8bfd3694` | no | no | yes | `has-home` |
| `no-home.validate-config-7b0e93ba` | no | no | yes | `has-home` |
| `no-home.a-function-with-no-name-96296126` | no | no | yes | `shape-only` |
| `no-home.check-4e66cebd` | no | no | yes | `has-home` |
| `no-home.validate-word-list-entry-ba2ab754` | no | no | yes | `has-home` |
| `no-home.scan-quote-aacc8819` | no | no | yes | `has-home` |
| `no-home.sample-curve-d11af843` | no | no | yes | `has-home` |
| `no-home.parse-into-f777620b` | no | no | yes | `has-home` |
| `no-home.parse-entry-11a28d47` | no | no | yes | `has-home` |
| `no-home.programs-of-f0c0711f` | no | no | yes | `one-decision` |
| `no-home.annotate-diff-e3c25368` | no | no | yes | `has-home` |
| `no-home.plan-of-843871b6` | yes | no | yes | `one-decision` |
| `no-home.parse-response-489f060b` | no | no | yes | `has-home` |
| `no-home.main-db1c717b` | yes | no | yes | `one-decision` |

**Verdict of round 1: drop.** 0 of 15 targets are good. The interval is 0% to 20%, and the floor is 50%. Faults: `has-home` 11, `one-decision` 3, `shape-only` 1.

The verdict is as the plan predicts. The count is not: the plan predicts 1 to 3 good targets, and the sample has 0. The evidence of each judgment is in `clone-classes-1.json`.

| Class of the fault | Rows | What the code shows | The home of the code |
| --- | --- | --- | --- |
| `has-home` | 8 | The folder `tools/ste-lint` of `AsyncBrowserContext` is a copy of `ste-lint`. The sampled functions have the same text. | `ste-lint` |
| `has-home` | 2 | The script `scripts/ai-review/codex-review.ts` is a copy. The two sampled functions have the same text. | `template` |
| `has-home` | 1 | `sampleCurve` of `highways` and `samplePath` of `layout-contract` gave equal results for 2,000 seeded inputs. | `layout-contract` |
| `one-decision` | 3 | The files `gate-walk.ts` and `gate-plan.ts` of `otel-ts`, `sqlite` and `vex` move as one unit. A row with an earlier key asks for the same decision. | None |
| `shape-only` | 1 | Six callbacks in JSX have the same shape. Their labels, properties and actions are different. | None: each one is a part of its component |

One row of the class `one-decision` is also not right. The function `programsOf` has drift: the copy of `otel-ts` reads a line that starts with `description:`, and the other two copies do not. For one such line, the copy of `otel-ts` throws, and the copy of `sqlite` gives an empty list.

Each class of fault has one cause in the generator of the rows:

- **`has-home`**: canon has a live record of each copy, with the edge `holds-copy` and the path of the copy in its text. The generator read these records only for a class with a home. It also read only the edges of a repository record, and not the edges of a function record.
- **`one-decision`**: the generator gave one row for each function, and the decision is for a file or a folder.
- **`shape-only`**: the generator took a function with no name as a function that a home can have.

### The repair

The function `cloneFacts` in `packages/ontology/src/fact-sources.ts` has a repair for each cause:

1. A copy that a live `function` record names gives no row. The record names a folder, or a file and its function. The edge `holds-copy` of the record also gives the home of the class, so each other copy gives a target for a move. The record of a folder gives the home only when the home has the function too.
2. Classes of files that move together give one row. Files move together when they are the same two files. They also do when they have the same names in the same folders of three repositories or more. A record that settles a row closes the full row, because the row is one decision.
3. A class with no home gives no row when no function in it has a name.

The repaired function read the 38 rows again, from the places that each row names. It gives 2 rows, and a test holds these 2 rows equal to the population of round 2. The committed set does not change here: the next daily import writes it from the atlas.

### The plan of round 2

This plan is from 2026-12-28, after the repair and before the judgments of round 2. Its file is `clone-classes-2.json`, and its seed is `kind-review/clone-classes/2`.

- **The sample**: the set has only 2 rows, so the sample is the full set.
- **The limit**: the limits stay as they are. For 2 targets, each count gives `change`: the interval is 34% to 100% for 2 good targets, and 0% to 66% for none. The sample is too small to decide.
- **The prediction**: 1 or 2 good targets, and the verdict `change`.
- **The case against the kind**: the kind has almost no work after the repair.
- **A weak point**: the row `no-home.closure-of-0ae84910` joins classes of round 1, so it is not a new target. Only `no-home.instruments-of-0caffc6e` is new to the review.

### Round 2

| Target | Right | New | One session | Class of the fault |
| --- | --- | --- | --- | --- |
| `no-home.closure-of-0ae84910` | no | yes | yes | `drift` |
| `no-home.instruments-of-0caffc6e` | no | yes | yes | `has-home` |

**Verdict of round 2: change.** 0 of 2 targets are good. The interval is 0% to 66%, and the floor is 50%. Faults: `drift` 1, `has-home` 1.

The verdict is as the plan predicts, because each count of 2 targets gives it. The count is not: the plan predicts 1 or 2 good targets, and the sample has 0.

- **`no-home.closure-of-0ae84910`**: the decision is open, and one proposal can close it. But the row says that the copies are the same, and they are not. A person who moves the files must first choose the behaviour of `programsOf`.
- **`no-home.instruments-of-0caffc6e`**: the home `splay` has the function as `renderRecorder`, with a prefix for the names. The work is a move to the home in five repositories, not the choice of a home. The atlas compares shapes, so it does not see a home that writes the same function in another way.

### The verdict of the kind

The last verdict is **`change`**, and it is a weak one. The limits give `change` for each count of 2 targets, so round 2 is no evidence for the kind or against it. The evidence is in round 1 and in the faults of the 2 rows. The trial record of the kind stays open. No target of the two samples is good, in 17 judgments.

- **What the repair does**: 38 rows become 2 rows. For 26 of the other rows, a record has the decision. For 8 rows, another row asks for the same decision. The last 2 rows are callbacks with no name.
- **What the kind still does wrong**: it does not say that copies are different. It also does not see a home whose code has another shape. The rows of the atlas do not have these facts.
- **What can go wrong**: two files in three common folders, for example `src`, can have nothing in common. They still give one row, and one record closes it. A new class that joins a closed row is closed too.
- **What to do next**: the kind stays in its trial with the repaired rows. At the next import, the five samples of the trial get the outcome `gone`, because their rows are gone. They stay in the count of the 100 samples that a trial can draw, so 95 samples are left.
- **When the kind can go live**: not with 2 rows. The limits of a trial need 3 closes, and the closes of 2 rows are 2 at most. When a later set has 15 rows or more, a third review with a new seed can decide.

### The plan of round 3

This plan is from 2026-12-29. The commit of the plan has no judgment. Its file is `clone-classes-3.json`, and its seed is `kind-review/clone-classes/3`.

- **Why there is a third round**: the reader gives a new type of row. A class with all copies in one repository gave no row. It gives one row when its copies have one name and are in two files or more.
- **The sample**: a dry run on 58 of the 67 public repositories gives 7 rows, and the sample is all 7. Two rows have no home, and five rows are of one repository.
- **The limits**: they stay as they are. For 7 targets, only 7 good targets give `keep`, and only a count of 0 gives `drop`.
- **Right**: the copies do the same work, and no text of the repository tells that they are separate on purpose.
- **New**: no record, issue or roadmap row asks for the same work.
- **Possible**: one pull request in one repository closes the target, and a machine check tells the end.
- **The prediction**: 3 to 5 good targets, and the verdict `change`. The predicted main fault is `shape-only`.
- **The case against the kind**: copies in one repository can be deliberate, for example the two arms of a test.
- **A weak point**: the two rows with no home are known from round 2. The names of the other rows were visible at the plan.

### Round 3

| Target | Right | New | One session | Class of the fault |
| --- | --- | --- | --- | --- |
| `one-repository.changelog-section-7414108d` | no | no | yes | `deliberate` |
| `no-home.closure-of-0ae84910` | no | yes | yes | `drift` |
| `one-repository.variant-854cf77c` | yes | yes | yes | none |
| `one-repository.all-3c9c282b` | yes | yes | yes | none |
| `no-home.instruments-of-0caffc6e` | no | yes | yes | `has-home` |
| `one-repository.check-canary-06e093b5` | yes | yes | yes | none |
| `one-repository.dropped-so-far-65869832` | yes | yes | yes | none |

**Verdict of round 3: change.** 4 of 7 targets are good. The interval is 25% to 84%, and the floor is 50%. Faults: `deliberate` 1, `drift` 1, `has-home` 1.

The count and the verdict are as the plan predicts. The predicted main fault is wrong: no target has the fault `shape-only`, and each of the three faults occurs one time.

- **`one-repository.changelog-section-7414108d`**: a comment tells that the release script cannot import the package, and a test compares the two copies. The atlas does not read comments. Before this round, no record could close such a row.
- **`no-home.closure-of-0ae84910` and `no-home.instruments-of-0caffc6e`**: they have the same faults as in round 2.
- **The four good targets**: 17 scripts of `highways`, 7 files of the harness of `systems`, 4 files of its cells and 6 sources of `alerts`.

The measure of the first rounds is more strict: the functions must do the same for each input. The plan of round 3 asks for the same work. In three of the four good targets, some copies differ in a constant or a text, and that part becomes a parameter. With the strict measure, 1 of 7 targets is good, the interval is 3% to 51%, and the verdict is `change` too.

### The verdict after round 3

The last verdict is **`change`**. The five rows of one repository are better than the rows of round 1: 4 of 5 are good.

- **What the kind still does wrong**: it does not see a copy that is deliberate. A finding of canon can close such a row: since this round, its attribute `settles` accepts a row of one repository.
- **The number of targets**: 7 in the dry run. The atlas of the dry run has 58 repositories, so the next daily import can give more rows.
- **The end of the trial**: with only the 2 rows of round 2, the trial has no end. Its five old samples get the outcome `gone`, both rows go into the sample one time, and no other row is left. After 2027-01-29 no sample is open, and the state stays `trial`. The new program starts a new trial, and a simulation with the 7 rows and no close ends it with `refused` on 2027-03-01. These texts use the limits of that day: [the end of each trial](#the-end-of-each-trial) has the dates of 2027-01-01.
- **When the kind can go live**: four closed samples of four give a low end of 51%, which is more than the floor. A sample closes only when a pull request of another person merges.

## The computations

### Round 1

| Target | Right | New | One session | Class of the fault |
| --- | --- | --- | --- | --- |
| `erdos-problems-242.erdos-242.n-110000001-120000000` | yes | no | yes | `known-range` |
| `erdos-problems-242.erdos-242.n-140000001-150000000` | yes | no | yes | `known-range` |
| `oeis-157237.conjecture.n-440000001-450000000` | no | no | yes | `false-statement` |
| `oeis-157237.conjecture.n-340000001-350000000` | no | no | yes | `false-statement` |
| `oeis-34693.exists-k-stronger.n-360000001-370000000` | yes | no | yes | `known-range` |
| `oeis-34693.exists-k-stronger.n-190000001-200000000` | yes | no | yes | `known-range` |
| `oeis-69923.conjecture.n-1201-1250` | yes | no | yes | `known-range` |
| `oeis-69923.conjecture.n-451-500` | yes | no | yes | `known-range` |
| `wikipedia-grimm.grimm-conjecture.n-230000001-240000000` | yes | no | yes | `known-range` |
| `wikipedia-grimm.grimm-conjecture.n-330000001-340000000` | yes | no | yes | `known-range` |
| `wikipedia-pollocks-conjecture.pollock-tetrahedral-salzer-levine.n-960000001-980000000` | yes | no | yes | `known-range` |
| `wikipedia-pollocks-conjecture.pollock-tetrahedral-salzer-levine.n-340000001-360000000` | yes | no | yes | `known-range` |
| `wikipedia-sierpinski-egyptian-fraction-conjecture.sierpinski-egyptian-fraction-conjecture.n-280000001-290000000` | yes | no | yes | `known-range` |
| `wikipedia-sierpinski-egyptian-fraction-conjecture.sierpinski-egyptian-fraction-conjecture.n-130000001-140000000` | yes | no | yes | `known-range` |

**Verdict of round 1: drop.** 0 of 14 targets are good. The interval is 0% to 22%, and the floor is 50%. Faults: `known-range` 12, `false-statement` 2.

The verdict and the count are as the plan predicts. The full range of each row is below a bound that other people published:

| Statement | Largest value of a row | Public check to | Source |
| --- | --- | --- | --- |
| `erdos-242` | 500,000,000 | 10^17, and later 10^18 | [arXiv 1406.6307](https://arxiv.org/abs/1406.6307), [arXiv 2509.00128](https://arxiv.org/abs/2509.00128) |
| `sierpinski-egyptian-fraction-conjecture` | 500,000,000 | 1,057,438,801 | [Survey of Egyptian fractions](https://mathweb.ucsd.edu/~ronspubs/13_03_Egyptian.pdf), which names the check of 1964 |
| `oeis-34693` | 500,000,000 | 10^9 | [A034693](https://oeis.org/A034693), comment of July 2023 |
| `oeis-69923` | 2,000 | 2,000, and 5,000 by a table | [A069923](https://oeis.org/A069923), [A013597](https://oeis.org/A013597) |
| `pollock-tetrahedral-salzer-levine` | 1,000,000,000 | 40,000,000,000 | [Mathematics of Computation 66](https://www.ams.org/journals/mcom/1997-66-218/S0025-5718-97-00818-1/S0025-5718-97-00818-1.pdf) |
| `grimm-conjecture` | 500,000,000 | 1.9 * 10^10, and later 10^12 | [arXiv 1306.0765](https://arxiv.org/pdf/1306.0765), [a public repository](https://github.com/thebrockchain/grimm-conjecture-verification) |
| `oeis-157237` | 500,000,000 | The statement is false | [A repair of the source](https://github.com/google-deepmind/formal-conjectures/pull/10563) |

A search of the web gave these sources, and nobody opened each paper. The bounds are from the texts of the search results.

The class `false-statement` is new. The odd number 667,623,212,539,751 is not p + 2^a + 11 * 2^b with a prime p of the class 1 modulo 6. A computation here tried each a and b, and it agrees with the public repair. The same program finds only the seven known exceptions below 200,000. Canon still has the statement with the status `open`, because the source had that status at the last import.

### The certificates

The verify gate ran the five certificates of canon again on 2026-12-28, at the pinned commit of their home:

- **The same hash**: 5 of 5 results give the hash and the byte count of their record. The ledger to 20,000,000 has 7,927,333 bytes and the hash `06f4ca14...`.
- **A changed hash fails**: with one other digit in the hash of the record, the gate gives `differs` and ends with the code 1.
- **A changed certificate fails**: byte 4,000,000 of the ledger went from `1` to `2`. The check said "The triple of n = 10554721 is not a solution." and ended with the code 1.

So the certificates work. The fault is in the choice of the ranges.

### The repair of the ranges

The cause is one: a plan started at the first value of the statement, and it did not know the public checks. The type `ComputationPlan` in `packages/ontology/src/fact-sources.ts` has a new field, `known`: the largest public check and its source. The first range starts after that check, and each row names it.

| Statement | Before | After | The first value after the repair |
| --- | --- | --- | --- |
| `erdos-242` | 48 | 0 | None: 10^18 is past the exact integers of a JavaScript number |
| `sierpinski-egyptian-fraction-conjecture` | 49 | 0 | None: [a public claim](https://github.com/tharunekam/math-work/pull/627) goes to 10^19 |
| `oeis-157237` | 50 | 0 | None: the statement is false |
| `oeis-34693` | 50 | 50 | 1,000,000,001 |
| `oeis-69923` | 35 | 0 | None: a table goes to 5,000, and no home has a program for a prime of that size |
| `pollock-tetrahedral-salzer-levine` | 50 | 50 | 40,000,000,001 |
| `grimm-conjecture` | 50 | 50 | 1,000,000,000,000,001 |

The set had 332 ranges of 7 statements, and it has 150 ranges of 3 statements. The bound of Grimm is the largest public claim that the search found, [a preprint](https://zenodo.org/records/24700137). Nobody checked it here, and a smaller bound can give a known range.

### The plan of round 2 of the computations

This plan is from 2026-12-28, after the repair and before the judgments of round 2. Its file is `computation-ranges-2.json`, and its seed is `kind-review/computation-ranges/2`.

- **The sample**: 5 ranges of each of the 3 statements, thus 15 ranges.
- **The limit**: the limits stay as they are. For 15 targets, `keep` starts at 12 good targets, and `drop` ends at 3.
- **Right**: a program settles each value of the sampled range here. A value that fails makes the row a false statement.
- **New**: the full range is after each public check that a second search finds.
- **Possible**: one program settles the range, and a certificate for the range is less than 100 MB. The time of the program is not a part of the measure, because this machine has other load.
- **The prediction**: 12 to 15 good targets, and the verdict `keep`. The predicted main fault is `known-range`.
- **The case against the kind**: a range adds 1% or less to the public bound. A good target can thus have little worth.

### Round 2 of the computations

| Target | Right | New | One session | Class of the fault |
| --- | --- | --- | --- | --- |
| `oeis-34693.exists-k-stronger.n-1390000001-1400000000` | yes | yes | yes | none |
| `oeis-34693.exists-k-stronger.n-1160000001-1170000000` | yes | yes | yes | none |
| `oeis-34693.exists-k-stronger.n-1410000001-1420000000` | yes | yes | yes | none |
| `oeis-34693.exists-k-stronger.n-1050000001-1060000000` | yes | yes | yes | none |
| `oeis-34693.exists-k-stronger.n-1230000001-1240000000` | yes | yes | yes | none |
| `wikipedia-grimm.grimm-conjecture.n-1000000320000001-1000000330000000` | yes | yes | yes | none |
| `wikipedia-grimm.grimm-conjecture.n-1000000440000001-1000000450000000` | yes | yes | yes | none |
| `wikipedia-grimm.grimm-conjecture.n-1000000140000001-1000000150000000` | yes | yes | yes | none |
| `wikipedia-grimm.grimm-conjecture.n-1000000310000001-1000000320000000` | yes | yes | yes | none |
| `wikipedia-grimm.grimm-conjecture.n-1000000480000001-1000000490000000` | yes | yes | yes | none |
| `wikipedia-pollocks-conjecture.pollock-tetrahedral-salzer-levine.n-40420000001-40440000000` | yes | yes | yes | none |
| `wikipedia-pollocks-conjecture.pollock-tetrahedral-salzer-levine.n-40180000001-40200000000` | yes | yes | yes | none |
| `wikipedia-pollocks-conjecture.pollock-tetrahedral-salzer-levine.n-40080000001-40100000000` | yes | yes | yes | none |
| `wikipedia-pollocks-conjecture.pollock-tetrahedral-salzer-levine.n-40660000001-40680000000` | yes | yes | yes | none |
| `wikipedia-pollocks-conjecture.pollock-tetrahedral-salzer-levine.n-40380000001-40400000000` | yes | yes | yes | none |

**Verdict of round 2: keep.** 15 of 15 targets are good. The interval is 80% to 100%, and the floor is 50%. Faults: none.

The verdict and the count are as the plan predicts. The evidence of each judgment is in `computation-ranges-2.json`:

| Statement | What a program did for each sampled range | Size of the certificate |
| --- | --- | --- |
| `oeis-34693` | A sieve gave the least k of each n. The largest one is 336, and the limit is above 5,800,000. | 25 MB: one k for each n |
| `grimm-conjecture` | A segmented factoring gave the largest prime factor of each composite. In each run, these primes are different. | 69 MB: one cofactor for each composite |
| `pollock-tetrahedral-salzer-levine` | A set of the sums of three numbers settled each value. | 40 MB: the first of the four numbers for each value |

The programs are in `packages/gates/src/range-checks.ts`. This command settles a row again and writes its numbers:

```sh
node packages/gates/src/kind-review-main.ts range oeis-34693.exists-k-stronger.n-1390000001-1400000000
```

The tests of the programs are these:

- **`oeis-34693`**: for n from 1,000 to 3,000 and from 100,000 to 130,000, a simple division test gives the same numbers.
- **`pollock-tetrahedral-salzer-levine`**: for the values from 343,800 to 343,900, the program finds one exception, 343,867.
- **`grimm-conjecture`**: from 3,000 to 20,000, some runs have two composites with the same largest prime factor. The search for a full matching settles each one.

These programs are tools of the review, and their output is not a result of canon. A result needs its program in a home, and its certificate through the verify gate.

### The verdict of the computations

The last verdict is **`keep`** for the kind with the repaired ranges. The verdict of the first ranges was `drop`, with 0 good targets of 14.

The limits of this verdict are these:

- **One program settles 50 ranges.** The 15 targets need 3 programs. With the rule of the clone classes, where one decision counts one time, 3 of 15 targets are good. That gives `drop`: the high end of the interval is 45%. The plan did not have that rule for the computations, so the verdict stays.
- **The worth is small.** A range adds 1% or less to a public bound. The measure asks if a target is right, new and possible, and it does not ask for its worth.
- **The bounds are from search texts.** Nobody opened each paper. A larger check that the search did not find makes a row a known range.
- **A bound gets old.** The field `known` has no date of its last look, and no gate reads its source again.

The next change of the kind is thus one target for each statement, with a larger range. A larger step in the plan does it with no change of the program of the kind.

### The dry run of 2026-12-29

A dry run on the committed set gives 150 targets: 50 ranges for each of 3 statements. No result settles one of these ranges.

- **One target for each statement does not work yet.** Three statements then give 3 targets. Three closed samples of three have a low end of 44%, and the floor was 50% on that day. The kind needed 4 statements for this step, because four of four give 51%. The limits changed after this run, and [the end of each trial](#the-end-of-each-trial) tells what 3 targets can do.
- **A fourth statement with prime certificates waits.** The package `@mark1russell7/integer` 0.1.4 has factors, modular arithmetic and convolution. It has no primality test and no prime certificate, so no check command can read one.
- **The end of the trial**: the rows of the five samples are gone. The next import draws five new samples. A simulation with no close gives `refused` on 2027-01-29. That date uses the limits of that day: [the end of each trial](#the-end-of-each-trial) has the new date.
- **What closes a sample**: a result record of another person, with a certificate that the verify gate accepts. The author of the kind cannot close it.

## The exported functions

### The plan of the property tests

This plan is from 2026-12-29. The commit of the plan has no judgment. Its file is `property-tests-1.json`, and its seed is `kind-review/property-tests/1`.

- **The sample**: 15 of the 5,554 rows of the set.
- **The limits**: they stay as they are. For 15 targets, `keep` starts at 12 good targets, and `drop` ends at 3.
- **Right**: the package exports the function, and no property test holds it.
- **New**: no loop over seeded inputs in the tests holds the same law.
- **Possible**: the function has a law or an oracle that does not repeat its code. One session is sufficient for the property.
- **The prediction**: 5 to 9 good targets, and the verdict `change`. The predicted main fault is `no-law`.
- **The case against the kind**: many functions give a request, a record or a constant, and a property of them repeats the code.

### Round 1 of the property tests

| Target | Right | New | One session | Class of the fault |
| --- | --- | --- | --- | --- |
| `mark1russell7-conventions.home-path-change-gate` | yes | yes | yes | none |
| `procedures-splay.debounce-stream` | yes | yes | yes | none |
| `mark1russell7-alerts.fetch-gap` | yes | yes | yes | none |
| `procedures-mcp-server.is-module-file` | yes | yes | yes | none |
| `mark1russell7-rigor-proxy.http-framers` | yes | yes | yes | none |
| `mark1russell7-alerts.services-layer` | yes | yes | yes | none |
| `mark1russell7-stack-spend.purchase-total` | yes | yes | yes | none |
| `mark1russell7-stack-spend.capital-plan` | yes | yes | yes | none |
| `mark1russell7-site-pages.parse-content-key` | yes | yes | yes | none |
| `procedures-sink.sink-names` | yes | yes | no | `no-law` |
| `mark1russell7-algebra.add-days` | yes | yes | yes | none |
| `ireko.translate` | yes | yes | yes | none |
| `mark1russell7-alerts.live-canary-limit` | yes | yes | yes | none |
| `mark1russell7-guidebook-plans.phases-of` | no | no | no | `not-read` |
| `mark1russell7-packing.compact-left` | yes | yes | yes | none |

**Verdict of round 1: keep.** 13 of 15 targets are good. The interval is 62% to 96%, and the floor is 50%. Faults: `no-law` 1, `not-read` 1.

The prediction was too low: 13 targets are good, and the most in the plan was 9. The verdict has one round, because it is `keep`.

The two faults are these:

- **`no-law`**: `sinkNames` passes its input to one request and gives the answer back. A property has nothing to hold.
- **`not-read`**: the review had no copy of the source of `phasesOf`, so the judgment counts it as not good.

The file has a law for each good target. A program started the law of 7 functions on 1,000 seeded inputs or on 100 streams, and each law held. The other 6 laws come from reading.

The limits of this verdict are these:

- **An agent of the proposer judged the sample.** The trial asks for closes by other people for that reason.
- **The worth is not in the measure.** Some good targets are small, for example `translate`, which adds two numbers.
- **A test can name a function and not call it.** The read closes the row of such a function, so the set can miss work. It does not add false work.

### The functions that the read did not find

A dry run on 2026-12-29 read the clones of 37 homes. The set in the repository has 5,554 rows. The old read of these clones gives 5,627, because the homes have new functions since the last import. The old read found only the declarations with `declare function`. It does not find 1,271 other exported functions: constants with a function type, and functions with an exported name of their own. For example, `cmp` of `@mark1russell7/rational` is a constant.

| Measure | Before | After |
| --- | --- | --- |
| Exported functions in the reports of 37 homes | 8,413 | 9,684 |
| Of these, functions with no property test | 5,173 | 5,820 |
| Rows of the set, with the old rows of the other homes | 5,627 | 6,274 |

No row of before is lost, so the samples of the trial stay. The next daily import writes the new rows. The review of round 1 took its sample from the 5,554 rows of the old read. No judgment examines one of the new types of functions, so the verdict `keep` does not include them.

The read also held all files of one home in memory at one time. The new read holds one file at a time. A test reads 192 MB of files in a heap of 48 MB, and the old read stops there with no memory.

This command counts the targets of a kind and shows ten examples of a seed:

```sh
node packages/gates/src/kind-review-main.ts targets . --kind target-kind.mark1russell7.property-tests --seed examples --size 10
```

## The end of each trial

Two changes after the last review moved the end of each trial:

- **The limits come from a measured share of closes.** A trial has at most 25 open samples and 100 samples in all, and a kind goes live at 3 closes.
- **A trial also ends when the kind gives no other target.** Before, a kind with fewer targets than a trial can draw had a trial with no end. The set of the clone classes has 21 rows, and each row is a sample. So that trial had no verdict, also after each sample timed out.

A trial with no other target waits until the 30 days of its last draw are over, because an import can give new rows. Then the limits apply to the samples that it has. With fewer than 100 samples, one or two closes can be sufficient.

A poor kind closes at a quarter of the low end of the measured share. Its chance to go live must be 10% or less, the error that the design permits. The trial calculates that chance for its count of samples, so a new measure of the share cannot break it. A target that waits for its home keeps the trial open. A program that fails at a record also keeps it open.

This is a simulation of 2027-01-01. It starts from the records of `ontology/trial/`, with the rows of that day, one import each day and no close:

| Kind | Rows | The trial ends, before the change | The trial ends, with the change |
| --- | --- | --- | --- |
| `clone-classes` | 21 | No end in 800 days | `refused` on 2027-01-30, with 21 samples |
| `computation-ranges` | 150 | `refused` on 2027-05-03 | `refused` on 2027-05-03 |
| `property-tests` | 7,081 | `refused` on 2027-05-03 | `refused` on 2027-05-03 |

A close moves the end, and 3 closes make a kind live on that day. One close of the 21 rows is not sufficient, and two are. For the computations, one target for each of the 3 statements can also have a verdict: one close of three makes the kind live.
