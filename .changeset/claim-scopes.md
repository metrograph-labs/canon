---
"@mark1russell7/canon-ontology": minor
"@mark1russell7/canon-mcp": patch
---

Each claim has a scope: the values of one integer variable that a result settles, or that the statement of a problem covers. The new module `scope.ts` gives `readScope`, `canonicalScope`, `sameScope`, `inScope` and `scopeText`.

A status claim is `checked` only when a result has the scope of its problem. A result of another scope gives the new state `partial`, and the target of the problem lists it in `partial`. `claimFails` tells which claims fail the gate. This change breaks the API, because the type `ClaimState` gets a new member and `ResultClaim` gets the field `full`. The tool `get_target` of `canon-mcp` gives the field `partial`.
