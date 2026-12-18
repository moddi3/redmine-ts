---
"@redmine-ts/toolkit": patch
"@redmine-ts/mcp": patch
---

`issue_context` now cuts a long description when the result goes over the budget even with the description cut. Before, it returned the whole description, which made the result larger.
