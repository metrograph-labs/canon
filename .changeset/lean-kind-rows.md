---
"@mark1russell7/canon-ontology": patch
"@mark1russell7/canon-mcp": patch
---

The target query and the write of the target files need less memory for a large ontology.

- `kindSpace` shares one empty list between all records, so a record with no relation makes no list of its own. At 100,000 targets, the rows go from 239 MiB to 91 MiB.
- `canon targets --write`, `canon targets --check`, `canon board` and `canon claim` hold no record of a derived target file.
- `readOntology` has the new option `onDerivedTarget`: with `derivedTargets: false`, it gets the path of each file that the read leaves out. `planWrite` has the new optional parameter `owned` for these paths.
