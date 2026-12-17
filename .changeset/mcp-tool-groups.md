---
"@redmine-ts/mcp": minor
---

`REDMINE_MCP_TOOLS=workflow,issues,time_entries` lists only the named groups and tools, so a client that loads every tool loads fewer. `--tools` and the `tools` option of `createRedmineMcpServer` and `createRedmineMcpHandler` take the same names. A group is `workflow`, for the hand-written tools, or an SDK namespace in snake case, and a tool name selects one tool. The setting only removes tools: the access mode, the declared version and the admin check still apply. With both `--tools` and `REDMINE_MCP_TOOLS`, the server lists the tools both select. An unknown name stops the server at startup and lists the groups. A call to a tool the setting leaves out returns an error that names the setting and the tool's group, and sends nothing. The server instructions now leave out each sentence that names a tool the server does not list, so `read-only` instructions no longer mention `issues_transition` and `attachments_upload`.
