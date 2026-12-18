---
"@redmine-ts/mcp": minor
---

`raw_request` on a `no-delete` server refuses `_destroy` inside a field that ends in `_attributes`, which makes Redmine delete that nested record, such as a RedmineUP Checklists item.
