---
"@redmine-ts/toolkit": minor
"@redmine-ts/mcp": minor
---

The new `text_edit` tool changes part of a description, a journal's notes or a wiki page by old and new text, so an agent no longer sends the whole text to change one sentence. It takes the `hash` of the text the agent read and refuses with `text_changed` when the text changed since. Each edit's `old` must occur exactly `count` times, 1 by default, or the call is refused with `edit_not_found`, `edit_ambiguous` or `edit_count_mismatch`, and nothing is written. For a wiki page it sends `version`, so Redmine refuses a stale write itself. For a description it reports a save it replaced as `overwrote`. It writes the server's own credential back where the text has it, instead of the placeholder that tool results show. `read-only` does not list it.
