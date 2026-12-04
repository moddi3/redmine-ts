---
"@redmine-ts/sdk": minor
---

Two inputs that Redmine ignores next to `query_id` now throw `invalid_input` before any request. `timeEntries.list` refuses `from` and `to` next to `query_id`, because Redmine reports the saved query's own period instead. `issues.list` refuses `paging: "keyset"` next to `query_id`, because Redmine ignores the keyset's `issue_id` bound and every page would be the first. `sort` and `include` still work next to `query_id`.
