---
"@mark1russell7/canon-ontology": minor
---

The limits of a trial come from a measured share of closes. `CLOSE_SAMPLE` is the record of that share, with the counts of each public repository and no name of a person. `trialPlanOf` gives the wave, the count, the days and the floor from a share with its interval, a power and an error. `trialLimits` gives the limits of today: 25 open samples, 100 samples in all, 30 days and the floor 0.0102.

- Removed: `TRIAL_WAVE`, `TRIAL_MOST`, `TRIAL_DAYS`, `TRIAL_FLOOR`, `TRIAL_LIMITS` and `trialLimitsOf`. Use `trialLimits` and `trialPlanOf`.
- `mergerClassOf` gives the class of the account that merged a close: the owner, another person, a bot or the author. A close that its author or a bot merged does not close a sample. `mergeCounts` now needs the field `author`.
- `decideTrial` makes a kind live only when its closes reach the floor also if no other sample closes. A gone sample keeps its place in the count.
- `withMergers` adds the account that merged to each close.
