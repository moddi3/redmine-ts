# Connect a client

A local client, such as Claude Code, Codex, Grok Build, or VS Code, starts the server on your machine and talks to it over stdio. A client that reaches the server over the network, such as claude.ai or ChatGPT, needs the [shared HTTP server](http-and-oauth.md).

## Before you start

- Node 22 or later on the machine that runs the client.
- The REST API turned on in Redmine, under **Administration**, **Settings**, **API**.
- Your API key, from Redmine under **My account**, **API access key**.

`npx` runs the server without an install. A global install puts the command `redmine-mcp` on your `PATH`. Either way, `--help` prints every setting:

```sh
REDMINE_URL=https://tracker.example.com REDMINE_API_KEY=... npx -y @redmine-ts/mcp --help
npm install -g @redmine-ts/mcp && redmine-mcp --help
```

A Redmine with a private or self-signed certificate also needs `NODE_EXTRA_CA_CERTS` in the client's config, as [Trust a private certificate authority](docker.md#trust-a-private-certificate-authority) explains.

Put your API key in the client's own config, not in a file you share. Each example below picks an [access mode](tools.md#access-modes) with a flag. Remove the flag only when the agent must delete.

## Add the server to Claude Code

```sh
claude mcp add redmine \
  --env REDMINE_URL=https://tracker.example.com \
  --env REDMINE_API_KEY=your-key \
  -- npx -y @redmine-ts/mcp --no-delete
```

## Add the server to Codex

In `~/.codex/config.toml`:

```toml
[mcp_servers.redmine]
command = "npx"
args = ["-y", "@redmine-ts/mcp", "--no-delete"]
env = { REDMINE_URL = "https://tracker.example.com", REDMINE_API_KEY = "your-key" }
```

## Add the server to Grok Build

Grok Build, formerly Cursor, reads `.cursor/mcp.json` or `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "redmine": {
      "command": "npx",
      "args": ["-y", "@redmine-ts/mcp", "--read-only"],
      "env": {
        "REDMINE_URL": "https://tracker.example.com",
        "REDMINE_API_KEY": "your-key"
      }
    }
  }
}
```

## Add the server to VS Code

The install button in the [MCP README](../../packages/mcp/README.md#quick-start) adds this server. To add it by hand, run **MCP: Open User Configuration** from the command palette and add the server there. The user configuration stays out of your repositories, unlike `.vscode/mcp.json`:

```json
{
  "servers": {
    "redmine": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@redmine-ts/mcp", "--no-delete"],
      "env": {
        "REDMINE_URL": "https://tracker.example.com",
        "REDMINE_API_KEY": "your-key"
      }
    }
  }
}
```

## Check that it works

Ask the agent to call the `users_current` tool. Its result holds your Redmine login. If the server cannot start, it exits with code 2 and names the setting that is missing or wrong. [MCP server settings](configuration.md) lists every setting.

The server name, `redmine` above, is the prefix that clients put in front of the tool names, so the tools themselves carry no `redmine_` prefix.

## Choose which tools Claude Code loads upfront

Claude Code keeps MCP tools behind its tool search by default. Claude sees the name of each tool, and loads a tool's schema only after it searches for that tool. The server marks two tools with `"anthropic/alwaysLoad": true` in their `_meta`, so Claude Code loads them upfront:

- `issue_context`, which the server instructions name as the first call for any issue.
- `reference_data`, which the server instructions name for mapping names to ids.

Their definitions add about 17,700 bytes to each session. Every other tool stays behind the search.

The person who adds the server can change that with `alwaysLoad` on the server's entry, such as in `.mcp.json`:

```json
{
  "mcpServers": {
    "redmine": {
      "command": "npx",
      "args": ["-y", "@redmine-ts/mcp", "--no-delete"],
      "env": {
        "REDMINE_URL": "https://tracker.example.com",
        "REDMINE_API_KEY": "your-key"
      },
      "alwaysLoad": false
    }
  }
}
```

| `alwaysLoad` on the entry | What Claude Code loads upfront                                                                                               |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| left out                  | `issue_context` and `reference_data`.                                                                                        |
| `true`                    | Every tool the server lists. [Listing size](tools.md#listing-size) gives their bytes for each access mode.                   |
| `false`                   | No tool. `issue_context` and `reference_data` stay behind the search with the rest. This needs Claude Code 2.1.287 or later. |

[Scale with MCP tool search](https://code.claude.com/docs/en/mcp#scale-with-mcp-tool-search) in Claude Code's docs describes both settings and `ENABLE_TOOL_SEARCH`, which turns the tool search off for every server.

On 2026-12-17, we checked this by hand with Claude Code 2.1.351 over stdio. With `alwaysLoad` left out, Claude Code deferred two tools fewer than with `false`, and Claude named `issue_context` and `reference_data` as the Redmine tools whose schemas it had.

As of 2026-12-17, Codex, Grok Build, VS Code, OpenCode, and Gemini CLI document no tool key of their own for this. Codex has a setting for a whole server instead. `omit_tools_from` on the server's entry removes its tools from the initial tools, from the tool search, or from Code Mode, as the [Codex configuration reference](https://learn.chatgpt.com/docs/config-file/config-reference) describes.

## Connect to a shared server with your key

A [shared HTTP server](http-and-oauth.md#start-the-server) serves many people, and each request carries its own API key. Clients that can send a header connect with the server's URL and your key.

Claude Code:

```sh
claude mcp add --transport http redmine http://127.0.0.1:3737/mcp \
  --header "X-Redmine-API-Key: your-key"
```

Grok Build, in `.cursor/mcp.json` or `~/.cursor/mcp.json`, with the key read from the environment:

```json
{
  "mcpServers": {
    "redmine": {
      "url": "http://127.0.0.1:3737/mcp",
      "headers": { "X-Redmine-API-Key": "${env:REDMINE_API_KEY}" }
    }
  }
}
```

## Connect claude.ai and ChatGPT

claude.ai and ChatGPT reach MCP servers over the internet and sign in with OAuth, so they cannot send an API key. Run the server with OAuth at a public https URL, as [Run a shared server for claude.ai and ChatGPT](http-and-oauth.md) describes, and give each client that URL:

- In claude.ai, add a custom connector with the URL, and keep the sign-in options it detects.
- In ChatGPT, turn on developer mode and create a connector with the URL and OAuth.

Each person then allows the client on the server's consent page, signs in to Redmine, and approves Redmine's own consent page. From then on, every tool call acts as that person.

## Clients that read strict schemas

Tool schemas are JSON Schema draft 2020-12 with one `type` per schema. A value that may be `null` is an `anyOf` with a `{ "type": "null" }` branch, not `"type": ["string", "null"]`. So a client that maps tool schemas onto a dialect with one type per schema, such as Gemini's function declarations, can read them. The schemas use no `$ref`. Each input schema in `tools/list` is under 5,000 bytes of compact JSON, because Codex strips the descriptions from a larger one.
