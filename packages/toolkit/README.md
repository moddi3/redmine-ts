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

## License

MIT
