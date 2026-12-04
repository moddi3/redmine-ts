---
"@redmine-ts/mcp": minor
---

The server now lists and calls the tools of `@redmine-ts/toolkit`, and its answers to `initialize`, `tools/list` and `resources/templates/list` are unchanged. Exports that moved to the toolkit are gone from this package: import `localFiles` from `@redmine-ts/toolkit/node` instead of `@redmine-ts/mcp/node`, and the `LocalFiles` and `Observation` types from `@redmine-ts/toolkit`. `RedmineMcpOptions` is gone too. `createRedmineMcpServer` takes `RedmineToolsOptions` from `@redmine-ts/toolkit`.
