---
"@redmine-ts/toolkit": patch
"@redmine-ts/mcp": patch
---

Each sentence of the server instructions now reads correctly when the server leaves out the tool that a neighbouring sentence names. In `read-only` access the instructions said "attachments_download carries one back" after leaving out `attachments_upload`. They now say "attachments_download carries a file from Redmine." The sentence on heavy list fields no longer reads "other lists" when `issues_list` is not listed. The paragraph on paging appears only when the server lists a list tool.
