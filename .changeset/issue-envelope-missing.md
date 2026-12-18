---
"@redmine-ts/sdk": patch
"@redmine-ts/toolkit": patch
"@redmine-ts/mcp": patch
---

A `GET` of one record, such as `issues.get`, that answers 2xx without an object under its root key now fails with `protocol` and `data.reason` `"missing_record"`, with the status and the body. It used to resolve to `undefined`. So `issue_context`, `text_read`, `text_edit` and `issues_apply_update` return a tool error that names what Redmine answered, where they threw a `TypeError` before. A write that answers so still resolves, because Redmine made the change. An impersonation check whose `users/current.json` answer holds no `user` now fails with that error, in place of `switch_user_rejected`, and sends nothing as the other user either way.
