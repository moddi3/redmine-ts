import type { CallToolResult } from "@modelcontextprotocol/server";
import type { RedmineConfig } from "@redmine-ts/sdk";
import type { JsonObject } from "./json.ts";
import { toolLayer } from "./tool-layer.ts";
import type { RedmineTool, RedmineToolsOptions } from "./tool-layer.ts";

export type { Observation, RedmineTool, RedmineToolsOptions } from "./tool-layer.ts";
export type { LocalFiles, Tier } from "./tools.ts";

export interface RedmineTools {
  /** The tools that MCP's tools/list shows for this config and these options, each with its tier. */
  readonly tools: ReadonlyArray<RedmineTool>;
  /** The text the MCP server sends as its instructions. */
  readonly instructions: string;
  /**
   * Runs one tool and returns its result as the MCP server does, with `isError` on a failure. Throws a
   * `TypeError` for a name that is not a tool of this package.
   */
  call(name: string, args?: JsonObject): Promise<CallToolResult>;
}

/**
 * The tools of the MCP server for one Redmine credential, without MCP. Building them sends no
 * request to Redmine.
 */
export function createRedmineTools(
  config: RedmineConfig,
  options: RedmineToolsOptions = {},
): RedmineTools {
  const { tools, instructions, call } = toolLayer(config, options);
  return { tools, instructions, call };
}
