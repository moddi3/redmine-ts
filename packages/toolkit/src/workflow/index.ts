import type { Access } from "@redmine-ts/sdk";
import type { TextFormatting } from "../text-formatting.ts";
import type { ToolSpec } from "../tools.ts";
import { applyUpdateTool, proposeUpdateTool } from "./update-tools.ts";
import { downloadTool, saveTool, uploadLinkTool, uploadTool } from "./attachments.ts";
import { MAX_UPLOAD_BYTES } from "./file-size.ts";
import { issueContextTool } from "./issue-context.ts";
import { peopleFindTool } from "./people.ts";
import { rawRequestTool } from "./raw-request.ts";
import { referenceDataTool } from "./reference-data.ts";
import { textReadTool } from "./text-read.ts";
import { transitionTool } from "./transition.ts";

export interface WorkflowSettings {
  readonly dir?: string | undefined;
  readonly textFormatting?: TextFormatting | undefined;
  readonly readsMore?: boolean;
  /** Lists `attachments_upload_link`, as `RedmineToolsOptions.uploadLinks` does. */
  readonly uploadLinks?: { readonly maxBytes: number } | undefined;
}

function build(
  access: Access,
  { dir, textFormatting, readsMore = false, uploadLinks }: WorkflowSettings,
  saves: boolean,
): ReadonlyArray<ToolSpec> {
  return [
    issueContextTool,
    textReadTool,
    referenceDataTool,
    peopleFindTool,
    transitionTool(access),
    proposeUpdateTool,
    applyUpdateTool,
    uploadTool(dir, textFormatting, readsMore, uploadLinks !== undefined),
    ...(uploadLinks === undefined ? [] : [uploadLinkTool(uploadLinks.maxBytes)]),
    downloadTool(dir !== undefined),
    ...(saves ? [saveTool] : []),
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
  const { dir, textFormatting, readsMore = false, uploadLinks } = settings;
  const key = `${access} ${dir} ${textFormatting} ${readsMore} ${uploadLinks?.maxBytes}`;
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
