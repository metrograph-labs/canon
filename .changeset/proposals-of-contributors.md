---
"@mark1russell7/canon-ontology": minor
"@mark1russell7/canon-mcp": patch
---

A contributor proposes a target: the kind `proposal` of the grammar, and the gap `proposed` of the target query. The type `Gap` has a new member, so a `Record<Gap, T>` of a user needs a value for `proposed`. The MCP tool `get_target` gives the `proposer` of a target.
