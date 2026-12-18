---
"@redmine-ts/mcp": minor
---

`issues_create` with `uploads` now returns `attachments` in the order of `uploads` and `not_attached` for the uploads Redmine dropped, read from the create's own response. With `include: ["attachments"]`, its `attachments` come in the short form of `issue_context`. `issues_create` and `issues_update` refuse two tokens with the same attachment id before sending anything.
