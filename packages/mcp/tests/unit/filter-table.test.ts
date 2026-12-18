import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import type { Tool } from "@modelcontextprotocol/client";
import { describe, expect, it, onTestFinished } from "vite-plus/test";
import { catalogTools } from "../../../toolkit/src/catalog-tools.ts";
import { connect, jsonObject, texts } from "../connect.ts";
import type { JsonObject } from "../connect.ts";

/** Codex strips every description from an input schema over this many bytes of compact JSON. */
const CODEX_LIMIT = 5000;

const LISTS = ["issues_list", "time_entries_list", "users_list", "projects_list"];

const FORMS: ReadonlyArray<unknown> = [
  1,
  "a",
  [1, "a"],
  { not: 1 },
  { not: [1, 2] },
  { gte: "2026-10-01" },
  { lte: 5 },
  { between: [1, 10] },
  { contains: "crash" },
  { not_contains: "crash" },
  { starts_with: "crash" },
  { ends_with: "crash" },
  { any: true },
  { none: true },
  { raw: "<t-30" },
];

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

function where(tools: ReadonlyArray<Tool>, name: string): JsonObject {
  return jsonObject(tools.find((tool) => tool.name === name)?.inputSchema.properties?.where);
}

function described(schema: JsonObject): string {
  const { description } = schema;
  if (typeof description !== "string") {
    throw new Error("the schema has no description");
  }
  return description;
}

interface Table {
  legend: string;
  rows: Map<string, [string, Array<string>]>;
}

function table(description: string): Table {
  const [legend = "", ...lines] = description.split("\n");
  const rows = new Map<string, [string, Array<string>]>();
  let operators: Array<string> = [];
  for (const line of lines) {
    const heading = /^Takes (.+):$/.exec(line);
    if (heading) {
      operators = heading[1]!.split(", ");
      continue;
    }
    const name = line.split(" | ")[0]!;
    expect(rows.has(name), `${name} is listed twice`).toBe(false);
    rows.set(name, [line, operators]);
  }
  return { legend, rows };
}

function accepted(name: string): Map<string, Array<string>> {
  const filters = catalogTools.find((tool) => tool.name === name)!.inputSchema.properties!.where!;
  const patterns = Object.entries(filters.patternProperties ?? {});
  expect(patterns.map(([pattern]) => pattern)).toEqual(
    patterns.length === 0 ? [] : [String.raw`^cf_\d+$`],
  );
  return new Map(
    [
      ...Object.entries(filters.properties ?? {}),
      ...patterns.map(([, filter]) => ["cf_<id>", filter] as const),
    ].map(([key, filter]) => {
      const forms = (filter.anyOf ?? []).flatMap((form) => form.required ?? []);
      expect(forms, `${key} takes raw`).toContain("raw");
      return [key, forms.filter((form) => form !== "raw")];
    }),
  );
}

describe("the filter table in where", () => {
  it("replaces the schema per filter in each tool that takes where", async () => {
    const { tools } = await listed();
    const strict = catalogTools.filter((tool) => tool.inputSchema.properties?.where !== undefined);
    expect(strict.map((tool) => tool.name).toSorted()).toEqual(LISTS.toSorted());
    for (const name of LISTS) {
      expect(Object.keys(where(tools, name)).toSorted(), name).toEqual([
        "additionalProperties",
        "description",
        "type",
      ]);
    }
  });

  it.each(LISTS)(
    "lists every filter and operator of %s that calls accept, and nothing else",
    async (name) => {
      const { tools } = await listed();
      const { legend, rows } = table(described(where(tools, name)));
      const strict = accepted(name);
      expect(new Map([...rows].map(([key, [, operators]]) => [key, operators]))).toEqual(strict);
      const used = new Set([...strict.values()].flat());
      const forms = [...legend.matchAll(/\{(\w+):/g)].map((match) => match[1]!);
      expect(forms.toSorted()).toEqual([...used, "raw"].toSorted());
    },
  );

  it("gives each filter's value and what it filters", async () => {
    const { tools } = await listed();
    const { legend, rows } = table(described(where(tools, "issues_list")));
    const row = (name: string) => rows.get(name)?.[0];
    expect(legend).toContain(
      "Dates are YYYY-MM-DD. Timestamps are UTC to the second, such as 2026-10-31T08:00:00Z. A lower bound on a time also matches the second before it.",
    );
    expect(table(described(where(tools, "time_entries_list"))).legend).not.toContain("UTC");
    expect(legend).toContain('{between: [from, to]}, {contains: "text"}');
    expect(row("status_id")).toBe("status_id | id, `open`, `closed`, `any` alone | issue status");
    expect(row("tracker_id")).toBe("tracker_id | id");
    expect(row("created_on")).toBe("created_on | date | creation date or timestamp");
    expect(row("estimated_hours")).toBe("estimated_hours | number");
    expect(row("subject")).toBe("subject | text");
    expect(row("is_private")).toBe(
      "is_private | `1` for private, `0` for not private | private flag",
    );
    expect(row("assigned_to_id")).toBe(
      "assigned_to_id | id, `me` for current user and their groups | assignee",
    );
    expect(row("updated_by")).toBe(
      "updated_by | id, `me` for current user | user who updated the issue",
    );
    expect(row("last_updated_by")).toBe(
      "last_updated_by | id, `me` for current user | user who last updated the issue",
    );
    expect(row("duplicated")).toBe("duplicated | issue id | `duplicated by` relation");
    expect(row("member_of_group")).toBe("member_of_group | group id | assignee's group membership");
    expect(row("assigned_to_role")).toBe("assigned_to_role | role id | assignee's role");
    expect(row("category_id")).toBe("category_id | id | Needs one project_id");
    expect(row("parent_id")).toBe(
      "parent_id | id, {contains: id} for a parent at any depth | parent issue",
    );
    expect(row("project_id")).toContain(
      "id, `mine` for projects where current user is a member, `bookmarks` for bookmarked projects | One id or identifier also matches subprojects",
    );
    expect(row("cf_<id>")).toBe(
      "cf_<id> | per the field's format | Custom field by id, such as `cf_12`. Its format decides the operators",
    );
    const users = table(described(where(tools, "users_list"))).rows;
    expect(users.get("login")?.[0]).toBe("login | text");
    expect(users.get("twofa_scheme")?.[0]).toBe(
      "twofa_scheme | scheme name, such as `totp` | two-factor authentication scheme",
    );
    const entries = table(described(where(tools, "time_entries_list"))).rows;
    expect(entries.get("issue_id")?.[0]).toBe(
      "issue_id | id, {contains: id} for the issue and its subtasks",
    );
  });

  it.each(LISTS)("gives every filter of %s a value", async (name) => {
    const { tools } = await listed();
    for (const [key, [line]] of table(described(where(tools, name))).rows) {
      expect(line.split(" | ")[1], key).toMatch(/\S/);
    }
  });

  it("keeps wire syntax out of each filter's own description, which a bad-filter error quotes", () => {
    for (const tool of catalogTools) {
      const filters = tool.inputSchema.properties?.where;
      if (filters === undefined) {
        continue;
      }
      const own = [
        ...Object.values(filters.properties ?? {}),
        ...Object.values(filters.patternProperties ?? {}),
      ];
      expect(own.length, tool.name).toBeGreaterThan(0);
      for (const { description } of own) {
        expect(description, tool.name).not.toMatch(/Operators:|Examples:|Format:|`!3`/);
      }
    }
  });

  it("advertises one condition that accepts every form a filter accepts", async () => {
    const { tools } = await listed();
    const ajv = new Ajv2020({ strict: true });
    for (const name of LISTS) {
      const condition = ajv.compile(jsonObject(where(tools, name).additionalProperties));
      const strictWhere = catalogTools.find((tool) => tool.name === name)!.inputSchema.properties!
        .where!;
      for (const [key, filter] of Object.entries({
        ...strictWhere.properties,
        ...strictWhere.patternProperties,
      })) {
        const strict = ajv.compile(filter);
        const taken = FORMS.filter((form) => strict(form));
        expect(taken.length, key).toBeGreaterThan(2);
        for (const form of taken) {
          expect(condition(form), `${name} ${key}`).toBe(true);
        }
      }
    }
  });
});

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
