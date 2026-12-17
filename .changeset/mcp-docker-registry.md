---
"@redmine-ts/mcp": minor
---

The server installs three more ways. Each release publishes the Docker image `ghcr.io/moddi3/redmine-ts`, which runs the HTTP server as a non-root user, for `linux/amd64` and `linux/arm64`, and lists the server in the official MCP Registry as `io.github.moddi3/redmine-ts`. The README has install links for VS Code and Grok Build, formerly Cursor. The package now declares `mcpName`, which the registry checks. The docs describe the image, a Compose example, and `NODE_EXTRA_CA_CERTS` for a Redmine with a private or self-signed certificate.
