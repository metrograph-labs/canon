---
"@mark1russell7/canon-ontology": patch
"@mark1russell7/canon-mcp": patch
---

The packages use `@procedures/gh` 0.78. On some machines, the name of the GitHub API resolves to a loopback address for a time. The client then looks the name up again for at most 30 seconds, and it does not connect to that address. When no lookup gives a good address, the error names the host, the address and the resolver. A program with a meter provider gets the count of these lookups in the metric `http.host.lookups`.
