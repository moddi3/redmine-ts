---
"@redmine-ts/toolkit": minor
"@redmine-ts/mcp": minor
---

`readText(uri)` now also reads `redmine://issues/{id}`, and returns the issue's Markdown with `mimeType` `text/markdown`. `readIssue` is gone: call `readText("redmine://issues/<id>")` and take `text`. `TEXT_TEMPLATES` now lists the issue template first, so it holds every template the MCP server lists. `DEFAULT_JOURNALS` is no longer exported. `issue_context` and the issue resource still include the newest 20 journals.

The MCP server answers a read of a missing issue with `redmine://issues/<id> does not exist or this API key cannot see it`, as it does for the other templates. It used to say `Issue <id> does not exist or this API key cannot see it`. Its `resources/templates/list` and the text of its successful reads are unchanged.
