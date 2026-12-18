---
"@redmine-ts/toolkit": minor
"@redmine-ts/mcp": minor
---

`text_read` takes `from_end: true`. It returns the last part of a text that fits the result budget, from a line start. So one call shows the error at the end of a log or build output. `text_read` refuses a call with both `from_end` and `offset`.
