---
"@redmine-ts/mcp": minor
---

`issues_update` with `uploads` now returns `attachments`, the files the update attached, so an agent no longer reads the issue again to learn their ids. Each file comes as `issue_context` lists it, `{id, filename, filesize, content_type, description}`, in the order of `uploads`. The tool finds them in the journal that the update added, with the same reads it already makes for `notes`, now also when `uploads` comes without `notes`. With `private_notes`, Redmine puts the files in a public journal of their own, and the tool finds them there. `attachments` is left out when the tool cannot tell which journal holds the files, such as when the same user attaches as many files to the issue at the same time, or when a read fails after the update. The files are attached all the same.
