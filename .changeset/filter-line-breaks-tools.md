---
"@redmine-ts/toolkit": patch
"@redmine-ts/mcp": patch
---

A list tool now returns an error for a `where` value with a line feed, and the error names the filter. When a line of such a value starts with an operator, Redmine reads that line alone, so the tool used to return rows for that one line. A tool also returns an error for a path parameter with a line feed, such as `project_id: "1\nfoo"`, which Redmine read as project 1.
