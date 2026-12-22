---
"@mark1russell7/canon-ontology": patch
---

`importPolicyOf` and `canon spaces --policy <owner/name>` give the spaces, the packages and the vets as data for the option `spaces` of `@mark1russell7/boundaries`. With this data, the import check of a repository refuses a dependency on a less strict space that no vet covers. A record of the kind `vet` has the new optional field `integrity`, the hash of the archive in a lockfile. PATCH: new backward compatible features before 1.0.0.
