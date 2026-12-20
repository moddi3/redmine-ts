import { catalog } from "@redmine-ts/sdk/catalog";
import { describe, expect, it } from "vite-plus/test";
import { catalogTools, toolName } from "../../src/catalog-tools.ts";
import { createRedmineTools } from "../../src/index.ts";

const CONFIG = { baseUrl: "http://redmine.test", auth: { apiKey: "test-key" } };

const described = (name: string, version?: "7.0") =>
  createRedmineTools({ ...CONFIG, version }).tools.find((tool) => tool.name === name)!.description;

function expectInOrder(text: string, parts: Array<string>) {
  const at = parts.map((part) => text.indexOf(part));
  expect(
    at.every((index) => index >= 0) && at.every((index, n) => n === 0 || index > at[n - 1]!),
  ).toBe(true);
  expect(text.startsWith(parts[0]!)).toBe(true);
}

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
    expectInOrder(described("issues_list"), [
      "List issues.",
      "Without `query_id`",
      "Returns one page",
      "fields adds any of",
      "detailed: true",
      "A large page may end before limit",
      "Docs: ",
    ]);
  });

  it("reads a tool's parts in order and keeps its effect and version note before the spec's sentences", () => {
    expectInOrder(described("groups_remove_users", "7.0"), [
      "Remove users from group.",
      "Needs an admin key.",
      "Deletes permanently.",
      "Needs Redmine 7.0 or newer.",
      "Docs: ",
    ]);
  });

  it("keeps every description under 1,000 characters, starting with the title", () => {
    const { tools } = createRedmineTools({ ...CONFIG, version: "7.0" });
    for (const tool of tools.filter((candidate) => generatedNames.has(candidate.name))) {
      expect(tool.description.length, tool.name).toBeLessThan(1000);
      expect(tool.description.startsWith(`${tool.title}.`), tool.name).toBe(true);
    }
  });
});
