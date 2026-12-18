import type { Access, RedmineVersion } from "@redmine-ts/sdk";
import { catalogTools } from "./catalog-tools.ts";
import type { Plugin } from "./plugins.ts";
import { whyUnlisted } from "./tools.ts";
import type { Listing, ToolSpec } from "./tools.ts";
import { saveTool, uploadLinkTool } from "./tools/attachments.ts";
import { WORKFLOW_GROUP } from "./tools/define.ts";
import { MAX_UPLOAD_BYTES } from "./tools/file-size.ts";
import { pluginTools, WORKFLOW_TOOL_NAMES, workflowTools } from "./tools/index.ts";
import type { WorkflowSettings } from "./tools/index.ts";
import { textReadTool } from "./tools/text-read.ts";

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

export function buildTools(access: Access, settings: WorkflowSettings): ReadonlyArray<ToolSpec> {
  return [...workflowTools(access, settings), ...catalogTools, ...pluginTools(access)];
}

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

/** Why none of the tools would be listed. The host words it with its own settings. */
export type NoneListed =
  | { readonly kind: "plugin"; readonly plugin: Plugin; readonly tool: string }
  | { readonly kind: "files_dir"; readonly tool: string }
  | { readonly kind: "upload_links"; readonly tool: string }
  | {
      readonly kind: "access";
      readonly access: Access;
      readonly version: RedmineVersion | undefined;
    };

const UPLOAD_LINK = uploadLinkTool(MAX_UPLOAD_BYTES);

/** Leaves `admin` unset, since a host knows it only per request, so the tools that need an admin key count as listed. */
export function noneListed(
  tools: ReadonlySet<string>,
  access: Access,
  version: RedmineVersion | undefined,
  settings: WorkflowSettings = {},
): NoneListed | undefined {
  const listing: Listing = { access, version, plugins: settings.plugins ?? [], admin: undefined };
  const selected = buildTools(access, settings)
    .filter((tool) => tools.has(tool.name))
    .map((tool) => ({ tool, rule: whyUnlisted(tool, listing) }));
  if (selected.some(({ rule }) => rule === undefined)) {
    return undefined;
  }
  const needsPlugin = selected.find(({ rule }) => rule === "plugin")?.tool;
  if (needsPlugin?.plugin !== undefined) {
    return { kind: "plugin", plugin: needsPlugin.plugin, tool: needsPlugin.name };
  }
  if (
    settings.uploadLinks === undefined &&
    tools.has(UPLOAD_LINK.name) &&
    whyUnlisted(UPLOAD_LINK, listing) === undefined
  ) {
    return { kind: "upload_links", tool: UPLOAD_LINK.name };
  }
  if (
    settings.dir === undefined &&
    tools.has(saveTool.name) &&
    whyUnlisted(saveTool, listing) === undefined
  ) {
    return { kind: "files_dir", tool: saveTool.name };
  }
  return { kind: "access", access, version };
}

/** Words a reason of `noneListed` in English, with the options of `createRedmineTools`. */
export function noneListedText(reason: NoneListed): string {
  switch (reason.kind) {
    case "plugin":
      return `no tool that is listed without the ${reason.plugin} plugin in the plugins option, which ${reason.tool} needs`;
    case "files_dir":
      return `no tool that is listed without a files directory in the files option, which ${reason.tool} needs`;
    case "upload_links":
      return `no tool that is listed without the uploadLinks option, which ${reason.tool} needs`;
    case "access":
      return `no tool that the "${reason.access}" access mode lists${reason.version ? ` for Redmine ${reason.version}` : ""}`;
  }
}

function unknownName(name: string): string {
  const near = [...TOOL_GROUPS].find(([group]) => name.startsWith(`${group}_`));
  return [
    `names "${name}", which is neither a group nor a tool. The groups are ${[...TOOL_GROUPS.keys()].join(", ")}.`,
    ...(near === undefined ? [] : [`The ${near[0]} tools are ${near[1].join(", ")}.`]),
  ].join(" ");
}
