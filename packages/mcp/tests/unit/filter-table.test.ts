import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vite-plus/test";
import { connect, texts } from "../connect.ts";
import type { JsonObject } from "../connect.ts";

/** Codex strips every description from an input schema over this many bytes of compact JSON. */
const CODEX_LIMIT = 5000;

const LISTS = ["issues_list", "time_entries_list", "users_list", "projects_list"];

async function listed(access: "full" | "no-delete" | "read-only" = "full") {
  const filesDir = mkdtempSync(join(tmpdir(), "redmine-mcp-table-"));
  onTestFinished(() => rmSync(filesDir, { recursive: true, force: true }));
  const sent: Array<Request> = [];
  const client = await connect(
    {
      baseUrl: "http://redmine.test",
      auth: { apiKey: "test-key" },
      access,
      fetch: async (input, init) => {
        sent.push(new Request(input, init));
        return Response.json({ issues: [], total_count: 0, offset: 0, limit: 25 });
      },
    },
    { filesDir },
  );
  return { client, sent, tools: (await client.listTools()).tools };
}

describe("listed input schemas", () => {
  it.each(["full", "no-delete", "read-only"] as const)(
    "stay under 5,000 bytes without $ref for every tool in %s access, files directory included",
    async (access) => {
      const { tools } = await listed(access);
      expect(tools.map((tool) => tool.name)).toEqual(expect.arrayContaining(LISTS));
      for (const tool of tools) {
        const json = JSON.stringify(tool.inputSchema);
        expect(new TextEncoder().encode(json).length, tool.name).toBeLessThan(CODEX_LIMIT);
        expect(json, tool.name).not.toMatch(/"\$(ref|defs)"/);
      }
    },
  );
});

describe("calls with where", () => {
  it("are still checked against each filter's own forms, before sending", async () => {
    const { client, sent } = await listed();
    const refuse = async (filters: JsonObject) =>
      texts(await client.callTool({ name: "issues_list", arguments: { where: filters } }))[0];
    expect(await refuse({ assigned_to_id: { gte: 3 } })).toBe(
      'Invalid input for issues_list: where.assigned_to_id does not take that form. Filter by assignee. Value: id, `me` for current user and their groups. Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date. Nothing was sent.',
    );
    expect(await refuse({ cf_12: { between: [1] } })).toContain(
      "where.cf_12 does not take that form. Custom field by id",
    );
    expect(await refuse({ status_id: [] })).toContain(
      'where.status_id does not take that form. Filter by issue status. Value: id, `open`, `closed`, `any` alone. Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {raw: "..."} in Redmine\'s own syntax, such as a relative date. Nothing was sent.',
    );
    expect(await refuse({ state: "open" })).toMatch(
      /^Invalid input for issues_list: unknown filter "state", known filters: issue_id, project_id, .*, cf_<id>\. Nothing was sent\.$/,
    );
    expect(sent).toEqual([]);
  });

  it("send a filter the table lists, custom fields included", async () => {
    const { client, sent } = await listed();
    const result = await client.callTool({
      name: "issues_list",
      arguments: {
        where: {
          cf_12: { gte: 5 },
          updated_on: { between: ["2026-10-01", "2026-10-31"] },
          parent_id: { contains: 42 },
        },
      },
    });
    expect(result.isError).toBeFalsy();
    const query = new URL(sent.at(-1)!.url).searchParams;
    expect(query.get("cf_12")).toBe(">=5");
    expect(query.get("updated_on")).toBe("><2026-10-01|2026-10-31");
    expect(query.get("parent_id")).toBe("~42");
  });
});

describe("calls with query_id", () => {
  it.each([["from"], ["to"], ["from", "to"]])(
    "refuse %s on time_entries_list, which Redmine ignores beside a saved query, before sending",
    async (...names) => {
      const { client, sent } = await listed();
      const input = names.join(" and ");
      const result = await client.callTool({
        name: "time_entries_list",
        arguments: { query_id: 3, ...Object.fromEntries(names.map((n) => [n, "2026-01-01"])) },
      });
      expect(result.isError).toBe(true);
      expect(texts(result)[0]).toBe(
        `Invalid input for time_entries_list: query_id on getTimeEntries runs the saved query's own filters, and Redmine ignores ${input}; drop ${input} or drop query_id. Nothing was sent.`,
      );
      expect(sent).toEqual([]);
    },
  );

  it("send sort beside a saved query", async () => {
    const { client, sent } = await listed();
    await client.callTool({
      name: "time_entries_list",
      arguments: { query_id: 3, sort: "spent_on:desc" },
    });
    const query = new URL(sent.at(-1)!.url).searchParams;
    expect(query.get("query_id")).toBe("3");
    expect(query.get("sort")).toBe("spent_on:desc");
  });
});
