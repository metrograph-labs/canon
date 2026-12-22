---
"@mark1russell7/canon-ontology": patch
---

The ontology has the kind `closed`: a ledger of the targets that a merged pull request closed. Each record has the target, its size, the pull request, its author and the commit of the change. `closedTargetsOf` reads the ledger, `newClosedTargets` finds the targets that it does not have, and `githubPullSearch` reads the merged pull requests that name a target. The level is PATCH: before 1.0.0, a new feature raises PATCH.
