---
"@redmine-ts/mcp": minor
---

The new `text_read` tool pages a cut text by the `uri` of its range. The server lists two more resource templates: `redmine://issues/{issue_id}/journals/{journal_id}`, one journal as Markdown, and `redmine://attachments/{id}`, a text attachment's content. A read of an attachment that is not text returns an `InvalidParams` error that names `attachments_download`.
