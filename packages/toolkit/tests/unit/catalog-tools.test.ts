import { catalog } from "@redmine-ts/sdk/catalog";
import { describe, expect, it } from "vite-plus/test";
import { ADMIN_ONLY, catalogTools, describeTool, toolName } from "../../src/catalog-tools.ts";
import { createRedmineTools } from "../../src/index.ts";

const CONFIG = { baseUrl: "http://redmine.test", auth: { apiKey: "test-key" } };

describe("tools that need an admin key", () => {
  it("are the catalog's users, groups, custom fields, archive and unarchive operations", () => {
    const ids = new Set(catalog.map((entry) => entry.id));
    expect([...ADMIN_ONLY.keys()].filter((id) => !ids.has(id))).toEqual([]);
    const names = catalog.filter((entry) => ADMIN_ONLY.has(entry.id)).map(toolName);
    expect(names.toSorted()).toEqual([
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
    const generated = new Set(catalogTools.map((tool) => tool.name));
    for (const entry of catalog.filter((candidate) => generated.has(toolName(candidate)))) {
      const tool = tools.find((candidate) => candidate.name === toolName(entry))!;
      for (const sentence of entry.description
        .replaceAll(/\s+/g, " ")
        .split(/(?<=\.) (?=[A-Z`])/)) {
        if (!tool.description.includes(sentence)) {
          expect(sentence, tool.name).toMatch(
            ADMIN_ONLY.get(entry.id) === undefined
              ? /^Lists visible \w+\.$/
              : /^Lists visible \w+\.$|^Requires an administrator\.$/,
          );
        }
      }
    }
  });

  it("reads issues_list's description in the order of its parts", () => {
    const entry = catalog.find((candidate) => candidate.id === "getIssues")!;
    expect(describeTool(entry, undefined)).toBe(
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
    const entry = catalog.find((candidate) => candidate.id === "removeUsersFromGroup")!;
    const head = "Remove users from group. Needs an admin key.";
    const tail =
      "Deletes permanently. Redmine has no undo. Returns {ok: true}. Needs Redmine 7.0 or newer.";
    expect(describeTool(entry, ADMIN_ONLY.get(entry.id))).toBe(
      `${head} ${tail} Docs: https://www.redmine.org/projects/redmine/wiki/Rest_Groups`,
    );
    const sentences = Array.from({ length: 80 }, (_, i) => `S${i} ${"x".repeat(10)}.`);
    const described = describeTool(
      { ...entry, description: sentences.join(" ") },
      ADMIN_ONLY.get(entry.id),
    );
    const before = `${head} `;
    const after = " Deletes permanently. Redmine has no undo. Needs Redmine 7.0 or newer.";
    expect(described.startsWith(before) && described.endsWith(after), described).toBe(true);
    const kept = described.slice(before.length, -after.length).match(/S\d+ x/g)?.length ?? 0;
    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThan(sentences.length);
    expect(described).toBe(`${before}${sentences.slice(0, kept).join(" ")}${after}`);
  });

  it("fits a description under the cap when the title and the admin note alone pass it", () => {
    const entry = catalog.find((candidate) => candidate.id === "getIssues")!;
    const long = describeTool(
      { ...entry, title: "T".repeat(600) },
      { withoutAdminKey: "A".repeat(600) },
    );
    expect(long.length).toBeLessThan(1000);
    expect(long).toMatch(/^T{600}\. /);
  });
});
