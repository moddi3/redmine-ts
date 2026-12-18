---
"@redmine-ts/sdk": minor
---

`issues.create`, `issues.update`, `news.create`, `news.update`, `wiki.update` and `documents.create` now refuse four kinds of `uploads` entries that Redmine would not attach, with `invalid_input`, before they send anything. They refuse an entry without a token, a token that Redmine cannot read, two tokens of one file, and a `description` over 255 characters after Redmine strips its ends. Redmine answered such a `description` with success and dropped the file. The check leaves `filename` alone, and Redmine still drops a file whose name it refuses, such as one over 255 characters. The check also runs on a list of references alone. The error names the entry, such as `uploads[1].description is 300 characters`. The new export `checkUploads(uploads)` runs the same checks without a request and returns the attachment id of each token.
