---
"@mark1russell7/canon-ontology": minor
---

The import reads each URL through `polite-crawler/api`, at the pace of its host. The new function `politeFetch` gives this fetch. Only the requests to the API of GitHub send the token `githubToken`.

This change breaks the API: `readHomeFacts` now gives a promise, and its default fetch is `politeFetch`. Its fetch, and the field `fetch` of `CliOptions`, can give the answers at once or in a promise (`UrlFetch`). The command `import` also uses `CliOptions.fetch`.
