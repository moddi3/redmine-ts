---
"@redmine-ts/toolkit": minor
---

`issues_get` with `include: ["journals"]` returns a description change whose old or new text spans lines or passes 350 characters, and a custom field change whose old or new value spans lines, as `{property, name, diff}`. The diff is the one `issue_context` shows, with the same caps, in place of `old_value` and `new_value`. A diff that leaves anything out comes with `journal_uri`, the journal as Markdown with every diff whole. Other details keep Redmine's shape. Before, each edit of a long description carried the whole old and new text.
