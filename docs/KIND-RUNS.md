# The first run of each target kind

This file has one run for each kind that reads a fact set. An agent of the proposer did the work of one target. The file tells if the work can be done and if its check holds. The runs are from 2026-12-28.

A first run is not the trial of the kind. The trial needs samples that other people close, and only the daily import writes its state in `ontology/trial/`. The section "The trial of a kind" of [the agent page](../AGENTS.md) has the rules. At the time of these runs, each of the three trials has the state `trial`, with 0 of 5 samples closed. No target of these runs is a sample, so the runs do not change a trial.

| Kind | Target of the run | Verdict of the run | Does the run close the target? |
| --- | --- | --- | --- |
| `property-tests` | `mark1russell7-text.compare-code-units` | The work can be done, and the check refuses a fault. | No. The acceptance wants the property in the tests of the home. |

## The kind `property-tests`

- **The work.** `packages/ontology/src/code-unit-order.test.ts` has two `fast-check` properties for `compareCodeUnits` of `@mark1russell7/text/order`, version 0.0.41. The first compares two texts with the operators `<` and `>`. The second compares a sort with the default sort of JavaScript.
- **The result.** The two properties hold for 1,000 and 500 inputs with the seed 97. The inputs include lone surrogates and characters above U+FFFF.
- **The check.** The test gives the first property three functions with a fault, and the property fails for each one. They are the order of a locale, the order of code points, and a compare with no equal texts.
- **Why it is in canon.** The hash of each fact set depends on this order. The target stays open until `mark1russell7/text` has the property in its own tests.
