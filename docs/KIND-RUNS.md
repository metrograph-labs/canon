# The first run of each target kind

This file has one run for each kind that reads a fact set. An agent of the proposer did the work of one target. The file tells if the work can be done and if its check holds. The runs are from 2026-12-28.

A first run is not the trial of the kind. The trial needs samples that other people close, and only the daily import writes its state in `ontology/trial/`. The section "The trial of a kind" of [the agent page](../AGENTS.md) has the rules. At the time of these runs, each of the three trials has the state `trial`, with 0 of 5 samples closed. No target of these runs is a sample, so the runs do not change a trial.

| Kind | Target of the run | Verdict of the run | Does the run close the target? |
| --- | --- | --- | --- |
| `property-tests` | `mark1russell7-text.compare-code-units` | The work can be done, and the check refuses a fault. | No. The acceptance wants the property in the tests of the home. |
| `clone-classes` | `clone-classes.no-home.layers-of-762372c2` | The work can be done, and the check refuses a wrong answer. | Yes. The finding settles the row, and the set has 38 rows after 39. |
| `computation-ranges` | `computation-ranges.erdos-problems-242.erdos-242.n-10000001-20000000` | The work can be done, and the gate refuses a changed certificate. | Yes. The result settles the range, and the set has 332 rows after 333. |

## The kind `property-tests`

- **The work.** `packages/ontology/src/code-unit-order.test.ts` has two `fast-check` properties for `compareCodeUnits` of `@mark1russell7/text/order`, version 0.0.41. The first compares two texts with the operators `<` and `>`. The second compares a sort with the default sort of JavaScript.
- **The result.** The two properties hold for 1,000 and 500 inputs with the seed 97. The inputs include lone surrogates and characters above U+FFFF.
- **The check.** The test gives the first property three functions with a fault, and the property fails for each one. They are the order of a locale, the order of code points, and a compare with no equal texts.
- **Why it is in canon.** The hash of each fact set depends on this order. The target stays open until `mark1russell7/text` has the property in its own tests.

## The kind `clone-classes`

- **The work.** The class has two copies of `layersOf`: one in `metrograph-labs/ireko` and one in `metrograph-labs/vex`. The work is a decision: one home, or a reason to stay.
- **The result.** The copies stay. The record is `ontology/finding/metrograph-labs.vex.layers-of.json`. The copy in vex is the hand code of a pilot, and a property of vex compares it with the published package `ireko`.
- **The check.** `pnpm canon facts --write` removed the row of the class, and `pnpm canon check` passes. The check refuses the same finding with the result `confirmed`.
- **What the kind does not see.** 19 of the 39 rows are copies of `mark1russell7/ste-lint` in the folder `tools/ste-lint` of `mark1russell7/AsyncBrowserContext`. One record can settle all of them, but the kind gives 19 targets.

## The kind `computation-ranges`

- **The work.** The range is `n` from 10,000,001 to 20,000,000 of `Erdos242.erdos_242`. The program is `unit-fractions.ts` of `mark1russell7/algebra`. It gives a ledger of the 6 open classes modulo 840. A cover that canon has settles each other class.
- **The result.** The ledger has 142,858 triples and 7,927,333 bytes. The record is `ontology/result/mark1russell7.algebra.erdos-straus-ledger-840-20000000.json`. The range was known before, so this result is no new mathematics.
- **The check.** The verify gate started the run again, got the same hash, and gave the verdict `verified`. The table below shows the check on four texts.
- **The count of ranges.** The plans of the 7 statements have 335 ranges. Results had two of them, so the kind started with 333 open ranges. A test holds that each range is open or has results that settle it. Since 2026-12-28 the set starts after the public checks, and it has 150 ranges of 3 statements. [The review of the kinds](KIND-REVIEWS.md) tells why.

| Certificate | Hash | Check |
| --- | --- | --- |
| The full ledger | `06f4ca147ae277c1`, the hash of the record | accepts it |
| One changed digit in the line of 9,999,889 | `03f70d75078240be` | refuses it: the triple is not a solution |
| The line of 9,999,889 is gone | `34406ce92f06172a` | refuses it: the next line has a different value |
| The full lines of the first half | `cd9173f776f451af` | refuses it: the ledger stops before 10,465,081 |

The run found two faults in the gates, and the same change repairs them:

- The verify gate accepted a check that accepts each text. The gate also gives the check the full lines of the first half of the output, and the check must refuse them.
- A result can have a scope with more values than its check examines. `pnpm canon check` refuses a finite scope when the check does not name its two ends. It also refuses a scope with no last value when the check names a larger number.

Two limits stay, so a reviewer must read the check:

- No gate compares the classes of a scope with the classes that the check examines. Compare `modulus` and `residues` with the arguments of the check.
- The gates read the numbers of the check command, not its code. A check can name a last value and not use it. The half of the output finds this fault only when the check accepts full lines with no end.
