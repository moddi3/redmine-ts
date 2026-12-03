---
"@redmine-ts/mcp": patch
---

`issue_context` now returns the longest page of journals that fits the result budget when journals named in `full` sit just before the page. The page takes them in, so `journals_before` names the oldest of them, `journals_omitted` no longer counts them, and the next page does not return them again. Before, such a page could pass the budget by a byte, report too many journals left out, and cut a description that fit whole.
