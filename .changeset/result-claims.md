---
"@mark1russell7/canon-ontology": patch
---

The new query `resultClaimsOf` gives each claim that needs a result record, with its state: `checked` or `not checked`. A claim is a problem with the status `solved` or `disproved`, or a relation `solves`. The command `canon results` shows the claims. `canon results --check` gives exit code 1 when a claim is not checked.
