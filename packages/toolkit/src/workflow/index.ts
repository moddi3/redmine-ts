import type { Access } from "@redmine-ts/sdk";
import type { TextFormatting } from "../text-formatting.ts";
import type { ToolSpec } from "../tools.ts";
import { applyUpdateTool, proposeUpdateTool } from "./update-tools.ts";
import { downloadTool, saveTool, uploadTool } from "./attachments.ts";
import { checklistsUpdateTool } from "./checklists.ts";
import { issueContextTool, issueContextWithChecklistTool } from "./issue-context.ts";
import { peopleFindTool } from "./people.ts";
import { rawRequestTool } from "./raw-request.ts";
import { referenceDataTool } from "./reference-data.ts";
import { transitionTool } from "./transition.ts";

function build(
  access: Access,
  dir: string | undefined,
  saves: boolean,
  textFormatting?: TextFormatting,
  readsMore = false,
  checklists = false,
): ReadonlyArray<ToolSpec> {
  return [
    checklists ? issueContextWithChecklistTool : issueContextTool,
    referenceDataTool,
    peopleFindTool,
    transitionTool(access),
    proposeUpdateTool,
    applyUpdateTool,
    uploadTool(dir, textFormatting, readsMore),
    downloadTool(dir !== undefined),
    ...(saves ? [saveTool] : []),
    rawRequestTool(access),
  ];
}

export const WORKFLOW_TOOL_NAMES: ReadonlyArray<string> = build("full", undefined, true).map(
  (tool) => tool.name,
);

const toolsSharingSchemas = new Map<string, ReadonlyArray<ToolSpec>>();
const KINDS_SHARING_SCHEMAS = 8;

export function workflowTools(
  access: Access,
  dir: string | undefined,
  textFormatting?: TextFormatting,
  readsMore = false,
  checklists = false,
): ReadonlyArray<ToolSpec> {
  const key = `${access} ${dir} ${textFormatting} ${readsMore} ${checklists}`;
  let tools = toolsSharingSchemas.get(key);
  if (tools === undefined) {
    tools = build(access, dir, dir !== undefined, textFormatting, readsMore, checklists);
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

/** The tools of the plugins option, whatever it names; createRedmineTools lists only those it names. */
export function pluginTools(access: Access): ReadonlyArray<ToolSpec> {
  let tool = checklistsTools.get(access);
  if (tool === undefined) {
    tool = checklistsUpdateTool(access);
    checklistsTools.set(access, tool);
  }
  return [tool];
}
