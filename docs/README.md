# Documentation

Pick the task you have. Each page links to more detail.

## Call Redmine from code with the SDK

- [Install and make a first call](../packages/sdk/README.md#quickstart)
- [Get records, filter lists, and walk pages](sdk/queries.md)
- [Create and update records, and attach files](sdk/writes.md)
- [Set credentials, the server version, access, retries, and `fetch`](sdk/configuration.md)
- [Tell failures apart and recover from them](sdk/errors.md)
- [Look up namespaces, types, raw requests, and the catalog](sdk/reference.md)

## Let an AI client work in Redmine with the MCP server

- [Add the server to Claude Code, Codex, Grok Build, or VS Code](mcp/clients.md)
- [Run a shared server for claude.ai and ChatGPT](mcp/http-and-oauth.md)
- [Run the server in Docker or Compose, and trust a private certificate authority](mcp/docker.md)
- [Look up the tools, filters, pages, results, and errors](mcp/tools.md)
- [Update an issue by names, page through journals, find people, and attach files](mcp/workflow-tools.md)
- [Use Redmine plugins: typed RedmineUP Checklists, and `raw_request` recipes for DMSF, RedmineUP Agile, and others](mcp/plugins.md)
- [Set flags and environment variables](mcp/configuration.md)
- [Understand OAuth scopes, revocation, and the grant store](mcp/authentication.md)
- [Look up HTTP answers, limits, and CORS](mcp/http-server.md)
- [Understand what limits an agent, and how keys stay hidden](mcp/security.md)
- [Embed the server in Node, Bun, or Cloudflare Workers](mcp/embedding.md)
- [HTTP server limits and the measurements behind them](../packages/mcp/docs/limits.md)

## Register the Redmine tools in your own agent with the toolkit

- [Use the tools without MCP, in an agent loop or an AI framework](toolkit/tools.md)
- [Resolve an issue update by name in your own code, with the `/workflows` entry](toolkit/tools.md#resolve-an-issue-update-by-name)
- [Update an issue by name and check what Redmine applied, with the `/workflows` entry](toolkit/tools.md#update-an-issue-by-name)

## Check what is supported

- [Compatibility](compatibility.md) lists the supported Redmine versions, runtimes, and MCP clients, and how each one is checked.
- [Roadmap](roadmap.md) lists what is done, what is limited today, and what is planned.
- [Agent evals](evals.md) measure how often a model finishes Redmine tasks through the MCP server. The page gives the method and the gate result for the update-by-name tools.

## Understand the design

- [Architecture](architecture.md) explains how the SDK is built and why: one entrypoint for all versions, the operation registry, retries, pagination, and testing.

## Maintain the repository

- [Contributing](../CONTRIBUTING.md) covers the setup, the checks, code generation, and adding a Redmine version.
- [Releasing](releasing.md) covers changesets, the Version Packages pull request, and publishing to npm.
- [Contract-test servers](../docker/README.md) lists the Docker Redmine servers, their seeded data, and their ports.
- [Vendored spec](../spec/README.md) explains how to pin and update the OpenAPI spec.
- [Style guide](style-guide.md) covers how to write and check these pages.
