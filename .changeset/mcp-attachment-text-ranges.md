---
"@redmine-ts/mcp": minor
---

`attachments_download` returns a text attachment up to 5 MiB, up from 100 KiB, and holds to the result budget. A longer text comes as its first range in `text`, with `text_range`, and `text_read` pages the rest. Its output schema changes to match. `REDMINE_MCP_TOOLS`, `--tools` and the `tools` option list `text_read` beside `attachments_download`. A text over 5 MiB still returns only its metadata and a note. A resource read of `redmine://attachments/{id}` now hides the server's credential, as tool results do.
