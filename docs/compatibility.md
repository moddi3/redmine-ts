# Compatibility

This page lists the Redmine versions, runtimes, and MCP clients that each package supports, and the check behind each one. "CI" means `.github/workflows/ci.yml`, which runs on pull requests, on pushes to `main`, inside every Release run that publishes, and every Monday from the weekly workflow. "By hand" means a person checked it once, on the date given.

## Redmine versions

| Redmine       | SDK                                      | MCP server               | Checked by                                          |
| ------------- | ---------------------------------------- | ------------------------ | --------------------------------------------------- |
| 7.0           | Every operation                          | 100 tools in `full` mode | CI contract tests, at the root and under `/redmine` |
| 6.1           | Every operation but `groups.removeUsers` | 99 tools in `full` mode  | CI contract tests                                   |
| 6.0 and older | Not supported                            | Not supported            | Not checked. The vendored spec has no 6.0 tag.      |
| 7.1           | Planned                                  | Planned                  | [Roadmap](roadmap.md#redmine-71)                    |

CI pulls the `redmine:6.1` and `redmine:7.0` images. Those tags move to each new patch release, so CI tests the latest patch of each version. The weekly workflow pulls them again every Monday, so a patch that breaks behavior the contract tests cover fails CI within a week even when nobody pushed. A change in behavior that no contract test covers can pass. Some behavior still differs between patch releases. For example, take an update that leaves a journal with empty notes and no property changes. Redmine 6.1.0 to 6.1.3 and 7.0.0 delete that journal, and 6.1.4, 7.0.1, and later keep it.

The tool counts are for `full` mode with an admin key, no files directory, and the server version declared. The server lists fewer tools for a key that is not an admin's, a sign-in through a Redmine OAuth application, another access mode, or an OAuth token with fewer scopes. [Which tools the server lists](mcp/tools.md#which-tools-the-server-lists) has the rules.

Which version you declare decides what the client offers. [Declare the server version](sdk/configuration.md#declare-the-server-version) explains the SDK side, and [Version handling](mcp/tools.md#version-handling) explains the MCP side.

### OAuth sign-in

The MCP server signs people in through a Redmine OAuth application. Redmine has offered OAuth applications since 6.1, so both supported versions have them. `--api-key-login` signs people in with their API key instead and needs no OAuth application. The CI contract tests sign in both ways on every Docker server, and check that a sign-in revoked in Redmine gets 401 `invalid_token`.

## Runtimes

| Runtime            | SDK                       | Toolkit, `createRedmineTools` | MCP CLI, `redmine-mcp` | MCP handler, `createRedmineMcpHandler` | Checked by                                                                                                                                   |
| ------------------ | ------------------------- | ----------------------------- | ---------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Node 22            | Yes                       | Yes                           | Yes                    | Yes                                    | CI unit tests                                                                                                                                |
| Node 24            | Yes                       | Yes                           | Yes                    | Yes                                    | CI unit tests, contract tests, and a smoke test of the built packages against real Redmine 6.1 and 7.0                                       |
| Node 26            | Yes                       | Yes                           | Yes                    | Yes                                    | CI unit tests                                                                                                                                |
| Bun 1.4.4          | Yes                       | Yes                           | Not checked            | Yes                                    | CI smoke test of the built packages against real Redmine 6.1 and 7.0                                                                         |
| Cloudflare Workers | Not checked on its own    | Yes, inside the handler       | No                     | Yes                                    | By hand in workerd. Not in CI. The CI smoke test checks under Node that the toolkit's `workerd` condition loads `@cfworker/json-schema`.     |
| Browsers           | Through a proxy, untested | Not checked                   | No                     | No                                     | The CI smoke test checks under Node that the toolkit's `browser` condition loads `@cfworker/json-schema`. Nothing more.                      |
| Docker image       | No                        | No                            | Yes, on Node 26        | No                                     | The release workflow runs `--help` in each pushed image. By hand on 2026-12-17, `initialize` and `tools/list` over HTTP against Redmine 7.0. |
| Deno               | Not a target              | Not a target                  | Not a target           | Not a target                           | Not checked                                                                                                                                  |

All three packages are ESM only. The SDK has no runtime dependencies and no `node:` imports. It uses only web platform APIs, such as `fetch`, `URL`, `AbortSignal.any`, and web streams. `@redmine-ts/toolkit` depends on the SDK, `zod`, and the JSON Schema validators `ajv`, `ajv-formats`, and `@cfworker/json-schema`. Its main entry imports no `node:` modules, and its `@redmine-ts/toolkit/node` entry needs Node or Bun. The MCP package depends on the official MCP TypeScript SDK (`@modelcontextprotocol/server`), `jose`, `zod`, the SDK, and the toolkit. Its main entry imports no `node:` modules. The `@redmine-ts/mcp/node` entry and the CLI need Node.

## MCP clients

| Client                                  | Transport                   | Checked by                                                                                      |
| --------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------- |
| MCP Inspector 2.10.1                    | HTTP with the API key       | CI lists the tools with `--strict` and calls `users_current` in every run                       |
| claude.ai                               | HTTP with OAuth             | By hand on 2026-10-26. It signed in, ran tool calls, and refreshed its tokens.                  |
| ChatGPT                                 | HTTP with OAuth             | By hand on 2026-10-26. It signed in, ran tool calls, and refreshed its tokens.                  |
| MCP Inspector                           | HTTP with OAuth             | By hand, recorded in [the sign-in walkthrough](mcp/http-and-oauth.md#what-a-sign-in-looks-like) |
| Claude Code, Codex, Grok Build, VS Code | stdio, or HTTP with the key | Configuration documented. No automated check.                                                   |

The server speaks the 2026-07-28 MCP protocol and serves clients on the 2025 revisions without sessions. Its tool schemas use one `type` per schema, so clients that read a single-type dialect, such as Gemini's function declarations, can read them. CI fails on any schema finding of the MCP Inspector's `--strict` check.

A full tool catalog does not show that a model completes a task in Redmine. [Agent evals](evals.md) measure that for Claude Haiku 5.5 in Claude Code, against Redmine 7.0.
