---
"@mark1russell7/canon-ontology": minor
---

The data of canon loads into the ontology engine `@mark1russell7/ontology` with no loss. The kinds of canon are an add-on of the engine.

- `engineAddOn(grammar)` gives the kinds, the relations and the facets of the grammar as an add-on of the engine. `engineRegistry(grammar)` gives the registry of the engine with the spine and this add-on.
- `engineAddOn` throws an `EngineGrammarError` when the grammar has a rule that the engine cannot keep. Each problem has the path of the rule in the grammar.
- `loadIntoEngine(registry, records)` loads each record and each relation. It gives a problem for each value that the engine changes or refuses.
- `pnpm canon engine` loads the records and checks the generated files of `schema/engine/`. `pnpm canon engine --write` writes these files again.
- `checkOntology` refuses a `valid_from` after its `valid_to`. `timesInOrder` compares the two instants, also with two offsets.
- The grammar closes the shapes of a scope and of a test gate. The patterns of a time and of an address are the full rules. Records that the check accepted before can fail, so this change can break a caller.
