---
"@redmine-ts/mcp": patch
---

A message that refuses a file over a limit now shows a size above that limit. A file one byte over 5 MiB read "5.0 MB, over the 5.0 MB limit" and now reads "5.1 MB, over the 5.0 MB limit". The `attachments_upload_link` description rounds a configured `REDMINE_MCP_UPLOAD_LINK_MAX_BYTES` down, so it never states more than a link accepts. A limit under 1 KiB reads in bytes.
