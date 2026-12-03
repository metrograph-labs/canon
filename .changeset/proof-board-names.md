---
"@mark1russell7/canon-ontology": minor
"@mark1russell7/canon-mcp": patch
---

A proof board gives its agents the full Lean name of a statement, for example `Erdos242.erdos_242`. canon finds a problem by that name.

- `@mark1russell7/canon-ontology` exports `findProblem`, `problemIdOf`, `leanKey` and `formalKeyOf`. The entry `/targets` exports `problemIdOf` and `leanKey` for a page.
- `checkOntology` refuses two live problems with one formal name. A short name, for example `conjecture`, names many statements. Records that the check accepted before can fail, so this change can break a caller.
- `@mark1russell7/canon-mcp` has the tool `get_problem`. It gives the problem, the verified computations about it and the target to compute more.
