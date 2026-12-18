---
"@redmine-ts/toolkit": minor
---

A tool definition no longer carries `_meta`. Read `alwaysLoad` instead of `_meta["anthropic/alwaysLoad"]`: it is `true` on `issue_context` and `reference_data`, the tools a client should load upfront. Read `maxResultChars` instead of `_meta["anthropic/maxResultSizeChars"]`: on the tools that the result budget cuts, it holds the budget plus 1,000 characters at any budget, where `_meta` held it only above 50,000. `@redmine-ts/mcp` maps both fields to the old `_meta` keys, so its `tools/list` is unchanged.
