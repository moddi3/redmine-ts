---
"@redmine-ts/toolkit": minor
"@redmine-ts/mcp": minor
---

`text_read` takes `from_end: true` and returns the last part of a text that fits the result budget. The part starts at a line start, so a log or build output shows its error in one call. A call with both `from_end` and `offset` is refused as invalid input.
