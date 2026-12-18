---
"@redmine-ts/mcp": minor
---

`issues_get` with `include: ["journals"]` returns a long or multi-line description change, and a multi-line custom field change, as a line diff in `diff` in place of `old_value` and `new_value`, as `issue_context` shows it. Other journal details keep Redmine's shape.
