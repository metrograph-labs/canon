---
"@mark1russell7/canon-ontology": patch
---

The index of the targets has two new folders: `ids/` gives the number of a target by its id, and `words/` gives the targets of each word of the ids, the titles and the homes. The new function `openTargetIndex` uses them for a count, for each page of a list, for one target and for a search. Each query reads a few files and never all targets, and the option `onRead` gives the plan of the query. The new function `ontologyReader` reads the ontology again after a change, and it gets the contents of the changed files only.
