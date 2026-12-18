---
"@redmine-ts/mcp": minor
---

`issues_update`, `issues_apply_update`, `issues_transition`, and `text_edit` list a `seen_journal_id` input. With it, a write over journals the caller has not read is refused with the kind `unseen_journals`, as the toolkit's changeset describes.
