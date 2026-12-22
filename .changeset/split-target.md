---
"@mark1russell7/canon-ontology": minor
---

A new gap `split-target`: each claimable target of the size L or XL gives a target to split it into small targets. A proposal has the new optional attribute `splits` with the id of the large target. The check refuses a split that loses a check of the large target, that has a part that is not small, or whose targets wait for each other. The large target waits for its open parts. The new exports are `checkSplits`, `splitsOf`, `uncoveredChecks`, `waitLoops`, `PART_SIZES` and `LEAST_PARTS`.
