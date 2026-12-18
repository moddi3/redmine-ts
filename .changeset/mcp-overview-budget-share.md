---
"@redmine-ts/mcp": minor
---

`issue_context` and the `redmine://issues/{id}` resource cut a long description or long note to an eighth of `REDMINE_MCP_MAX_RESULT_BYTES` in bytes, in place of its first 4000 characters. At the default 32,000 bytes, a note of plain letters on one line now shows 3998 characters, and a Russian note about half as many. A small budget now keeps older journals beside a long note, where the 4000 characters filled the page alone. The overview ends at a line break when one falls in its second half.
