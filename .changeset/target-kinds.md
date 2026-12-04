---
"@mark1russell7/canon-ontology": minor
"@mark1russell7/canon-mcp": patch
---

A contributor proposes a target kind: the kind `target-kind` of the grammar. Its program is a Vex expression that the target query evaluates at each record of one kind. Its targets have the gap `kind` and no file. The type `Gap` has a new member, so a `Record<Gap, T>` of a user needs a value for `kind`. New exports: `kindTargetsOf`, `kindProgram`, `kindSpace`, `evaluateKind`, `kindTargetId`, `textsOf`, `workKey`, their constants and their types. The command `canon kinds` shows each kind with the count of its targets and its failures. The MCP tool `get_target` gives the `target_kind` of a target.
