---
"@redmine-ts/toolkit": patch
"@redmine-ts/mcp": patch
---

A tools selection that lists nothing because `attachments_save` has no files directory now says so and names `REDMINE_MCP_FILES_DIR` and the `files` option. Before, the error blamed the access mode.
