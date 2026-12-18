---
"@redmine-ts/toolkit": minor
---

Breaking: long text that a tool cuts to fit the result budget now comes back in ranges. `text_window`, `description_window` and `notes_window` are renamed to `text_range`, `description_range` and `notes_range`, and each holds `{offset, next_offset, total_length, remaining, uri, hash}`. `remaining` counts the characters after the range and is 0 at the end. `uri` names the resource that holds the whole text, with the version for a wiki page. `hash` is the first 12 hex characters of the SHA-256 of the whole text, the same for every range of it.

- The new `text_read` tool in the `workflow` group pages any of those texts by `uri` and `offset`, held to the result budget. With `hash`, it refuses with kind `text_changed` when the text changed since.
- Two new text templates: `redmine://issues/{issue_id}/journals/{journal_id}` returns one journal as Markdown with its notes and every change in full, and `redmine://attachments/{id}` returns a text attachment's content. `text_read` and `readText` read both.
- Breaking: `readText(uri)` returns `{ text, mimeType }` instead of a string.
- `text_offset`, `description_offset` and `notes_offset` still work.
