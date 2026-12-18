---
"@redmine-ts/toolkit": minor
"@redmine-ts/mcp": minor
---

A description, a journal's notes and a wiki page text that come whole now carry `<field>_hash` beside them, such as `description_hash`, `notes_hash` and `text_hash`. It is the `hash` that the text's range would carry, so every text that `issues_get`, `issue_context` and the wiki page tools return names its version, whole or cut. An empty text carries no hash.
