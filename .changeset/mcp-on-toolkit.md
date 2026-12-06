---
"@redmine-ts/mcp": minor
---

The server now lists and calls the tools of `@redmine-ts/toolkit`, and its answers to `initialize`, `tools/list` and `resources/templates/list` are unchanged. Import `localFiles` from `@redmine-ts/toolkit/node` instead of `@redmine-ts/mcp/node`, and the `LocalFiles` type from `@redmine-ts/toolkit`. Add `@redmine-ts/toolkit` to your own dependencies for these imports. `RedmineMcpOptions` and `Observation` stay in the main entry, and `RedmineMcpOptions` holds the options of `createRedmineTools`.
