---
"@redmine-ts/mcp": patch
---

`text_edit` now returns an error result of kind `invalid_input` when hiding one of the server's credentials forms another in the text. Two tokens of one bearer source can do that. It writes nothing. The request used to fail with a JSON-RPC error and no tool result.
