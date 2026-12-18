---
"@redmine-ts/mcp": minor
---

`issues_update`, `issues_apply_update`, `issues_transition`, and `text_edit` list a `seen_journal_id` input, the id of the newest journal the caller read. With it, a write over journals the caller has not read is refused with the kind `unseen_journals`, and the refusal lists the new journals with names, the key's own marked `own: true`. A write with it adds `seen_journal_id`, the newest journal id after the write, and `unseen_after_write`, the ids of journals added since the check.
