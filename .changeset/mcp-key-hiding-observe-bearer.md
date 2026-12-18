---
"@redmine-ts/mcp": patch
---

The `url` that the `observe` option of `createRedmineMcpServer` gets now shows `[hidden by @redmine-ts/toolkit]` where a caller wrote the credential into a path or a query, such as through `raw_request`. Tool results of `createRedmineMcpServer` now hide each token of 20 characters or more that a `BearerSource` in `auth.bearer` returns. `docs/mcp/security.md` now states what the server hides and what it does not.
