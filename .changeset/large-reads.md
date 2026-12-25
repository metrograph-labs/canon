---
"@mark1russell7/canon-ontology": patch
"@mark1russell7/canon-mcp": patch
---

The reads of the targets hold less memory for a large ontology.

- `canon targets --json` writes groups of 500 targets. The bytes stay the same. V8 refuses one text of approximately 370,000 targets.
- `readOntology` has the option `derivedTargets`. With `false`, it leaves out the targets that the query wrote. The function `isDerivedTarget` tells which records these are.
- `targetIndexFiles` gives the files of the target index one at a time. `targetIndexDrift` accepts them, and it accepts a reader of one file.
- The text of `ontologyStamp` is a hash, so it does not grow with the count of files.

The level is PATCH: new exports and a new optional parameter before 1.0.0.
