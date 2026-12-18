---
"@redmine-ts/toolkit": minor
---

`createRedmineTools` takes `uploadLinks`, an object with `maxBytes` and `create(file)`, and then lists `attachments_upload_link`. The tool takes `files: [{filename, content_type, description}]` and returns `{links, expires_at, max_bytes}`. The description of `attachments_upload` points to it when it is listed. The `UploadLinks` and `UploadLinkFile` types are exported, and `noneListed` takes the link limit as a fifth argument.
