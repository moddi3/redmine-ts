---
"@redmine-ts/mcp": minor
---

`tools/list` now marks every update tool with `idempotentHint: false`, so a client that retries idempotent tools after a timeout no longer sends a comment twice.

- `issues_update`, `issues_apply_update`, `issues_transition` and `text_edit` list `idempotentHint: false`. Each of them adds a journal every time it sends notes.
- Every other tool that sends `PUT` or `PATCH` lists `idempotentHint: false` too, such as `projects_update`, `wiki_update`, `time_entries_update`, `journals_update` and `attachments_update`.
- Reads and deletes still list `idempotentHint: true`. `readOnlyHint` and `destructiveHint` do not change.
