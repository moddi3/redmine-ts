---
"@redmine-ts/toolkit": minor
---

First release. `createRedmineTools` returns the Redmine tools of `@redmine-ts/mcp` for a program that registers tools itself: each tool's definition with its `tier`, the instructions for the model, a `call` function that returns the same result as the MCP server's `tools/call`, and `readIssue`, which returns the Markdown of the `redmine://issues/{id}` resource. The package imports nothing from the MCP SDK. `call(name, args, { signal })` stops the tool's requests to Redmine when `signal` aborts, and rejects in place of a result. `call` throws `UnknownToolError` for a name that is not a tool. The package also exports the result budget limits, `DEFAULT_JOURNALS`, `MAX_UPLOAD_BYTES`, `allows` and `isApiPath`, and `localFiles` from `@redmine-ts/toolkit/node`.
