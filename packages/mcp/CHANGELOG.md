# @mark1russell7/canon-mcp

## 0.1.1

### Patch Changes

- 9c6e3b5: Each claim has a scope: the values of one integer variable that a result settles, or that the statement of a problem covers. The new module `scope.ts` gives `readScope`, `canonicalScope`, `sameScope`, `inScope` and `scopeText`.
  
  A status claim is `checked` only when a result has the scope of its problem. A result of another scope gives the new state `partial`, and the target of the problem lists it in `partial`. `claimFails` tells which claims fail the gate. This change breaks the API, because the type `ClaimState` gets a new member and `ResultClaim` gets the field `full`. The tool `get_target` of `canon-mcp` gives the field `partial`.
- b9de4b7: The import reads the test gates of each home repository: `mutation`, `property`, `speed` and `rigs`. Each repository record gets the attribute `test_gates`, with the time of the read and the necessary checks of the branch. The new module `test-gates.ts` gives `readTestGates`, `gatesOf`, `withTestGates` and their parts.
  
  The target query gets the gap `test-gate`. A home with no mutation, property or speed gate, or with a gate that is not a necessary check, gives one target in that home. This change breaks the API, because the type `Gap` gets a new member. The tool `list_targets` of `canon-mcp` accepts the gap `test-gate`.
- Updated dependencies [1b4ae36]
- Updated dependencies [9c6e3b5]
- Updated dependencies [7f383c3]
- Updated dependencies [44b9734]
- Updated dependencies [5173354]
- Updated dependencies [ca0cf9c]
- Updated dependencies [34b1105]
- Updated dependencies [ffa4311]
- Updated dependencies [e1d18b7]
- Updated dependencies [b9de4b7]
  - @mark1russell7/canon-ontology@0.2.0

## 0.1.0

### Minor Changes

- 42506b6: The server of the Model Context Protocol of canon is a public package on npm: `@mark1russell7/canon-mcp`. It gives five tools: `list_targets`, `get_target`, `claim`, `rules` and `check`.

### Patch Changes

- Updated dependencies [d20fa7e]
  - @mark1russell7/canon-ontology@0.1.0
