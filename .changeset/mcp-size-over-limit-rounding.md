---
"@redmine-ts/mcp": patch
---

When the server refuses a file over a limit, it states a size above that limit. A file one byte over 5 MiB read "5.0 MB, over the 5.0 MB limit" and now reads "5.1 MB, over the 5.0 MB limit". The `attachments_upload_link` description rounds `REDMINE_MCP_UPLOAD_LINK_MAX_BYTES` down, so 5,000,000 reads as 4.7 MB.
