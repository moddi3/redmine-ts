import { createRedmineTools } from "@redmine-ts/mcp/tools";

const redmine = createRedmineTools(
  {
    baseUrl: "https://tracker.example.com",
    auth: { apiKey: process.env.REDMINE_API_KEY! },
    version: "7.0",
    access: "no-delete",
  },
  { admin: false },
);

const definitions = redmine.tools.map((tool) => ({
  name: tool.name,
  description: tool.description,
  parameters: tool.inputSchema,
  needsApproval: tool.tier !== "read",
}));

const result = await redmine.call("issues_list", { where: { status_id: "open" }, limit: 5 });
if (result.isError) {
  console.error(result.content);
} else {
  console.log(definitions.length, result.structuredContent);
}
