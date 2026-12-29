---
"@mark1russell7/canon-ontology": patch
---

The target query needs less memory. Relations with no qualifiers and no envelope share one frozen empty object, and the index of the relations makes no new key text for each relation. At 9,958 targets, the smallest heap in which `canon index` passes goes from 109 MiB to 93 MiB. The targets and the index have the same bytes.
