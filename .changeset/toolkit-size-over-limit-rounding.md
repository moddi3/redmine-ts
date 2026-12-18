---
"@redmine-ts/toolkit": patch
---

When a tool or the `redmine://attachments/{id}` resource refuses a file over a limit, it rounds the file's size up and the limit down. The size then always reads above the limit. Descriptions round a limit down, so they never state more than a tool accepts. The `attachments_upload_link` description states an `uploadLinks.maxBytes` under 1 KiB in bytes.
