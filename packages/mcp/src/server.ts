// The low-level Server is used because McpServer cannot list a subset while still
// answering calls for the rest.

import { ProtocolError, ProtocolErrorCode, Server } from "@modelcontextprotocol/server";
import type { RedmineConfig } from "@redmine-ts/sdk";
import pkg from "../package.json" with { type: "json" };
import { ISSUE_TEMPLATE, readIssue } from "./resources.ts";
import { toolLayer } from "./tool-layer.ts";
import type { RedmineToolsOptions } from "./tool-layer.ts";

export type RedmineMcpOptions = RedmineToolsOptions;

/**
 * An MCP server for one Redmine instance. It lists and calls the tools of `createRedmineTools` from
 * `@redmine-ts/mcp/tools`, built from the same config and options.
 */
export function createRedmineMcpServer(
  config: RedmineConfig,
  options: RedmineMcpOptions = {},
): Server {
  const layer = toolLayer(config, options);
  const listed = layer.tools.map(({ tier, ...tool }) => tool);
  const server = new Server(
    { name: "redmine", title: "Redmine", version: pkg.version },
    {
      capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
      instructions: layer.instructions,
    },
  );
  server.setRequestHandler("tools/list", () => ({ tools: listed }));
  server.setRequestHandler("tools/call", async (request) => {
    const { name, arguments: args } = request.params;
    if (!layer.has(name)) {
      throw new ProtocolError(ProtocolErrorCode.InvalidParams, `Unknown tool: ${name}`);
    }
    return layer.call(name, args);
  });
  server.setRequestHandler("resources/list", () => ({ resources: [] }));
  server.setRequestHandler("resources/templates/list", () => ({
    resourceTemplates: [ISSUE_TEMPLATE],
  }));
  server.setRequestHandler("resources/read", (request) =>
    readIssue(layer.rm, layer.lookups, request.params.uri, layer.redact),
  );
  return server;
}
