---
"@redmine-ts/mcp": minor
---

`issue_context` now returns descriptions and notes whole while the result fits the result budget. Before, it cut each one longer than 4000 characters, even in a small result, and an agent needed another call for the rest. A result over the budget first leaves out older journals, until the rest fits with notes cut at 4000 characters. The notes that stay come whole when all of them fit whole. Otherwise each note over 4000 characters is cut, with a marker that names the call for the full text. The description is cut only when it does not fit with the newest journal of the page. A text stays whole when its marker would take at least as many bytes as the part the marker replaces, counted as the budget counts them. The `redmine://issues/{id}` resource has no budget and cuts descriptions and notes over 4000 characters as before, except a text that passes 4000 characters by no more than the length of its marker, which now comes whole.
