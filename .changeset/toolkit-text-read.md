---
"@redmine-ts/toolkit": minor
---

The new `text_read` tool in the `workflow` group pages a cut text by the `uri` of its range and an `offset`, held to the result budget. With `hash`, it refuses with kind `text_changed` when the text changed since.

- Two new text templates: `redmine://issues/{issue_id}/journals/{journal_id}` returns one journal as Markdown with its notes and every change in full, and `redmine://attachments/{id}` returns a text attachment's content up to 5 MiB, refusing a larger one with kind `invalid_input` before it downloads anything. `text_read` and `readText` read both.
