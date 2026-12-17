---
"@redmine-ts/toolkit": patch
"@redmine-ts/mcp": patch
---

A tools selection that lists nothing because `attachments_save` has no files directory now says so. Before, the error blamed the access mode. Over stdio the error names `REDMINE_MCP_FILES_DIR`. Over HTTP it says that the server serves no local files.
