---
"@mark1russell7/canon-ontology": minor
---

A new target kind starts in a trial: the new kind `trial` of the grammar. The daily import draws samples of the kind, and only the samples are claimable. The closes of the samples decide if the kind goes live or is refused. The field `state` of a target kind is removed, so a record with it is not valid. `TargetCounts` has the new field `byKind`, and a count record has the rows `by_kind`. The engine keeps the keyword `maxItems`. New exports: `planTrial`, `decideTrial`, `readTrial`, `trialRecord`, `trialIdOf`, `trialStatusOf`, `kindStatesOf`, `programHashOf`, `kindTargetPrefix`, `namesOf`, `closesOfItem`, `githubCloseSearch`, their constants and their types. The command `canon trials` shows each trial, and `canon trials --write --commit <sha>` writes the next version of each trial.
