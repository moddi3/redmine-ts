---
"@redmine-ts/sdk": minor
---

`isApiPath(url)` is exported. It says whether `url`, absolute or relative to `baseUrl`, ends in a lower-case `.json` or `.xml`. Redmine answers 401 to a valid key on any other path, so a caller of `rm.request` can tell that 401 from a refused key.
