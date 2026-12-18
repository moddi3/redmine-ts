---
"@redmine-ts/mcp": minor
---

`REDMINE_MCP_PLUGINS=checklists` or `--plugins checklists`, and the `plugins` option of `createRedmineMcpServer` and `createRedmineMcpHandler`, turn on typed RedmineUP Checklists support: the `checklists_update` tool and the checklist in `issue_context` and the issue resource. The default is no plugins, so the default tool list does not change. `REDMINE_MCP_TOOLS=checklists` without the plugin stops the server at startup.
