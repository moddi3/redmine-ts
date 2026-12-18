---
"@redmine-ts/sdk": minor
---

`no-delete` refuses a request whose body or query has `_destroy` inside a field that ends in `_attributes`, at any depth and on any route, because Rails then deletes that nested record. A plugin update such as a RedmineUP Checklists item removal through `issues/{id}.json` used to go through. `_destroy` set to `false`, `0`, `"0"`, `"f"`, `"F"`, `"false"`, `"FALSE"`, `"off"`, `"OFF"`, `null`, or `""` keeps the record, and the request goes out.
