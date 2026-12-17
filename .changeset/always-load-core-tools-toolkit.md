---
"@redmine-ts/toolkit": minor
---

`issue_context` and `reference_data` carry `"anthropic/alwaysLoad": true` in `_meta`, so Claude Code loads their schemas upfront instead of behind its tool search. Breaking: those two tools now always carry `_meta`, so a present `_meta` no longer means a result budget is set. The `_meta` type of `RedmineTool` now has both keys optional, and code that reads `"anthropic/maxResultSizeChars"` must handle `undefined`.
