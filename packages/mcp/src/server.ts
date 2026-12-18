// The low-level Server is used because McpServer cannot list a subset while still
// answering calls for the rest.

import { ProtocolError, ProtocolErrorCode, Server } from "@modelcontextprotocol/server";
import type {
  CacheHint,
  CallToolRequestParams,
  InputRequiredResult,
  ServerContext,
  Tool,
} from "@modelcontextprotocol/server";
import type { RedmineConfig } from "@redmine-ts/sdk";
import type { JsonSchema } from "@redmine-ts/sdk/catalog";
import { createRedmineTools, UnknownToolError } from "@redmine-ts/toolkit";
import type { RedmineToolsOptions } from "@redmine-ts/toolkit";
import pkg from "../package.json" with { type: "json" };
import { ISSUE_TEMPLATE, readIssue } from "./resources.ts";
import { withUserAgent } from "./user-agent.ts";

export type RedmineMcpOptions = RedmineToolsOptions;

/** The local directories of the client's MCP roots, which attachments_upload may read. `roots.ts` builds it. */
export interface ClientRoots {
  dirs(): Promise<ReadonlyArray<string>>;
  /** A 2025-era client is asked once it initializes, and again when it says its roots changed. */
  watch(server: Server): void;
  /**
   * The 2026-07-28 revision has no request from server to client, so a call that may need the roots
   * gets an input-required result that asks for them, and the client calls again with them.
   */
  ask(params: CallToolRequestParams, ctx: ServerContext): InputRequiredResult | undefined;
}

const LIST_CACHE_HINT: CacheHint = { ttlMs: 5 * 60_000, cacheScope: "private" };

/**
 * An MCP server for one Redmine instance. It lists and calls the tools of `createRedmineTools` from
 * `@redmine-ts/toolkit`, built from the same config and options.
 */
export function createRedmineMcpServer(
  config: RedmineConfig,
  options: RedmineMcpOptions = {},
): Server {
  return redmineMcpServer(config, options);
}

/** `roots` is for stdio only: the files that a stdio client's roots name are on the server's machine. */
export function redmineMcpServer(
  config: RedmineConfig,
  options: RedmineMcpOptions,
  roots?: ClientRoots,
): Server {
  const redmine = createRedmineTools({ ...config, fetch: withUserAgent(config.fetch) }, options);
  const listed = redmine.tools.map(({ tier, ...tool }) => ({
    ...tool,
    inputSchema: objectSchema(tool.name, tool.inputSchema),
    outputSchema: objectSchema(tool.name, tool.outputSchema),
  }));
  const server = new Server(
    { name: "redmine", title: "Redmine", version: pkg.version },
    {
      capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
      instructions: redmine.instructions,
      cacheHints: { "tools/list": LIST_CACHE_HINT, "resources/templates/list": LIST_CACHE_HINT },
    },
  );
  server.setRequestHandler("tools/list", () => ({ tools: listed }));
  roots?.watch(server);
  server.setRequestHandler("tools/call", async (request, ctx) => {
    const asked = roots?.ask(request.params, ctx);
    if (asked !== undefined) {
      return asked;
    }
    const { signal } = ctx.mcpReq;
    const { name, arguments: args } = request.params;
    try {
      return await redmine.call(name, args, { signal });
    } catch (error) {
      if (UnknownToolError.is(error)) {
        throw new ProtocolError(ProtocolErrorCode.InvalidParams, error.message);
      }
      throw error;
    }
  });
  server.setRequestHandler("resources/list", () => ({ resources: [] }));
  server.setRequestHandler("resources/templates/list", () => ({
    resourceTemplates: [ISSUE_TEMPLATE],
  }));
  server.setRequestHandler("resources/read", (request) => readIssue(redmine, request.params.uri));
  return server;
}

const isObjectSchema = (schema: JsonSchema): schema is JsonSchema & Tool["inputSchema"] =>
  schema.type === "object";

function objectSchema(name: string, schema: JsonSchema): JsonSchema & Tool["inputSchema"] {
  if (!isObjectSchema(schema)) {
    throw new TypeError(`The schema of ${name} does not describe an object`);
  }
  return schema;
}
