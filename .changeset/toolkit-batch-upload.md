---
"@redmine-ts/toolkit": minor
---

Breaking: `attachments_upload` takes `files`, a list of 1 to 20 entries, and returns `{uploads}`, one reference per entry in order. Each entry takes the fields the tool took before. With `path`, `filename` defaults to the last segment of the path. The tool checks every entry before it sends anything. When Redmine refuses a file after it stored earlier ones, the error data has `kind: "upload_stopped"`, the stored references in `uploads`, and the failed index in `failed`, so a retry sends only the rest. An unknown key inside a list entry is now named in the error, such as `unknown argument "path"; files[0] takes ...`.
