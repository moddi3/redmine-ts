---
"@redmine-ts/mcp": minor
---

Four more tools tell the agent which uploaded files they attached, with the ids that `attachments_download` takes, so the agent need not read the record again.

- `news_create`, `news_update` and `wiki_update` with `uploads` return `attachments` and `not_attached`, as `issues_update` does.
- `files_create` returns its file in `attachments`.
- When the read after a saved write fails, the result has `attachments_unread`, and the call still succeeds.
- The four tools refuse an upload that `issues_update` refuses before they send anything.
