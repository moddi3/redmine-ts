---
"@redmine-ts/toolkit": patch
"@redmine-ts/mcp": patch
---

Fix `issue_context` returning the whole description when the result does not fit the budget even with the description cut. It now keeps the description cut, with `description_range` for `text_read`, because that result is the smaller one.
