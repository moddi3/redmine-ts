---
"@redmine-ts/toolkit": minor
---

Long text in one record is cut into ranges that fit the result budget, with a resource link to the whole text after the JSON.

- `wiki_get`, `wiki_get_version` and `wiki_get_start_page` return the first range of the page text, with `text_range`, when it passes the budget.
- `issues_get` returns the first range of the description, with `description_range`. With journals, it cuts the notes of the journals it keeps, from the newest, and returns `notes_range`.
- `text_read` pages the rest of a range from `issues_get` or a wiki page tool: pass its `uri`, `next_offset` as `offset`, and `hash`. Those tools take no offset of their own.
- The `tools` option lists `text_read` whenever the tools it keeps include one that returns ranges: `issues_get`, `issue_context` or a wiki page tool. `tools: ["issues_get"]` lists `issues_get` and `text_read`.
- `issue_context` takes `notes_offset` with one journal id in `full`. It returns the notes of a journal in `full` that passes the budget as a range, where it used to return them whole over the budget.
- Each range field holds `{offset, next_offset, total_length, remaining, uri, hash}`. `remaining` counts the characters after the range and is 0 at the end. `uri` names the resource that holds the whole text, with the version for a wiki page. `hash` is the first 12 hex characters of the SHA-256 of the whole text, the same for every range of it.
- A range ends at a line break in its second half when there is one, unless it reaches the end of the text, and never inside a character.
- `readText(uri)` returns `{ text, mimeType }`: the whole text behind a link and its template's MIME type, or `undefined` for a URI that no template matches. `TEXT_TEMPLATES` lists the URI templates it reads. `ContentBlock` now includes `ResourceLink`.
