import type { Access } from "@redmine-ts/sdk";
import type { TextFormatting } from "../text-formatting.ts";
import type { ToolSpec } from "../tools.ts";
import { applyUpdateTool, proposeUpdateTool } from "./update-tools.ts";
import { downloadTool, saveTool, uploadLinkTool, uploadTool } from "./attachments.ts";
import { issueContextTool } from "./issue-context.ts";
import { peopleFindTool } from "./people.ts";
import { rawRequestTool } from "./raw-request.ts";
import { referenceDataTool } from "./reference-data.ts";
import { transitionTool } from "./transition.ts";

export interface WorkflowSettings {
  readonly dir?: string | undefined;
  readonly textFormatting?: TextFormatting | undefined;
  readonly readsMore?: boolean;
  /** The most bytes one upload link accepts, when the server hands out upload links. */
  readonly linkBytes?: number | undefined;
}

function build(
  access: Access,
  { dir, textFormatting, readsMore = false, linkBytes }: WorkflowSettings,
  saves: boolean,
): ReadonlyArray<ToolSpec> {
  return [
    issueContextTool,
    referenceDataTool,
    peopleFindTool,
    transitionTool(access),
    proposeUpdateTool,
    applyUpdateTool,
    uploadTool(dir, textFormatting, readsMore, linkBytes !== undefined),
    ...(linkBytes === undefined ? [] : [uploadLinkTool(linkBytes)]),
    downloadTool(dir !== undefined),
    ...(saves ? [saveTool] : []),
    rawRequestTool(access),
  ];
}

export const WORKFLOW_TOOL_NAMES: ReadonlyArray<string> = build("full", { linkBytes: 1 }, true).map(
  (tool) => tool.name,
);

const toolsSharingSchemas = new Map<string, ReadonlyArray<ToolSpec>>();
const KINDS_SHARING_SCHEMAS = 8;

export function workflowTools(
  access: Access,
  settings: WorkflowSettings = {},
): ReadonlyArray<ToolSpec> {
  const { dir, textFormatting, readsMore = false, linkBytes } = settings;
  const key = `${access} ${dir} ${textFormatting} ${readsMore} ${linkBytes}`;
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
