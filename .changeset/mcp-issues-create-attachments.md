---
"@redmine-ts/mcp": minor
---

`issues_create` now tells the agent which files it attached, with the ids that `attachments_download` takes. It also names the uploads Redmine dropped, so the agent need not read the new issue again. With `include: ["attachments"]`, its files come in the short form of `issue_context`, which has no `content_url`. `issues_create` and `issues_update` refuse an upload that names a file already in `uploads` before they write anything.
