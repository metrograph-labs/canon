---
"@mark1russell7/canon-ontology": patch
---

The check of the ontology compiles the schemas of one grammar one time. Before, each call compiled each schema again, and that was the largest part of its CPU time.
