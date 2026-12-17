---
"@redmine-ts/mcp": patch
---

`tools/list` marks `issue_context` and `reference_data` with `"anthropic/alwaysLoad": true` in `_meta`, so Claude Code loads them without a tool search. Every other tool stays deferred. `alwaysLoad` on the server's entry in Claude Code's configuration loads every tool upfront, or none.
