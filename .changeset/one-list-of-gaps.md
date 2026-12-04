---
"@mark1russell7/canon-ontology": patch
"@mark1russell7/canon-mcp": patch
---

The ontology exports `GAPS`, the one list of the kinds of gap, and the type `Gap` comes from it. The tool `list_targets` of the MCP server reads the kinds from `GAPS`, so a new kind of gap changes one file. A test holds the gap enums of `schema/grammar.json` and `schema/engine/` equal to `GAPS`.
