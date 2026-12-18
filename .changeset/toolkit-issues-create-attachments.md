---
"@redmine-ts/toolkit": minor
---

`issues_create` with `uploads` now returns the files it attached. `attachments` lists them in the order of `uploads`, and `not_attached` gives the indexes of the uploads Redmine dropped for their new `filename` while still answering 201. The tool asks Redmine for `include=attachments` and reads both from the create's own response, so it sends no other request. With `include: ["attachments"]` and no `uploads`, `attachments` lists every file of the new issue in the same short form as `issue_context`, without `content_url`, `author` and `created_on`.

`issues_create` and `issues_update` now refuse `uploads` before sending anything when two tokens carry the same attachment id, such as `144.9f86` and `0144.9f86`, which name the same file. `issues_create` also refuses an entry without a token, a token not in the form `<id>.<hex digest>`, and a description over 255 characters, as `issues_update` does.
