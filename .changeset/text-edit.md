---
"@redmine-ts/toolkit": minor
"@redmine-ts/mcp": minor
---

The new `text_edit` tool changes part of a description, a journal's notes or a wiki page by old and new text. An agent sends only the part that changes. `text_edit` takes the `hash` of the text the agent read, and refuses with `text_changed` when the text changed since. Each edit's `old` must occur exactly `count` times, 1 by default. Otherwise `text_edit` refuses with `edit_not_found`, `edit_ambiguous` or `edit_count_mismatch`, and writes nothing. For a wiki page, `text_edit` sends `version`, so Redmine refuses a stale write itself. For a description, `text_edit` reports a save it replaced as `overwrote`. `text_edit` matches the edits against the text as tool results show it, with a placeholder for the server's credential. It refuses an edit that would match into the credential or change it, and writes the credential back unchanged. `read-only` does not list it.
