import { expect, it } from "vite-plus/test";
import { createRedmineTools } from "../../src/redmine-tools.ts";
import { sampleArgs } from "../sample-args.ts";
import { toolCount } from "../tool-counts.ts";
import { describeServers } from "./env.ts";

describeServers("tools without MCP", (server) => {
  it("lists every read tool and calls each one with its required arguments", async () => {
    const { tools, call } = createRedmineTools({
      baseUrl: server.baseUrl,
      auth: { apiKey: server.adminKey },
      version: server.version,
      access: "read-only",
    });
    expect(tools).toHaveLength(toolCount("read-only", server.version));
    const answered: Array<string> = [];
    const mismatched: Array<string> = [];
    for (const tool of tools) {
      const result = await call(tool.name, sampleArgs(tool.inputSchema));
      const [first] = result.content;
      expect(first?.type, tool.name).toBe("text");
      if (result.isError !== true) {
        answered.push(tool.name);
      } else if (first?.type === "text" && first.text.includes("does not match its outputSchema")) {
        mismatched.push(first.text);
      }
    }
    expect(mismatched).toEqual([]);
    expect(answered).toEqual(
      expect.arrayContaining(["issues_list", "projects_list", "my_account_get"]),
    );
  });
});
