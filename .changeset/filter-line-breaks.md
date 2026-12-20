---
"@redmine-ts/sdk": patch
---

A filter value under `where` with a line feed is now `invalid_input` before any request, and the error names the filter. Redmine reads a line of such a value that starts with an operator as that operator and the rest of that line alone. It reads `subject: { contains: "a\nb" }` as a search for `a`, and `subject: "a\n~b"` as a search for `b`. The client used to send such a value, and Redmine answered with rows for that one line. A carriage return alone is sent as before, because Redmine reads it within the line.
