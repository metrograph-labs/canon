---
"@mark1russell7/canon-mcp": patch
---

The tool `list_targets` has two new optional inputs: `words` gives the targets that have each word of a search, and `offset` gives a later page of the list. After a change of one record, the server gets the contents of that file only. Before, it read each file of the ontology again. The tools `get_target`, `claim` and `get_problem` find a target with a map of the ids. The new metric `canon.ontology.files.read` gives the count of the files that each look at the clone reads.
