---
"@redmine-ts/mcp": patch
---

A server from `createRedmineMcpServer` now hides the tokens that a `BearerSource` in `auth.bearer` returns in tool results. Before, it hid only a credential given as a string. The server also shows `[hidden by @redmine-ts/toolkit]` in place of the credential in the `url` that `observe` gets. `docs/mcp/security.md` now lists what the server hides and what it does not.
