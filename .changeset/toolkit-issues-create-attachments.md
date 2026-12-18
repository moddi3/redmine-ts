---
"@redmine-ts/toolkit": minor
---

`issues_create` with `uploads` returns `attachments`, the files it attached, in the order of `uploads`. It returns `not_attached`, the indexes of the uploads Redmine dropped for their new `filename`. The tool adds `attachments` to `include` and reads both from Redmine's 201 response, so the create stays one request. With `include: ["attachments"]`, `attachments` lists every file of the new issue in the short form of `issue_context`, without `content_url`, `author` and `created_on`. With `uploads` too, the uploaded files come first and the other files follow. Without that `include`, `attachments` lists only the uploaded files.

`issues_create` and `issues_update` refuse two upload tokens with the same attachment id, such as `144.9f86` and `0144.9f86`, before they send anything. `issues_create` also refuses what `issues_update` refuses: an entry without a token, a token not in the form `<id>.<hex digest>`, and a description over 255 characters.
