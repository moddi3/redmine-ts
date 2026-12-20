---
"@redmine-ts/toolkit": patch
"@redmine-ts/mcp": patch
---

A list tool now returns an error for a `where` value with a line feed, and the error names the filter. Redmine reads only one line of such a value, so the tool used to return rows for that one line.
