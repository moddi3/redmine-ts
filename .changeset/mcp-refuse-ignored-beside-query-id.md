---
"@redmine-ts/mcp": minor
---

`time_entries_list` refuses `from` and `to` next to `query_id` before sending, because Redmine ignores them there and returns the saved query's own period. The `query_id` description says so.
