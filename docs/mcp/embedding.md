# Embed the server

Two functions in `@redmine-ts/mcp` run the same server inside your own program. `createRedmineMcpServer` returns an MCP `Server` for one Redmine credential, which you connect to any transport. `createRedmineMcpHandler` returns a web-standard request handler that serves Streamable HTTP to many users. The handler is the HTTP server of `--http` without the port. The main entry imports no `node:` modules. To register the tools in a program that does not speak MCP, use `createRedmineTools` from `@redmine-ts/toolkit`, as [Use the Redmine tools in your own agent](../toolkit/tools.md) describes.

## Serve one user over any transport

`createRedmineMcpServer` takes the same config as `createRedmine` from `@redmine-ts/sdk`, and an optional second object of server options. It returns an MCP `Server`. Connect it to any transport:

```ts
import { createRedmineMcpServer } from "@redmine-ts/mcp";
import { serveStdio } from "@modelcontextprotocol/server/stdio";

serveStdio(() =>
  createRedmineMcpServer({
    baseUrl: "https://tracker.example.com",
    auth: { apiKey: process.env.REDMINE_API_KEY! },
    version: "7.0",
    access: "no-delete",
  }),
);
```

`access` and `version` choose the tools exactly as the [settings](configuration.md) do. The other config options, such as `fetch`, `timeoutMs`, and `onEvent`, go to the SDK client, except `normalize`. The server keeps `normalize` on, whatever the config says, because the tools rely on the SDK's response fixes, such as journals in oldest-first order.

The second argument takes these options. Its type is `RedmineToolsOptions`, and `observe` gets values of type `Observation`. Import both types from `@redmine-ts/toolkit`.

| Option                     | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `files`                    | Enables `path` uploads and `attachments_save`. Pass a files directory from `localFiles` in the Node-only `@redmine-ts/toolkit/node` entry: `createRedmineMcpServer(config, { files: localFiles("/srv/redmine-files") })`. Add `@redmine-ts/toolkit` to your own dependencies to import it, because pnpm does not let your code import a dependency of `@redmine-ts/mcp`. `localFiles` resolves the directory's symlinks once and throws if the directory does not exist. The main entry never imports file system code, so a server without `files` cannot touch local files. |
| `maxResultBytes`           | Sets the [result budget](tools.md#result-size), as `REDMINE_MCP_MAX_RESULT_BYTES` does. A value under 1,000, over 499,000, or not a whole number throws a `TypeError`.                                                                                                                                                                                                                                                                                                                                                                                                        |
| `observe`                  | Gets each request the server sends to Redmine, with its `method`, its `url`, and a `status` that the server sets once Redmine answers. Also gets each call that the access mode refuses. The `url` shows `[hidden by @redmine-ts/toolkit]` in place of the credential, unless `dangerouslyRevealApiKeys` is `true`. A download that Redmine redirects to signed storage gives one request per hop, so the storage URL, signature included, reaches `observe` too. `createRedmineMcpHandler` uses it to pick the status of an OAuth request.                                   |
| `dangerouslyRevealApiKeys` | `true` does what `--dangerously-reveal-api-keys` does. Without it, the server replaces an `apiKey` or `bearer` credential, a `BearerSource` included. It never replaces `basic` credentials. [Which credentials the server hides](security.md#which-credentials-the-server-hides) has the details.                                                                                                                                                                                                                                                                            |
| `textFormatting`           | Redmine's Text formatting setting, `common_mark`, `textile`, or `none`, as `REDMINE_MCP_TEXT_FORMATTING` takes it. Another value throws a `TypeError`. See [Name the text format](workflow-tools.md#name-the-text-format).                                                                                                                                                                                                                                                                                                                                                    |
| `plugins`                  | The Redmine plugins to add typed tools for, as `REDMINE_MCP_PLUGINS` names them, such as `["checklists"]`. An unknown name throws a `TypeError`. See [Turn on typed support with the plugins setting](plugins.md#turn-on-typed-support-with-the-plugins-setting).                                                                                                                                                                                                                                                                                                             |
| `tools`                    | The groups and tools to list, as `REDMINE_MCP_TOOLS` names them, such as `["workflow", "issues"]`. An unknown name, or an empty array, throws a `TypeError`. See [Choose tools by group](tools.md#choose-tools-by-group).                                                                                                                                                                                                                                                                                                                                                     |
| `admin`                    | `false` leaves the [tools that need an admin key](tools.md#tools-that-need-an-admin-key) out of `tools/list` and the instructions. Without it, the server lists every tool. The CLI and `createRedmineMcpHandler` set it from Redmine's answer.                                                                                                                                                                                                                                                                                                                               |

## Serve many users over HTTP

`createRedmineMcpHandler` takes the same config without `auth` and returns a web-standard `(request: Request) => Promise<Response>`. It reads the key from each request's `X-Redmine-API-Key` header. It uses no Node APIs and runs unchanged on Node, Bun, and Cloudflare Workers, without the `nodejs_compat` flag. It serves every path it receives, so route `/mcp` to it. On Bun:

```ts
import { createRedmineMcpHandler } from "@redmine-ts/mcp";

const handler = createRedmineMcpHandler({
  baseUrl: "https://tracker.example.com",
  version: "7.0",
  access: "no-delete",
  allowedHosts: ["localhost", "127.0.0.1", "[::1]"],
});

Bun.serve({ hostname: "127.0.0.1", port: 3737, routes: { "/mcp": handler } });
```

The handler takes these options next to the SDK config:

| Option                                  | What it does                                                                                                                                                                                                                                                                        |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `allowedHosts`                          | Hostnames the `Host` header may name, as `--allow-host` does. Set it when you listen on loopback, or when you know every name clients reach the handler by. Without it, the handler does not check `Host`.                                                                          |
| `allowedOrigins`                        | Hostnames and origins that browser pages may call from, as `--allow-origin` takes them.                                                                                                                                                                                             |
| `publicUrl`                             | The public URL of the endpoint. With it, the handler routes the endpoint and the [OAuth paths](authentication.md#endpoints) itself, so give it every request.                                                                                                                       |
| `oauth`                                 | Turns OAuth on. Takes `secret`, `previousSecret`, `redmineApp: { clientId, clientSecret }` or `apiKeyLogin: true`, `redminePublicUrl`, `allowedClientHosts`, `store`, and the required `fetchClientMetadata`. [Grant store](authentication.md#grant-store) describes `store`.       |
| `verifier`                              | Accepts tokens from another authorization server instead: `{ issuer, verify(token) }`, where `verify` returns the Redmine credential, scopes, resource, and expiry of a token, or `undefined`.                                                                                      |
| `maxBodyBytesInFlight`, `bodyTimeoutMs` | Set the body budget and the body deadline of [Security defaults](http-server.md#security-defaults).                                                                                                                                                                                 |
| `maxResultBytes`                        | Sets the [result budget](tools.md#result-size) of every request's server.                                                                                                                                                                                                           |
| `tools`                                 | The groups and tools every request's server lists. An unknown name, or a selection that the handler's access mode or version leaves empty, throws a `TypeError` when you create the handler.                                                                                        |     |
| `plugins`                               | The Redmine plugins every request's server adds typed tools for. An unknown name throws a `TypeError` when you create the handler.                                                                                                                                                  |
| `textFormatting`                        | The text format that every request's server names. A value other than `common_mark`, `textile`, or `none` throws a `TypeError` when you create the handler.                                                                                                                         |
| `onError`                               | Gets the requests that the MCP SDK rejects and the failures outside a tool result, such as an unanswered key check. An error arrives with the credential of its request replaced. [Which credentials the server hides](security.md#which-credentials-the-server-hides) lists which. |

A bad origin entry, or an entry with `*` in `allowedOrigins`, `allowedHosts`, or `oauth.allowedClientHosts`, throws when you create the handler. The key check of [Security defaults](http-server.md#security-defaults) goes through the same `fetch` and `onEvent`, gives up after the shorter of `timeoutMs` and 8 seconds, and reports an unanswered check to `onError`.

## Run on Cloudflare Workers

TLS and the hostname come from Cloudflare:

```ts
import { createRedmineMcpHandler } from "@redmine-ts/mcp";

const handler = createRedmineMcpHandler({
  baseUrl: "https://tracker.example.com",
  access: "read-only",
});

export default {
  fetch: (request: Request) =>
    new URL(request.url).pathname === "/mcp"
      ? handler(request)
      : new Response("Not Found", { status: 404 }),
};
```

The handler requires `oauth.fetchClientMetadata`. It fetches the metadata documents that clients name by URL, and the key sets that those documents name. So the function must not reach the server's own network. On Node, pass `publicFetch` from `@redmine-ts/mcp/node`, as the CLI does. `publicFetch` refuses private and special-use addresses. Workers cannot reach private addresses, so pass the global `fetch` there, and turn on the `global_fetch_strictly_public` compatibility flag. Without the flag, the Worker fetches a metadata URL on its own zone straight from the zone's origin, past Cloudflare's security settings such as Access. With the flag, that request goes through Cloudflare like any other request. Create the handler on the first request, where `env` holds the bound secrets.

## Share the grant store on Workers

Every isolate builds its own handler, so give each handler a grant store that all isolates share. The adapter below keeps one Durable Object per key. [Grant store](authentication.md#grant-store) explains what the store guarantees and why a Durable Object fits where Workers KV does not. Save the adapter as `grant-store.ts`:

```ts
import { DurableObject } from "cloudflare:workers";
import type { GrantStore } from "@redmine-ts/mcp";

/** One object per key: its storage calls do not interleave, so get-then-put is atomic. */
export class GrantKey extends DurableObject {
  async consume(ttlSeconds: number): Promise<boolean> {
    const until = await this.ctx.storage.get<number>("until");
    if (until !== undefined && until > Date.now()) {
      return false;
    }
    await this.ctx.storage.put("until", Date.now() + ttlSeconds * 1000);
    await this.ctx.storage.setAlarm(Date.now() + ttlSeconds * 1000);
    return true;
  }
  async has(): Promise<boolean> {
    const until = await this.ctx.storage.get<number>("until");
    return until !== undefined && until > Date.now();
  }
  override async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}

export function grantStore(keys: DurableObjectNamespace<GrantKey>): GrantStore {
  return {
    consume: (key, ttlSeconds) => keys.get(keys.idFromName(key)).consume(ttlSeconds),
    has: (key) => keys.get(keys.idFromName(key)).has(),
  };
}
```

## Share the upload link store on Workers

With an https `publicUrl`, the handler lists `attachments_upload_link`, and the upload often reaches another isolate than the tool call that made the link. [Upload links](http-server.md#upload-links) explains what the store holds. This adapter keeps one Durable Object per link, so taking a link is atomic. Save it as `upload-link-store.ts`:

```ts
import { DurableObject } from "cloudflare:workers";
import type { UploadLinkStore } from "@redmine-ts/mcp";

/** One object per link: its storage calls do not interleave, so get-then-delete is atomic. */
export class UploadLink extends DurableObject {
  async put(record: string, ttlSeconds: number): Promise<void> {
    const until = Date.now() + ttlSeconds * 1000;
    await this.ctx.storage.put({ record, until });
    await this.ctx.storage.setAlarm(until);
  }
  async take(): Promise<string | undefined> {
    const record = await this.ctx.storage.get<string>("record");
    const until = await this.ctx.storage.get<number>("until");
    await this.ctx.storage.deleteAll();
    return until !== undefined && until > Date.now() ? record : undefined;
  }
  override async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}

export function uploadLinkStore(links: DurableObjectNamespace<UploadLink>): UploadLinkStore {
  return {
    put: (key, record, ttlSeconds) => links.get(links.idFromName(key)).put(record, ttlSeconds),
    take: (key) => links.get(links.idFromName(key)).take(),
  };
}
```

Bind the `GrantKey` Durable Object as `GRANTS` and the `UploadLink` one as `UPLOAD_LINKS`, then pass both stores to the handler:

```ts
import { createRedmineMcpHandler } from "@redmine-ts/mcp";
import { grantStore } from "./grant-store.ts";
import type { GrantKey } from "./grant-store.ts";
import { uploadLinkStore } from "./upload-link-store.ts";
import type { UploadLink } from "./upload-link-store.ts";

export { GrantKey } from "./grant-store.ts";
export { UploadLink } from "./upload-link-store.ts";

interface Env {
  AUTH_SECRET: string;
  CLIENT_ID: string;
  CLIENT_SECRET: string;
  GRANTS: DurableObjectNamespace<GrantKey>;
  UPLOAD_LINKS: DurableObjectNamespace<UploadLink>;
}

let handler: ((request: Request) => Promise<Response>) | undefined;

export default {
  fetch(request: Request, env: Env) {
    handler ??= createRedmineMcpHandler({
      baseUrl: "https://tracker.example.com",
      publicUrl: "https://mcp.example.com/mcp",
      access: "no-delete",
      oauth: {
        secret: env.AUTH_SECRET,
        redmineApp: { clientId: env.CLIENT_ID, clientSecret: env.CLIENT_SECRET },
        fetchClientMetadata: (input, init) => fetch(input, init),
        store: grantStore(env.GRANTS),
      },
      uploadLinks: { store: uploadLinkStore(env.UPLOAD_LINKS) },
    });
    return handler(request);
  },
};
```
