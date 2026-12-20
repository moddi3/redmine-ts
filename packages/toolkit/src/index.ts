import { compile } from "#validator";
import type { RedmineConfig } from "@redmine-ts/sdk";
import { createToolLayer } from "./tool-layer.ts";
import type { RedmineTools, RedmineToolsOptions } from "./tool-layer.ts";

/** Keeps the client's `normalize` on, whatever `config` says. Building the tools sends no request. */
export function createRedmineTools(
  config: RedmineConfig,
  options: RedmineToolsOptions = {},
): RedmineTools {
  return createToolLayer(config, options, compile);
}

export { forLog, hidingKeys, redactor } from "./api-keys.ts";
export type { Redact } from "./api-keys.ts";
export type { Observation, RedmineTool, RedmineTools, RedmineToolsOptions } from "./tool-layer.ts";
export {
  checkResultBytes,
  DEFAULT_RESULT_BYTES,
  MAX_RESULT_BYTES,
  MIN_RESULT_BYTES,
} from "./result-budget.ts";
export { checkPlugins, PLUGINS } from "./plugins.ts";
export type { Plugin } from "./plugins.ts";
export { checkTextFormatting, TEXT_FORMATTINGS } from "./text-formatting.ts";
export { TEXT_TEMPLATES } from "./resources.ts";
export type { TextTemplate } from "./text-resources.ts";
export type { TextFormatting } from "./text-formatting.ts";
export { allows } from "./tools.ts";
export {
  noneListed,
  noneListedText,
  selectedTools,
  selectTools,
  TOOL_GROUPS,
} from "./tool-groups.ts";
export type { NoneListed } from "./tool-groups.ts";
export { UnknownToolError } from "./unknown-tool.ts";
export type {
  Annotations,
  CallToolResult,
  ContentBlock,
  LocalFiles,
  ResourceLink,
  Tier,
  UploadLinkFile,
  UploadLinks,
} from "./tools.ts";
export { MAX_UPLOAD_BYTES } from "./tools/file-size.ts";
export type { JsonObject } from "./json.ts";
export type { WorkflowSettings } from "./tools/index.ts";
