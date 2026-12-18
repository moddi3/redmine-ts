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
import type { CallToolResult, RedmineTool, RedmineToolsOptions } from "@redmine-ts/toolkit";
import pkg from "../package.json" with { type: "json" };
import { withSettings } from "./host-texts.ts";
import { readResource, RESOURCE_TEMPLATES } from "./resources.ts";
import { withUserAgent } from "./user-agent.ts";

export interface ClientRoots {
  readonly dirs: () => Promise<ReadonlyArray<string>>;
  /** A 2025-era client is asked once it initializes, and again when it says its roots changed. */
  watch(server: Server): void;
  /**
   * Runs a tools/call. The 2026-07-28 revision has no request from server to client, so a call that
   * needs the roots gets an input-required result that asks for them, and the client calls again with them.
   */
  call(
    params: CallToolRequestParams,
    ctx: ServerContext,
    run: () => Promise<CallToolResult>,
  ): Promise<CallToolResult | InputRequiredResult>;
}

const LIST_CACHE_HINT: CacheHint = { ttlMs: 5 * 60_000, cacheScope: "private" };

/** Claude Code saves a result over this many characters to a file, unless the tool raises the limit. */
const CLAUDE_CODE_FILE_CHARS = 50_000;

/**
 * An MCP server for one Redmine instance. It lists and calls the tools of `createRedmineTools` from
 * `@redmine-ts/toolkit`, built from the same config and options.
 */
export function createRedmineMcpServer(
  config: RedmineConfig,
  options: RedmineToolsOptions = {},
): Server {
  return redmineMcpServer(config, options);
}

/** `roots` is for stdio only: the files that a stdio client's roots name are on the server's machine. */
export function redmineMcpServer(
  config: RedmineConfig,
  options: RedmineToolsOptions,
  roots?: ClientRoots,
): Server {
  const redmine = createRedmineTools({ ...config, fetch: withUserAgent(config.fetch) }, options);
  const listed = redmine.tools.map(listing);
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
    const { name, arguments: args } = request.params;
    const run = async () => {
      try {
        return withSettings(await redmine.call(name, args, { signal: ctx.mcpReq.signal }));
      } catch (error) {
        if (UnknownToolError.is(error)) {
          throw new ProtocolError(ProtocolErrorCode.InvalidParams, error.message);
        }
        throw error;
      }
    };
    return roots === undefined ? run() : roots.call(request.params, ctx, run);
  });
  server.setRequestHandler("resources/list", () => ({ resources: [] }));
  server.setRequestHandler("resources/templates/list", () => ({
    resourceTemplates: [...RESOURCE_TEMPLATES],
  }));
  server.setRequestHandler("resources/read", (request) =>
    readResource(redmine, request.params.uri),
  );
  return server;
}

function listing({ tier, alwaysLoad, maxResultChars, ...tool }: RedmineTool): Tool {
  const meta = {
    ...(alwaysLoad ? { "anthropic/alwaysLoad": true } : {}),
    ...(maxResultChars !== undefined && maxResultChars > CLAUDE_CODE_FILE_CHARS
      ? { "anthropic/maxResultSizeChars": maxResultChars }
      : {}),
  };
  return {
    ...tool,
    inputSchema: objectSchema(tool.name, tool.inputSchema),
    outputSchema: objectSchema(tool.name, tool.outputSchema),
    ...(Object.keys(meta).length > 0 ? { _meta: meta } : {}),
  };
}

const isObjectSchema = (schema: JsonSchema): schema is JsonSchema & Tool["inputSchema"] =>
  schema.type === "object";

function objectSchema(name: string, schema: JsonSchema): JsonSchema & Tool["inputSchema"] {
  if (!isObjectSchema(schema)) {
    throw new TypeError(`The schema of ${name} does not describe an object`);
  }
  return schema;
}
