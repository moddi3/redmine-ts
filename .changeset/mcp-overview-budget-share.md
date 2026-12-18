---
"@redmine-ts/mcp": minor
---

`issue_context` and the `redmine://issues/{id}` resource cut a long description or note to an eighth of `REDMINE_MCP_MAX_RESULT_BYTES`. They cut it at 4000 characters before. At the default budget, a note of plain letters shows 3998 characters. A Russian note shows about half as many. At a small budget, `issue_context` now keeps older journals beside a long note. The overview ends at a line break when one falls in its second half.
