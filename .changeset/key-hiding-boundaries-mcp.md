---
"@redmine-ts/mcp": patch
---

`text_edit` now returns an error result of kind `invalid_input` when two of the credentials the server hides overlap in the text, such as two tokens of one bearer source. It writes nothing. The request used to fail with a JSON-RPC error and no tool result.
