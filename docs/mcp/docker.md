# Run the server in Docker

The image `ghcr.io/moddi3/redmine-ts` runs `redmine-mcp --http`, the [shared HTTP server](http-and-oauth.md), on Node 26. Each release of `@redmine-ts/mcp` publishes it for `linux/amd64` and `linux/arm64`. The image installs that release from npm, so it holds the same files as the npm package. The server runs as the image's `node` user, not as root.

| Tag                         | Image                                                                   |
| --------------------------- | ----------------------------------------------------------------------- |
| A version, such as `0.11.0` | The image of that version of `@redmine-ts/mcp`. Pin a version this way. |
| `latest`                    | The image of the newest release.                                        |

## Before you start

- Docker, or another runtime that runs OCI images.
- Redmine 6.1 or 7.0 with the REST API turned on, under **Administration**, **Settings**, **API**.
- Your API key, from Redmine under **My account**, **API access key**. Each request sends it, so the container itself holds no key.

## Start the server

```sh
docker run --rm -p 127.0.0.1:3737:3737 \
  -e REDMINE_URL=https://tracker.example.com \
  -e REDMINE_MCP_ACCESS=no-delete \
  ghcr.io/moddi3/redmine-ts
# redmine-mcp: serving MCP at http://0.0.0.0:3737/mcp
```

- `REDMINE_URL` is the address of Redmine as the container reaches it. A Redmine on the same machine is at `http://host.docker.internal:<port>` on Docker Desktop and OrbStack, not at `localhost`.
- `REDMINE_MCP_ACCESS` picks the [access mode](tools.md#access-modes). Leave it out only when the agent must delete.
- Inside the container, the server listens on `0.0.0.0`, and `-p 127.0.0.1:3737:3737` publishes the port on the host's loopback only. The server speaks plain HTTP, so put a proxy that terminates TLS in front of it before anyone reaches it over the network, as [Put TLS in front of the server](http-and-oauth.md#put-tls-in-front-of-the-server) shows.
- Off loopback, the server checks the `Host` header only with `--allow-host`. [Security defaults](http-server.md#security-defaults) explains why.

[MCP server settings](configuration.md) lists every environment variable, and each one works with `-e`.

## Check that it works

Ask for the tools with your key:

```sh
curl -s http://127.0.0.1:3737/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -H 'X-Redmine-API-Key: your-key' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

The answer lists the tools of the access mode. A request without the header gets 401. Then connect a client with the server's URL and your key, as [Connect to a shared server with your key](clients.md#connect-to-a-shared-server-with-your-key) shows.

## Run the server with Compose

[`packages/mcp/examples/compose.yaml`](../../packages/mcp/examples/compose.yaml) takes the Redmine URL and the access mode from the environment. The access mode is `no-delete` unless you set `REDMINE_MCP_ACCESS`:

```yaml
services:
  redmine-mcp:
    image: ghcr.io/moddi3/redmine-ts:latest
    environment:
      REDMINE_URL: ${REDMINE_URL:?set REDMINE_URL to the base URL of your Redmine}
      REDMINE_MCP_ACCESS: ${REDMINE_MCP_ACCESS:-no-delete}
    ports:
      - "127.0.0.1:3737:3737"
    restart: unless-stopped
```

```sh
REDMINE_URL=https://tracker.example.com docker compose -f compose.yaml up -d
```

## Pass flags

The image starts `redmine-mcp --http --host 0.0.0.0`. Arguments after the image name replace `--http --host 0.0.0.0`, so repeat them before your own flags:

```sh
docker run --rm -p 127.0.0.1:3737:3737 -e REDMINE_URL=https://tracker.example.com \
  ghcr.io/moddi3/redmine-ts --http --host 0.0.0.0 --allow-host mcp.example.com
```

For OAuth, pass the variables that [Turn on OAuth](http-and-oauth.md#turn-on-oauth) lists with `-e`.

Without `--http`, the server speaks stdio instead. A local client that runs no Node can start the image itself with `docker run -i --rm -e REDMINE_URL -e REDMINE_API_KEY ghcr.io/moddi3/redmine-ts --no-delete`, with both variables set in the client's config.

The [MCP Registry](https://registry.modelcontextprotocol.io) entry `io.github.moddi3/redmine-ts` lists the image next to the npm package, for stdio. A client that installs the image from the registry runs this command, with the version in place of `<version>`:

```sh
docker run -i --rm --entrypoint /opt/redmine-mcp/bin/redmine-mcp \
  -e REDMINE_URL -e REDMINE_API_KEY -e REDMINE_MCP_ACCESS -e REDMINE_MCP_TEXT_FORMATTING \
  ghcr.io/moddi3/redmine-ts:<version>
```

`--entrypoint` drops the image's `--http --host 0.0.0.0`, so the server speaks stdio. The client asks for the variables and sets them. On 2026-12-17, this command answered `initialize`, `tools/list`, and a tool call against Redmine 7.0.

## Trust a private certificate authority

Node trusts only its bundled certificate authorities. A Redmine whose certificate comes from a company authority, or is self-signed, fails each request until Node trusts that certificate too. Mount the authority's certificate, in PEM form, and name it in `NODE_EXTRA_CA_CERTS`:

```sh
docker run --rm -p 127.0.0.1:3737:3737 \
  -e REDMINE_URL=https://tracker.internal.example.com \
  -v /etc/ssl/company-ca.pem:/certs/company-ca.pem:ro \
  -e NODE_EXTRA_CA_CERTS=/certs/company-ca.pem \
  ghcr.io/moddi3/redmine-ts
```

Without it, each tool call returns an error such as `Network error on getCurrentUser: fetch failed`. Node reads the file once at startup and adds its certificates to the bundled ones. On 2026-12-17, the image reached a Redmine behind a self-signed authority this way, and failed without the variable. Outside Docker, set the same variable in the client's config, next to `REDMINE_URL`. Do not set `NODE_TLS_REJECT_UNAUTHORIZED=0`, because it turns off the check for every host and lets anyone on the network read the API key.
