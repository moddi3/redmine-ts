---
"@redmine-ts/mcp": minor
---

`issue_context` returns a long description or long notes as their first 4000 characters with `description_range` or `notes_range`, and `text_read` from `next_offset` returns the rest. `full` and `notes_offset` are gone and refused. `text_read` of `redmine://issues/{issue_id}/journals/{journal_id}` returns one journal whole. A cut diff in `issue_context` or `issues_get` comes with `journal_uri` in place of a marker. The `redmine://issues/{id}` resource ends a cut text with a line that names the `text_read` call for the rest, in place of the `[clipped: …]` marker.
