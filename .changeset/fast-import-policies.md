---
"@mark1russell7/canon-ontology": patch
---

The function `importPoliciesOf` reads the records a fixed number of times. Before, it read all records again for each repository. The policies are the same.
