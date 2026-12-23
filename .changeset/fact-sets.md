---
"@mark1russell7/canon-ontology": patch
---

A target kind can read a fact set: a record with rows of facts from outside the ontology, with its source and the hash of its rows. The new command `canon facts` shows and writes the sets, and `canon kinds --draft` prints the record of a kind that reads one. `factSetRecord`, `readFactRows` and `factSubjectsOf` give the same in code. The level is PATCH: before 1.0.0, a new feature raises PATCH.
