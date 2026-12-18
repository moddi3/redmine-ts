---
"@redmine-ts/toolkit": minor
"@redmine-ts/mcp": minor
---

`readText(uri)` now also reads `redmine://issues/{id}`, and returns the issue's Markdown with `mimeType` `text/markdown`. `readIssue` is gone: call `readText("redmine://issues/<id>")` and take `text`. `TEXT_TEMPLATES` now lists the issue template first, so it holds every template the MCP server lists. `DEFAULT_JOURNALS` is no longer exported.

The MCP server answers a read of a missing issue with `redmine://issues/<id> does not exist or this API key cannot see it`, as it already did for the other templates, where it said `Issue <id> does not exist or this API key cannot see it`. Its `resources/templates/list` and its successful reads are unchanged.
