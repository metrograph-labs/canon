---
"@mark1russell7/canon-ontology": minor
"@mark1russell7/canon-mcp": patch
---

The import reads the test gates of each home repository: `mutation`, `property`, `speed` and `rigs`. Each repository record gets the attribute `test_gates`, with the time of the read and the necessary checks of the branch. The new module `test-gates.ts` gives `readTestGates`, `gatesOf`, `withTestGates` and their parts.

The target query gets the gap `test-gate`. A home with no mutation, property or speed gate, or with a gate that is not a necessary check, gives one target in that home. This change breaks the API, because the type `Gap` gets a new member. The tool `list_targets` of `canon-mcp` accepts the gap `test-gate`.
