---
"@redmine-ts/mcp": minor
---

Over stdio, `REDMINE_MCP_READ_DIRS` names more directories that `attachments_upload` reads by absolute path, and `REDMINE_MCP_READ_ROOTS=true` lets it read the client's MCP roots, on both the 2025 and the 2026-07-28 protocol revisions. Both are off by default, need `REDMINE_MCP_FILES_DIR`, and never let a tool write outside the files directory.
