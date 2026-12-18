import type { Access, RedmineVersion } from "@redmine-ts/sdk";
import { catalogTools } from "./catalog-tools.ts";
import { isListed } from "./tools.ts";
import type { ToolSpec } from "./tools.ts";
import { saveTool } from "./workflow/attachments.ts";
import { WORKFLOW_GROUP } from "./workflow/define.ts";
import { pluginTools, WORKFLOW_TOOL_NAMES, workflowTools } from "./workflow/index.ts";
import type { WorkflowSettings } from "./workflow/index.ts";
import { textReadTool } from "./workflow/text-read.ts";

export const TOOL_GROUPS: ReadonlyMap<string, ReadonlyArray<string>> = new Map(
  [
    ...Map.groupBy(
      [
        ...WORKFLOW_TOOL_NAMES.map((name) => ({ name, group: WORKFLOW_GROUP })),
        ...catalogTools,
        ...pluginTools("full"),
      ],
      (tool) => tool.group,
    ),
  ].map(([group, tools]) => [group, tools.map((tool) => tool.name)]),
);

export const TOOL_NAMES: ReadonlySet<string> = new Set([...TOOL_GROUPS.values()].flat());

export function selectTools(
  names: ReadonlyArray<string>,
): { readonly tools: ReadonlySet<string> } | { readonly problem: string } {
  if (names.length === 0) {
    return { problem: "names no group or tool" };
  }
  const tools = new Set<string>();
  for (const name of names) {
    const group = TOOL_GROUPS.get(name) ?? (TOOL_NAMES.has(name) ? [name] : undefined);
    if (group === undefined) {
      return { problem: unknownName(name) };
    }
    for (const tool of group) {
      tools.add(tool);
    }
  }
  return { tools };
}

export function selectedTools(
  names: ReadonlyArray<string> | undefined,
): ReadonlySet<string> | undefined {
  if (names === undefined) {
    return undefined;
  }
  const selection = selectTools(names);
  if ("problem" in selection) {
    throw new TypeError(`tools ${selection.problem}`);
  }
  return selection.tools;
}

/** `selected` with text_read added when it holds a tool in `shown` that returns ranges, since text_read pages them. */
export function withRangeReader(
  selected: ReadonlySet<string> | undefined,
  shown: ReadonlyArray<ToolSpec>,
): ReadonlySet<string> | undefined {
  if (
    selected === undefined ||
    selected.has(textReadTool.name) ||
    !shown.some((tool) => tool.returnsRanges && selected.has(tool.name))
  ) {
    return selected;
  }
  return new Set([...selected, textReadTool.name]);
}

export function noneListed(
  tools: ReadonlySet<string>,
  access: Access,
  version: RedmineVersion | undefined,
  settings: WorkflowSettings = {},
): string | undefined {
  const { plugins = [] } = settings;
  const selectable = [
    ...workflowTools(access, settings),
    ...catalogTools,
    ...pluginTools(access),
  ].filter((tool) => tools.has(tool.name) && isListed(tool, access, version));
  if (selectable.some((tool) => tool.plugin === undefined || plugins.includes(tool.plugin))) {
    return undefined;
  }
  const needsPlugin = selectable.find((tool) => tool.plugin !== undefined);
  if (needsPlugin?.plugin !== undefined) {
    return `no tool that is listed without the ${needsPlugin.plugin} plugin setting (REDMINE_MCP_PLUGINS, --plugins, or the plugins option), which ${needsPlugin.name} needs`;
  }
  if (
    settings.dir === undefined &&
    tools.has(saveTool.name) &&
    isListed(saveTool, access, version)
  ) {
    return `no tool that is listed without a files directory, which ${saveTool.name} needs.`;
  }
  return `no tool that the "${access}" access mode lists${version ? ` for Redmine ${version}` : ""}`;
}

function unknownName(name: string): string {
  const near = [...TOOL_GROUPS].find(([group]) => name.startsWith(`${group}_`));
  return [
    `names "${name}", which is neither a group nor a tool. The groups are ${[...TOOL_GROUPS.keys()].join(", ")}.`,
    ...(near === undefined ? [] : [`The ${near[0]} tools are ${near[1].join(", ")}.`]),
  ].join(" ");
}
