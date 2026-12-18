---
"@redmine-ts/mcp": minor
---

Breaking: `attachments_upload` uploads 1 to 20 files in one call. It takes `files: [{filename, content_text | content_base64 | path, ...}]` and returns `{uploads}`, one reference per file in order, to pass as `uploads` of the create and update tools.
