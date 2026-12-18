import { describe, expect, it } from "vite-plus/test";
import { catalogTools } from "../../src/catalog-tools.ts";
import { PLUGINS } from "../../src/index.ts";
import { TOOL_GROUPS, TOOL_NAMES } from "../../src/tool-groups.ts";

describe("TOOL_GROUPS", () => {
  it("has a group for each SDK namespace, named apart from every tool", () => {
    expect([...TOOL_GROUPS.keys()]).toContain("time_entries");
    expect([...TOOL_GROUPS.keys()].filter((group) => TOOL_NAMES.has(group))).toEqual([]);
    expect(TOOL_GROUPS.get("workflow")).toContain("attachments_save");
    expect([...TOOL_GROUPS.values()].flat()).toHaveLength(TOOL_NAMES.size);
  });

  it("holds the catalog tools in every group but workflow and the plugins", () => {
    const generated = [...TOOL_GROUPS]
      .filter(([group]) => group !== "workflow" && !PLUGINS.some((plugin) => plugin === group))
      .flatMap(([, tools]) => tools);
    expect(generated.toSorted()).toEqual(catalogTools.map((tool) => tool.name).toSorted());
  });
});
