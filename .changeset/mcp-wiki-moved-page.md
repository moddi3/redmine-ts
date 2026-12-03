---
"@redmine-ts/mcp": minor
---

`wiki_get`, `wiki_get_version` and `wiki_delete` on a wiki title renamed with a redirect return an error of kind `moved` that names the current title, in place of `not_acceptable` or an `http` 422. `wiki_delete` deletes nothing there.
