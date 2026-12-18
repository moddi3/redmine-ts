# @redmine-ts/toolkit

[![npm](https://img.shields.io/npm/v/@redmine-ts/toolkit)](https://www.npmjs.com/package/@redmine-ts/toolkit)

This package gives your own agent the Redmine tools of [`@redmine-ts/mcp`](https://www.npmjs.com/package/@redmine-ts/mcp), without MCP. `createRedmineTools` returns each tool's definition, with its JSON Schemas and whether it reads, writes, or deletes, and a `call` function that runs a tool as the MCP server does. The MCP server is built on it, so both give the same tools and the same results.

## Install

```sh
npm install @redmine-ts/toolkit
```

You need Node 22 or later or Bun, and Redmine 6.1 or 7.0 with the REST API turned on.

## Register and call the tools

```ts
import { createRedmineTools } from "@redmine-ts/toolkit";

const redmine = createRedmineTools(
  {
    baseUrl: "https://tracker.example.com",
    auth: { apiKey: process.env.REDMINE_API_KEY! },
    version: "7.0",
    access: "no-delete",
  },
  { admin: false },
);
```

`redmine.tools` holds the definitions to register with your framework, and `redmine.instructions` holds the guidance for the model. `await redmine.call(name, args)` runs one tool. [Use the Redmine tools in your own agent](https://github.com/moddi3/redmine-ts/blob/main/docs/toolkit/tools.md) describes the definitions, the results, the files directory, and the limits.

## Resolve names in your own code

The `@redmine-ts/toolkit/workflows` entry holds typed functions that read and write Redmine, with no zod and no text for a model. It is experimental, so its exports may change in a minor release. `resolveIssueUpdate` maps the names in an issue update to ids and checks them, as the `issues_propose_update` tool does, and it sends no write. `applyIssueUpdate` also writes the update and reads it back, as the `issues_apply_update` tool does, and returns what Redmine applied and the journal of the notes. [Resolve an issue update by name](https://github.com/moddi3/redmine-ts/blob/main/docs/toolkit/tools.md#resolve-an-issue-update-by-name) and [Update an issue by name](https://github.com/moddi3/redmine-ts/blob/main/docs/toolkit/tools.md#update-an-issue-by-name) show a call.

## License

MIT
