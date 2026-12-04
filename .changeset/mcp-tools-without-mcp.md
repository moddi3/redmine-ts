---
"@redmine-ts/mcp": minor
---

Add `createRedmineTools` in the new `@redmine-ts/mcp/tools` entry. It returns the server's tool definitions, each with its `tier`, the server's instructions, and a `call` function that returns the same result as `tools/call`. A program with its own tool layer can register the tools without loading the MCP server. `createRedmineMcpServer` now lists and calls its tools through it, and its answers are unchanged.
