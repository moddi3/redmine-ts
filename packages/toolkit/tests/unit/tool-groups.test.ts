import { describe, expect, it } from "vite-plus/test";
import { TOOL_GROUPS, TOOL_NAMES } from "../../src/tool-groups.ts";

describe("TOOL_GROUPS", () => {
  it("has a group for each SDK namespace, named apart from every tool", () => {
    expect([...TOOL_GROUPS.keys()]).toContain("time_entries");
    expect([...TOOL_GROUPS.keys()].filter((group) => TOOL_NAMES.has(group))).toEqual([]);
    expect(TOOL_GROUPS.get("workflow")).toContain("attachments_save");
    expect([...TOOL_GROUPS.values()].flat()).toHaveLength(TOOL_NAMES.size);
  });
});
