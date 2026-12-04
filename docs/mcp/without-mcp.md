# Use the tools without MCP

`createRedmineTools` from `@redmine-ts/mcp/tools` gives your program the tools of the MCP server when the program registers tools itself, as an agent loop or an AI framework does. It returns the tool definitions that `tools/list` shows, the server's instructions, and a `call` function that runs a tool as the server does. `createRedmineMcpServer` builds its tools with the same code, so both give the same tools and the same results.

Use [`createRedmineMcpServer` or the CLI](embedding.md) when your client speaks MCP. Use `createRedmineTools` when you map the tools to your own tool layer, such as the Vercel AI SDK or OpenAI function calls. The package ships no adapter for either.

## Register and call the tools

`createRedmineTools` takes the config and the options of [`createRedmineMcpServer`](embedding.md#serve-one-user-over-any-transport). `access` and `version` choose the tools, and `admin: false` leaves out the tools that need an admin key. Building the tools sends no request to Redmine. This program marks each tool that writes for a person to approve, and calls one tool:

```ts
import { createRedmineTools } from "@redmine-ts/mcp/tools";

const redmine = createRedmineTools(
  {
    baseUrl: "https://tracker.example.com",
    auth: { apiKey: process.env.REDMINE_API_KEY! },
    version: "7.0",
    access: "no-delete",
  },
  { admin: false },
);

const definitions = redmine.tools.map((tool) => ({
  name: tool.name,
  description: tool.description,
  parameters: tool.inputSchema,
  needsApproval: tool.tier !== "read",
}));

const result = await redmine.call("issues_list", { where: { status_id: "open" }, limit: 5 });
if (result.isError) {
  console.error(result.content);
} else {
  console.log(definitions.length, result.structuredContent);
}
```

Give the model `redmine.instructions` as well, in the system prompt or wherever your framework puts guidance on tools. The instructions say how to page lists, filter with `where`, and map names to ids.

The entry loads the JSON Schema validator of `@modelcontextprotocol/server` and none of the server code.

## What a definition holds

Each entry of `tools` holds the fields of an MCP tool definition and a `tier`:

| Field          | What it holds                                                                                                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`         | The tool's name, such as `issues_list`. Pass it to `call`.                                                                                                                           |
| `title`        | A short title for a person.                                                                                                                                                          |
| `description`  | What the tool does and what it returns, written for the model.                                                                                                                       |
| `inputSchema`  | The JSON Schema of the arguments, draft 2020-12.                                                                                                                                     |
| `outputSchema` | The JSON Schema of `structuredContent` in a result that succeeds.                                                                                                                    |
| `annotations`  | `title`, `readOnlyHint`, `destructiveHint`, `idempotentHint`, and `openWorldHint`, as [Generated tools](tools.md#generated-tools) sets them.                                         |
| `_meta`        | `anthropic/maxResultSizeChars` on the tools that the [result budget](tools.md#result-size) cuts, when the budget is above 49,000 bytes. Absent otherwise.                            |
| `tier`         | `read`, `write`, or `delete`. The [access mode](tools.md#access-modes) lists the tiers it allows: all three in `full`, `read` and `write` in `no-delete`, and `read` in `read-only`. |

A definition leaves out the Redmine versions that a tool supports and whether it needs an admin key, because `tools` already applies `version` and `admin`. When `admin` is unknown, the description of a tool that needs an admin key says "Needs an admin key".

## What `call` returns

`call(name, args)` returns the result that the MCP server returns for `tools/call`. A result that succeeds holds `structuredContent` and its JSON as the last text block. A failure holds `isError: true`, a message, and the error as JSON, as [Errors](tools.md#errors) describes. `call` also does the rest of what the server does around a tool:

- It checks `args` against the input schema and returns an `invalid_input` failure before it sends anything.
- It hides API keys in the result, as [API keys](security.md#api-keys) describes.
- It cuts the result to the [result budget](tools.md#result-size).
- It puts the warning about text written by Redmine users first in a result that holds such text.

`call` runs any tool of the package, listed or not. A tool that the access mode hides comes back refused, and nothing is sent. A tool that needs an admin key answers Redmine's 403 to another key.

`call` throws a `TypeError` for a name that is not a tool of the package, because only a bug in your program sends such a name. The MCP server answers that name with an `InvalidParams` protocol error.

## What stays behind MCP

The [`redmine://issues/{id}` resource](workflow-tools.md#read-an-issue-as-a-resource) and the [HTTP handler](embedding.md#serve-many-users-over-http) with its OAuth sign-in come only with the MCP server. `issue_context` returns the same issue data as the resource.
