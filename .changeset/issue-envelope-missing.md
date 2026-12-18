---
"@redmine-ts/sdk": minor
"@redmine-ts/toolkit": patch
"@redmine-ts/mcp": patch
---

A `GET` of one record, such as `issues.get`, now rejects when Redmine answers 2xx with an empty body or without an object under the root key. It used to resolve to `undefined`. The call throws a `RedmineError` of kind `protocol` with `data.reason` `"missing_record"`. `data.status` holds the status, and `data.body` holds up to 2 KiB of the response. Code that switches on `data.reason` gets this new value.

A write that answers this way still resolves, because Redmine made the change.

With `as`, a `users/current.json` answer without `user` now fails with `missing_record` in place of `switch_user_rejected`. The client sends nothing as the other user in either case.

`issue_context`, `text_read`, `text_edit` and `issues_apply_update` now return a tool error that names the status and the body, where they threw a `TypeError` before. API keys in that body are hidden, as in every other result. When the read after a write gets such an answer, the write still succeeds.
