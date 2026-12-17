import type { Access } from "@redmine-ts/sdk";
import type { ToolSpec } from "../tools.ts";
import { downloadTool, saveTool, uploadTool } from "./attachments.ts";
import { issueContextTool } from "./issue-context.ts";
import { peopleFindTool } from "./people.ts";
import { rawRequestTool } from "./raw-request.ts";
import { referenceDataTool } from "./reference-data.ts";
import { transitionTool } from "./transition.ts";

function build(access: Access, dir: string | undefined, saves: boolean): ReadonlyArray<ToolSpec> {
  return [
    issueContextTool,
    referenceDataTool,
    peopleFindTool,
    transitionTool(access),
    uploadTool(dir),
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

export function workflowTools(access: Access, dir: string | undefined): ReadonlyArray<ToolSpec> {
  const key = `${access} ${dir}`;
  let tools = toolsSharingSchemas.get(key);
  if (tools === undefined) {
    tools = build(access, dir, dir !== undefined);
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
