---
"@mark1russell7/canon-ontology": patch
"@mark1russell7/canon-mcp": patch
---

The lanes of the spaces: in which spaces a change merges, and the guards that it does not have.

- `laneVerdict`, `laneVerdicts` and `guardsOfChange` of canon-ontology give the verdicts, and `canon spaces --lanes` shows them.
- The new tool `lanes` of canon-mcp gives the same verdicts. With `repository`, it also gives the guards that the last read of that repository does not show.
- `readTestGates` also reads the merge rule of the branch, into the new field `merge_rule` of `test_gates`. So `guardGapsOf` also names the guards `pull-request` and `review`. A repository can now have two rows: the guards that the read does not find, and the guards that have no read.
- Each tool of canon-mcp gives a span when the program has an OpenTelemetry SDK. Before, a call gave only a metric point.
