---
"@mark1russell7/canon-ontology": patch
"@mark1russell7/canon-mcp": patch
---

The MCP server reads the records one time while no file of the clone changes. Before, each call of a tool read all of the records again. A pull of the clone or an edit of a record shows at the next call, as before. The ontology package has the new function `ontologyStamp`, which gives the state of the files with no read of their contents. The level is PATCH: before 1.0.0, a new feature raises PATCH.
