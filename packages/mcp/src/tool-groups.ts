import { catalogTools } from "./catalog-tools.ts";
import { WORKFLOW_GROUP } from "./workflow/define.ts";
import { WORKFLOW_TOOL_NAMES } from "./workflow/index.ts";

/**
 * The groups a tools setting can name, each with its tools: workflow, then each SDK namespace in snake
 * case, in catalog order.
 */
export const TOOL_GROUPS: ReadonlyMap<string, ReadonlyArray<string>> = new Map(
  [
    ...Map.groupBy(
      [...WORKFLOW_TOOL_NAMES.map((name) => ({ name, group: WORKFLOW_GROUP })), ...catalogTools],
      (tool) => tool.group,
    ),
  ].map(([group, tools]) => [group, tools.map((tool) => tool.name)]),
);

/** Every tool a server can list, before the access mode, version, admin check and files directory. */
export const TOOL_NAMES: ReadonlySet<string> = new Set([...TOOL_GROUPS.values()].flat());

/** The tools that group and tool names select, or what is wrong with the names. */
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

/** The tools that `tools` of createRedmineMcpServer or createRedmineMcpHandler selects; throws for a bad name. */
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

function unknownName(name: string): string {
  const near = [...TOOL_GROUPS].find(([group]) => name.startsWith(`${group}_`));
  return [
    `names "${name}", which is neither a group nor a tool. The groups are ${[...TOOL_GROUPS.keys()].join(", ")}.`,
    ...(near === undefined ? [] : [`The ${near[0]} tools are ${near[1].join(", ")}.`]),
  ].join(" ");
}
