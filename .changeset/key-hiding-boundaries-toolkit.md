---
"@redmine-ts/toolkit": minor
---

`hidingKeys(fetch, redact)` now reads every response body as text, a successful download included. It used to pass a response through unread when the request carried `Accept: */*`, which the SDK sends for a download. A client that downloads files through `hidingKeys` now gets changed bytes. Such a client needs `hidingKeys(fetch, redact, { errorsOnly: true })`. With that option, `hidingKeys` passes each successful response through unread and still hides keys in the others.

The tools now download every file through a client with `errorsOnly`. `attachments_download`, `attachments_save`, `text_read` and `readText` of `redmine://attachments/{id}` get a file's bytes whatever `Accept` header the SDK sends. `attachments_download` and `readText` still hide the credential in the text of a text file. A failed download still has its keys hidden.

`text_edit` now returns an error result of kind `invalid_input` when hiding one of its credentials forms another in the text. It used to reject the promise of `call` with a plain `Error`. It writes nothing in either case.
