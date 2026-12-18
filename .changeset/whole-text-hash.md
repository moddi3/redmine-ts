---
"@redmine-ts/toolkit": minor
"@redmine-ts/mcp": minor
---

`issues_get`, `issue_context` and the wiki page tools now put `<field>_hash` beside a text that comes whole: `description_hash`, `notes_hash` or `text_hash`. It holds the `hash` the text's `<field>_range` would carry. A cut text keeps only its range. An empty text gets no hash.
