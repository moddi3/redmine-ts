# @redmine-ts/mcp

[![npm](https://img.shields.io/npm/v/@redmine-ts/mcp)](https://www.npmjs.com/package/@redmine-ts/mcp)

This MCP server lets Claude, ChatGPT, and coding agents work in your Redmine as you. It has a tool for each of the 91 SDK operations and workflow tools for the common jobs, served over stdio or Streamable HTTP. Each call runs with your Redmine permissions, and Redmine records each change under your name.

## Quick start

You need Node 22 or later, and Redmine 6.1 or 7.0 with the REST API turned on. You also need your API key, which Redmine shows under **My account**, **API access key**. Add the server to Claude Code:

```sh
claude mcp add redmine \
  --env REDMINE_URL=https://tracker.example.com \
  --env REDMINE_API_KEY=your-key \
  -- npx -y @redmine-ts/mcp --no-delete
```

Then ask Claude what is assigned to you in Redmine. `--no-delete` hides every tool that deletes. Remove the flag only when the agent needs to delete.

VS Code and Grok Build, formerly Cursor, add the same server in one click. Each client shows the config before it saves it, so replace `https://tracker.example.com` and `your-key` there:

[![Install in VS Code](https://img.shields.io/badge/VS_Code-Install_server-0098FF?logo=visualstudiocode&logoColor=white)](https://vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522redmine%2522%252C%2522type%2522%253A%2522stdio%2522%252C%2522command%2522%253A%2522npx%2522%252C%2522args%2522%253A%255B%2522-y%2522%252C%2522%2540redmine-ts%252Fmcp%2522%252C%2522--no-delete%2522%255D%252C%2522env%2522%253A%257B%2522REDMINE_URL%2522%253A%2522https%253A%252F%252Ftracker.example.com%2522%252C%2522REDMINE_API_KEY%2522%253A%2522your-key%2522%257D%257D) [![Install in Grok Build](https://img.shields.io/badge/Grok_Build-Install_server-000000)](https://cursor.com/install-mcp?name=redmine&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkByZWRtaW5lLXRzL21jcCIsIi0tbm8tZGVsZXRlIl0sImVudiI6eyJSRURNSU5FX1VSTCI6Imh0dHBzOi8vdHJhY2tlci5leGFtcGxlLmNvbSIsIlJFRE1JTkVfQVBJX0tFWSI6InlvdXIta2V5In19)

## Run it in Docker

The image `ghcr.io/moddi3/redmine-ts` serves the server over HTTP. Each request sends its own API key in the `X-Redmine-API-Key` header:

```sh
docker run --rm -p 127.0.0.1:3737:3737 \
  -e REDMINE_URL=https://tracker.example.com \
  -e REDMINE_MCP_ACCESS=no-delete \
  ghcr.io/moddi3/redmine-ts
```

[Run the server in Docker](https://github.com/moddi3/redmine-ts/blob/main/docs/mcp/docker.md) covers Compose, flags, and a Redmine with a private or self-signed certificate.

## Connect other clients

- Codex, Grok Build, and other local clients connect as [Connect a client](https://github.com/moddi3/redmine-ts/blob/main/docs/mcp/clients.md) shows.
- claude.ai and ChatGPT sign in with OAuth, so they need a shared server at a public https URL. [Run a shared server for claude.ai and ChatGPT](https://github.com/moddi3/redmine-ts/blob/main/docs/mcp/http-and-oauth.md) describes the setup.
- Your own Node, Bun, or Cloudflare Workers program can run the server, as [Embed the server](https://github.com/moddi3/redmine-ts/blob/main/docs/mcp/embedding.md) shows.

## What you get

- **Workflow tools for the common jobs.** `issue_context` returns an issue with the statuses it can move to, its relations, and its journals as readable changes, in one call. `issues_transition` changes a status by name, and lists the allowed statuses when the workflow refuses the change. `issues_propose_update` takes an issue update by names and returns the diff and the ids, and writes nothing. `issues_apply_update` writes it when every name resolves. `people_find` returns a colleague's login by name, and works with any key.
- **A typed tool for every SDK operation.** 91 tools come from [`@redmine-ts/sdk`](https://www.npmjs.com/package/@redmine-ts/sdk). Each has a JSON Schema for its input and its output, and hints that tell the client whether the tool reads, writes, or deletes.
- **Access modes the SDK enforces.** `--read-only` lists only the tools that read and sends only `GET`. `--no-delete` hides the delete tools, never sends `DELETE`, and refuses an update that deletes, such as blank journal notes. If a client calls a hidden tool anyway, the server returns an error and sends nothing to Redmine. [Access modes](https://github.com/moddi3/redmine-ts/blob/main/docs/mcp/tools.md#access-modes) lists the tools of each mode.
- **One server for a team.** With `--http`, each request brings its own API key or OAuth token. The server needs no database, because it seals codes and tokens with one secret. The [grant store](https://github.com/moddi3/redmine-ts/blob/main/docs/mcp/authentication.md#grant-store) makes codes and refresh tokens single-use. The CLI keeps it in memory, so after a restart a used refresh token works once more.
- **Sign-in through Redmine's OAuth.** Against Redmine 6.1 and 7.0, CI signs in both through a Redmine OAuth application and with an API key. In a check by hand on 2026-10-26, claude.ai and ChatGPT signed in through this server, ran tool calls, and refreshed their tokens.

## Documentation

| Task                                                                           | Page                                                                                                  |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Connect Claude Code, Codex, Grok Build, or VS Code                             | [Connect a client](https://github.com/moddi3/redmine-ts/blob/main/docs/mcp/clients.md)                |
| Run a shared server for claude.ai and ChatGPT                                  | [Run a shared server](https://github.com/moddi3/redmine-ts/blob/main/docs/mcp/http-and-oauth.md)      |
| Look up the tools, filters, pages, results, and errors                         | [MCP tools](https://github.com/moddi3/redmine-ts/blob/main/docs/mcp/tools.md)                         |
| Update an issue by names, page through journals, find people, and attach files | [Workflow tools in detail](https://github.com/moddi3/redmine-ts/blob/main/docs/mcp/workflow-tools.md) |
| Run the server in Docker or Compose                                            | [Run the server in Docker](https://github.com/moddi3/redmine-ts/blob/main/docs/mcp/docker.md)         |
| Set flags and environment variables                                            | [MCP server settings](https://github.com/moddi3/redmine-ts/blob/main/docs/mcp/configuration.md)       |
| Understand scopes, revocation, and the grant store                             | [OAuth sign-in](https://github.com/moddi3/redmine-ts/blob/main/docs/mcp/authentication.md)            |
| Look up HTTP answers, limits, and CORS                                         | [HTTP server reference](https://github.com/moddi3/redmine-ts/blob/main/docs/mcp/http-server.md)       |
| Understand what limits an agent, and how keys stay hidden                      | [Security model](https://github.com/moddi3/redmine-ts/blob/main/docs/mcp/security.md)                 |
| Embed the server in Node, Bun, or Cloudflare Workers                           | [Embed the server](https://github.com/moddi3/redmine-ts/blob/main/docs/mcp/embedding.md)              |
| Check the supported Redmine versions, runtimes, and clients                    | [Compatibility](https://github.com/moddi3/redmine-ts/blob/main/docs/compatibility.md)                 |

## License

MIT
