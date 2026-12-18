import type { Access } from "@redmine-ts/sdk";
import type { Plugin } from "../plugins.ts";
import type { TextFormatting } from "../text-formatting.ts";
import type { ToolSpec } from "../tools.ts";
import { applyUpdateTool, proposeUpdateTool } from "./update-tools.ts";
import { downloadTool, saveTool, uploadLinkTool, uploadTool } from "./attachments.ts";
import { checklistsUpdateTool } from "./checklists.ts";
import { MAX_UPLOAD_BYTES } from "./file-size.ts";
import { issueContextTool, issueContextWithChecklistTool } from "./issue-context.ts";
import { peopleFindTool } from "./people.ts";
import { rawRequestTool } from "./raw-request.ts";
import { referenceDataTool } from "./reference-data.ts";
import { textEditTool } from "./text-edit.ts";
import { textReadTool } from "./text-read.ts";
import { transitionTool } from "./transition.ts";

export interface WorkflowSettings {
  readonly dir?: string | undefined;
  readonly textFormatting?: TextFormatting | undefined;
  readonly readsMore?: boolean;
  /** Lists `attachments_upload_link`, as `RedmineToolsOptions.uploadLinks` does. */
  readonly uploadLinks?: { readonly maxBytes: number } | undefined;
  readonly plugins?: ReadonlyArray<Plugin>;
}

/** The tools listed only with a files directory. */
export const FILES_DIR_TOOLS: ReadonlyArray<ToolSpec> = [saveTool];

function build(
  access: Access,
  { dir, textFormatting, readsMore = false, uploadLinks, plugins = [] }: WorkflowSettings,
  saves: boolean,
): ReadonlyArray<ToolSpec> {
  return [
    plugins.includes("checklists") ? issueContextWithChecklistTool : issueContextTool,
    textReadTool,
    textEditTool,
    referenceDataTool,
    peopleFindTool,
    transitionTool,
    proposeUpdateTool,
    applyUpdateTool,
    uploadTool(dir, textFormatting, readsMore, uploadLinks !== undefined),
    ...(uploadLinks === undefined ? [] : [uploadLinkTool(uploadLinks.maxBytes)]),
    downloadTool(dir !== undefined),
    ...(saves ? FILES_DIR_TOOLS : []),
    rawRequestTool(access),
  ];
}

export const WORKFLOW_TOOL_NAMES: ReadonlyArray<string> = build(
  "full",
  { uploadLinks: { maxBytes: MAX_UPLOAD_BYTES } },
  true,
).map((tool) => tool.name);

const toolsSharingSchemas = new Map<string, ReadonlyArray<ToolSpec>>();
const KINDS_SHARING_SCHEMAS = 8;

export function workflowTools(
  access: Access,
  settings: WorkflowSettings = {},
): ReadonlyArray<ToolSpec> {
  const { dir, textFormatting, readsMore = false, uploadLinks, plugins = [] } = settings;
  const key = `${access} ${dir} ${textFormatting} ${readsMore} ${uploadLinks?.maxBytes} ${plugins.join(",")}`;
  let tools = toolsSharingSchemas.get(key);
  if (tools === undefined) {
    tools = build(access, settings, dir !== undefined);
    for (const oldest of toolsSharingSchemas.keys()) {
      if (toolsSharingSchemas.size < KINDS_SHARING_SCHEMAS) {
        break;
      }
      toolsSharingSchemas.delete(oldest);
    }
    toolsSharingSchemas.set(key, tools);
  }
  return tools;
}

const checklistsTools = new Map<Access, ToolSpec>();

export function pluginTools(access: Access): ReadonlyArray<ToolSpec> {
  let tool = checklistsTools.get(access);
  if (tool === undefined) {
    tool = checklistsUpdateTool(access);
    checklistsTools.set(access, tool);
  }
  return [tool];
}
