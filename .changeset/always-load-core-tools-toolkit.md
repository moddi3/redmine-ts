---
"@redmine-ts/toolkit": patch
---

`issue_context` and `reference_data` carry `"anthropic/alwaysLoad": true` in `_meta`, so Claude Code loads their schemas upfront instead of behind its tool search. The `_meta` type of `RedmineTool` now has both keys optional.
