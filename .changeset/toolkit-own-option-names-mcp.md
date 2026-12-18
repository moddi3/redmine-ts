---
"@redmine-ts/mcp": minor
---

The server adds its own setting to the refusals that the toolkit words by option. A refusal for a plugin names `REDMINE_MCP_PLUGINS` and `--plugins`. A refusal for a tool that the tools setting leaves out names `REDMINE_MCP_TOOLS` and `--tools`. A 401 names `REDMINE_API_KEY`, the `X-Redmine-API-Key` header, and OAuth sign-in. A redirect to another address names `REDMINE_URL`, and a version refusal names `REDMINE_VERSION`.

At startup, a tools setting that selects only plugin tools now names the plugin setting alone, and no longer adds "Set one with REDMINE_MCP_FILES_DIR." when the selection also holds `attachments_save`. `createRedmineMcpHandler` names its `plugins` option in that error.

The main entry no longer exports `RedmineMcpOptions` or `Observation`. Import `RedmineToolsOptions` and `Observation` from `@redmine-ts/toolkit`. `createRedmineMcpServer` takes `RedmineToolsOptions`.
