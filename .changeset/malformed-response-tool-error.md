---
"@redmine-ts/mcp": patch
---

A tool call answers with a tool error again when Redmine sends a record that is not an object, such as a string in place of an issue or a `null` in a list. Since 0.10.0 such a response made the call fail with a protocol error.
