---
"@redmine-ts/mcp": minor
---

Breaking: long text that a tool cuts to fit the result budget now comes back in ranges. `text_window`, `description_window` and `notes_window` are renamed to `text_range`, `description_range` and `notes_range`, and each holds `{offset, next_offset, total_length, remaining, uri, hash}`. The new `text_read` tool pages a cut text by its `uri`. The server lists two more resource templates: `redmine://issues/{issue_id}/journals/{journal_id}`, one journal as Markdown, and `redmine://attachments/{id}`, a text attachment's content. A read of an attachment that is not text returns an `InvalidParams` error that names `attachments_download`.
