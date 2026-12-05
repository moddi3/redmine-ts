---
"@redmine-ts/mcp": minor
---

`issue_context` takes `notes_only: true` to return only the journals with notes, each with its changes. `journals`, `journals_omitted`, and `journals_before` then count and page the notes alone, while `journals_total` and each journal's `note` still count every journal. Without the flag, results are unchanged.
