---
"@redmine-ts/toolkit": minor
---

`issue_context` returns long text as ranges and puts no marker in the text.

- A description or a note over 4000 characters that does not fit comes as its first 4000 characters, with `description_range` in `issue` or `notes_range` in the journal. Its `uri` names `redmine://issues/{issue_id}/description` or `redmine://issues/{issue_id}/journals/{journal_id}/notes`, so one `text_read` from `next_offset` returns the rest. The result links each cut text as a resource.
- `full` and `notes_offset` are gone, and a call that passes either is refused with kind `invalid_input`. Read one journal whole with `text_read` or a resource read of `redmine://issues/{issue_id}/journals/{journal_id}`, and older journals with `journals_before`.
- A diff that leaves anything out comes with `journal_uri`, the journal as Markdown with every diff whole, in `issue_context` and in `issues_get`. The `[clipped: …]` marker is gone from descriptions, notes and diffs.
- `readIssue` ends a cut text with a line that names the call for the rest, such as `[shown 4000 of 9107 characters; the rest: text_read {"uri":"redmine://issues/7/journals/41/notes","offset":4000}]`.
