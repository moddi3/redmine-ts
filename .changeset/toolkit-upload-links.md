---
"@redmine-ts/toolkit": minor
---

`createRedmineTools` takes `uploadLinks`, an object with `maxBytes` and `create(files)`, which returns one link for each file in order, and then lists `attachments_upload_link`. The tool takes `files: [{filename, content_type, description}]` and returns `{links, expires_at, max_bytes}`. The description of `attachments_upload` points to it when it is listed. The `UploadLinks`, `UploadLinkFile`, and `WorkflowSettings` types are exported. `noneListed` takes `WorkflowSettings`, `{dir, textFormatting, readsMore, uploadLinks}`, as its fourth argument in place of `dir`, so `uploadLinks: {maxBytes}` lists the link tool as `createRedmineTools` does.
