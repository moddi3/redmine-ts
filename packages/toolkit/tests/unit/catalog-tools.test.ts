import { catalog } from "@redmine-ts/sdk/catalog";
import { describe, expect, it } from "vite-plus/test";
import { catalogTools, toolName } from "../../src/catalog-tools.ts";
import { createRedmineTools } from "../../src/index.ts";

const CONFIG = { baseUrl: "http://redmine.test", auth: { apiKey: "test-key" } };

const described = (name: string, version?: "7.0") =>
  createRedmineTools({ ...CONFIG, version }).tools.find((tool) => tool.name === name)!.description;

const withoutAdmin = new Set(
  createRedmineTools({ ...CONFIG, version: "7.0" }, { admin: false }).tools.map(
    (tool) => tool.name,
  ),
);
const adminOnly = createRedmineTools({ ...CONFIG, version: "7.0" })
  .tools.map((tool) => tool.name)
  .filter((name) => !withoutAdmin.has(name));

const generatedNames = new Set(catalogTools.map((tool) => tool.name));

describe("tools that need an admin key", () => {
  it("are the catalog's users, groups, custom fields, archive and unarchive operations", () => {
    expect(adminOnly.toSorted()).toEqual([
      "custom_fields_list",
      "groups_add_user",
      "groups_create",
      "groups_delete",
      "groups_list",
      "groups_remove_user",
      "groups_remove_users",
      "groups_update",
      "projects_archive",
      "projects_unarchive",
      "users_create",
      "users_delete",
      "users_list",
      "users_update",
    ]);
  });
});

describe("catalog tools", () => {
  it("lists idempotentHint false on every tool that adds a journal when called again", () => {
    const { tools } = createRedmineTools(CONFIG);
    const idempotent = (name: string) =>
      tools.find((tool) => tool.name === name)?.annotations?.idempotentHint;
    for (const name of ["issues_update", "issues_apply_update", "issues_transition", "text_edit"]) {
      expect(idempotent(name), name).toBe(false);
    }
    for (const entry of catalog) {
      const name = toolName(entry);
      if (tools.some((tool) => tool.name === name)) {
        expect(idempotent(name), name).toBe(entry.safety !== "write");
      }
    }
  });

  it("keeps the spec's sentences that say more than the title before the parts tools/list shows elsewhere", () => {
    const { tools } = createRedmineTools(CONFIG);
    const list = tools.find((tool) => tool.name === "issues_list")!.description;
    expect(list).toContain(
      "Without `query_id` or a `status_id` filter, only open issues are returned.",
    );
    expect(list).not.toContain("Lists visible issues.");
    expect(list).toContain("fields adds any of");
    for (const entry of catalog.filter((candidate) => generatedNames.has(toolName(candidate)))) {
      const tool = tools.find((candidate) => candidate.name === toolName(entry))!;
      for (const sentence of entry.description
        .replaceAll(/\s+/g, " ")
        .split(/(?<=\.) (?=[A-Z`])/)) {
        if (!tool.description.includes(sentence)) {
          expect(sentence, tool.name).toMatch(
            adminOnly.includes(tool.name)
              ? /^Lists visible \w+\.$|^Requires an administrator\.$/
              : /^Lists visible \w+\.$/,
          );
        }
      }
    }
  });

  it("reads issues_list's description in the order of its parts", () => {
    expect(described("issues_list")).toBe(
      [
        "List issues.",
        "Without `query_id` or a `status_id` filter, only open issues are returned.",
        "Available filters depend on the project modules, enabled core fields, custom fields and the current user's permissions.",
        "Returns one page, {items, total_count, offset, limit, next_offset}. Call again with offset = next_offset until it is null.",
        "Items carry only id, project, tracker, status, assigned_to, subject, updated_on, and what include names.",
        "fields adds any of priority, author, category, fixed_version, parent, description, start_date, due_date, done_ratio, is_private, estimated_hours, total_estimated_hours, spent_hours, total_spent_hours, custom_fields, created_on, closed_on, attachments, relations.",
        "detailed: true returns every field.",
        "A large page may end before limit; follow next_offset.",
        "Docs: https://www.redmine.org/projects/redmine/wiki/Rest_Issues#Listing-issues",
      ].join(" "),
    );
  });

  it("reads a tool's parts in order and keeps its effect and version note before the spec's sentences", () => {
    expect(described("groups_remove_users", "7.0")).toBe(
      "Remove users from group. Needs an admin key. Deletes permanently. Redmine has no undo. Returns {ok: true}. Needs Redmine 7.0 or newer. Docs: https://www.redmine.org/projects/redmine/wiki/Rest_Groups",
    );
  });

  it("keeps every description under 1,000 characters, starting with the title", () => {
    const { tools } = createRedmineTools({ ...CONFIG, version: "7.0" });
    for (const tool of tools.filter((candidate) => generatedNames.has(candidate.name))) {
      expect(tool.description.length, tool.name).toBeLessThan(1000);
      expect(tool.description.startsWith(`${tool.title}.`), tool.name).toBe(true);
    }
  });
});
