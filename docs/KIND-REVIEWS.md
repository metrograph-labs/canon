# The review of each target kind

A review tells if the targets of a kind are good. An agent of the proposer opens a sample of the targets and judges each one. The numbers of the sample give the verdict: `keep`, `change` or `drop`.

A review is not the trial record of the kind. In `ontology/trial/`, other people close samples, and only the daily import writes that state. A review changes no trial record, and it makes no kind live. It tells if the work of the trial is worth the time of other people.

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

The share of good targets has a Wilson interval at 95%. The floor is 0.5, as in the trial of a kind.

- **`keep`**: the low end is 0.5 or more. That is 12 of 15, or 11 of 14.
- **`drop`**: the high end is less than 0.5. That is 3 or fewer of 15, or 3 or fewer of 14.
- **`change`**: each other result.

When one fault has one cause in the generator, the change repairs the generator one time. A second review then draws a new sample with a new seed, and its verdict is the last one. When no repair is possible, the verdict of round 1 is the last one.

### The case against each kind

- **`clone-classes`**: one decision settles many rows. The kind counts a copied file one time for each of its functions. It calls code homeless when its home is one of the repositories of the class.
- **`computation-ranges`**: each range is below 1,000,000,000. Other people checked these statements much further, so a certificate for a range gives no new fact.
