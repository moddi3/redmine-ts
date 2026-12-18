---
"@redmine-ts/mcp": minor
---

The tool descriptions no longer name `REDMINE_URL` or "this server". The description of `raw_request` says that `path` is relative to the base URL. A client that caches `tools/list` sees the new texts once its cache expires.

An error result now has the toolkit's sentence first, and then the server adds a sentence that names its own setting:

| Kind                       | The server adds                                                                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `plugin_off`               | `redmine-mcp reads that option from REDMINE_MCP_PLUGINS or --plugins.`                                                                                 |
| `not_listed`               | `redmine-mcp reads that option from REDMINE_MCP_TOOLS or --tools.`                                                                                     |
| `unauthorized`             | `For this server, check REDMINE_API_KEY, or the X-Redmine-API-Key header over HTTP; over OAuth, the sign-in was revoked in Redmine, so sign in again.` |
| `unsupported_version`      | `redmine-mcp reads version from REDMINE_VERSION.`                                                                                                      |
| `moved`, with a `base_url` | `redmine-mcp reads baseUrl from REDMINE_URL.`                                                                                                          |

A `raw_request` 401 on a path outside Redmine's API gets no added sentence. Its JSON has the new field `outside_api: true`.

A tools setting that selects only plugin tools stops the server at startup with a new text, such as `REDMINE_MCP_TOOLS selects no tool that is listed without the checklists plugin, which checklists_update needs. Add it to REDMINE_MCP_PLUGINS or --plugins.` The text no longer ends in `Set one with REDMINE_MCP_FILES_DIR.` when the selection also holds `attachments_save`. `createRedmineMcpHandler` ends the same error with `Add it to the plugins option.`

The main entry no longer exports `RedmineMcpOptions` or `Observation`. Import `RedmineToolsOptions` and `Observation` from `@redmine-ts/toolkit`. `createRedmineMcpServer` takes `RedmineToolsOptions`.
