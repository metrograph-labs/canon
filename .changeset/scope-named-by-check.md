---
"@mark1russell7/canon-ontology": patch
---

The check of the ontology refuses a result about a problem when its scope is finite and its check command does not name the two ends of the scope. It also refuses a scope with no last value when the check command names a larger number. Before, a scope with more values than its check examines removed open ranges from the fact set `computation-ranges`.
