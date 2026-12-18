---
"@redmine-ts/sdk": minor
---

The package exports `ACCESS_MODES`, the access modes least strict first, and `isAtLeastAsStrict(mode, than)`, which is true when `mode` refuses everything that `than` refuses. `Access` is now the type of an entry of `ACCESS_MODES`, with the same three values.
