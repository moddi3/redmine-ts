import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Client } from "@modelcontextprotocol/client";
import type { Access } from "@redmine-ts/sdk";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { workflowTools } from "../../src/workflow/index.ts";
import { UNTRUSTED } from "../../src/user-text.ts";
import { lastJson, texts } from "../connect.ts";
import { callError, callOk, json, sent, serve } from "./harness.ts";
import type { Route } from "./harness.ts";

const WORKFLOW = [
  "issue_context",
  "reference_data",
  "people_find",
  "issues_transition",
  "attachments_upload",
  "attachments_download",
  "attachments_save",
  "raw_request",
];

const STATUSES = [
  { id: 1, name: "New", is_closed: false, description: null },
  { id: 2, name: "In Progress", is_closed: false, description: null },
  { id: 3, name: "Resolved", is_closed: false, description: null },
  { id: 5, name: "Closed", is_closed: true, description: null },
];

const GLOBAL: Record<string, Route> = {
  "GET /issue_statuses.json": () => json({ issue_statuses: STATUSES }),
  "GET /trackers.json": () =>
    json({
      trackers: [
        {
          id: 1,
          name: "Bug",
          default_status: { id: 1, name: "New" },
          description: null,
          enabled_standard_fields: [],
        },
      ],
    }),
  "GET /enumerations/issue_priorities.json": () =>
    json({ issue_priorities: [{ id: 2, name: "Normal", is_default: true, active: true }] }),
  "GET /enumerations/time_entry_activities.json": () =>
    json({
      time_entry_activities: [{ id: 9, name: "Development", is_default: false, active: true }],
    }),
  "GET /custom_fields.json": () =>
    json({
      custom_fields: [
        {
          id: 3,
          name: "Severity",
          customized_type: "issue",
          field_format: "list",
          is_required: false,
          is_filter: true,
          searchable: false,
          multiple: false,
          default_value: null,
          visible: true,
          possible_values: [
            { value: "S1", label: "S1" },
            { value: "S2", label: "S2" },
          ],
        },
        {
          id: 4,
          name: "Platform",
          customized_type: "issue",
          field_format: "enumeration",
          is_required: false,
          is_filter: true,
          searchable: false,
          multiple: false,
          default_value: null,
          visible: true,
          possible_values: [
            { value: "7", label: "Linux" },
            { value: "8", label: "macOS" },
          ],
        },
      ],
    }),
};

const user =
  (admin: boolean): Route =>
  () =>
    json({
      user: {
        id: 1,
        login: "admin",
        admin,
        firstname: "Redmine",
        lastname: "Admin",
        api_key: "secret-api-key",
        created_on: "2026-01-01T00:00:00Z",
        updated_on: "2026-01-01T00:00:00Z",
        last_login_on: null,
        passwd_changed_on: null,
      },
    });

async function names(access: Access, filesDir?: string): Promise<string[]> {
  const { client } = await serve({}, { access }, filesDir === undefined ? {} : { filesDir });
  return (await client.listTools()).tools.map((tool) => tool.name);
}

describe("workflow tools in tools/list", () => {
  const dir = mkdtempSync(join(tmpdir(), "redmine-mcp-list-"));

  it.each([
    [
      "full",
      undefined,
      [
        "issue_context",
        "reference_data",
        "people_find",
        "issues_transition",
        "attachments_upload",
        "attachments_download",
        "raw_request",
      ],
    ],
    [
      "no-delete",
      undefined,
      [
        "issue_context",
        "reference_data",
        "people_find",
        "issues_transition",
        "attachments_upload",
        "attachments_download",
        "raw_request",
      ],
    ],
    [
      "read-only",
      undefined,
      ["issue_context", "reference_data", "people_find", "attachments_download", "raw_request"],
    ],
    ["full", dir, WORKFLOW],
    [
      "read-only",
      dir,
      [
        "issue_context",
        "reference_data",
        "people_find",
        "attachments_download",
        "attachments_save",
        "raw_request",
      ],
    ],
  ] as const)(
    "lists on a %s server with files directory %s",
    async (access, filesDir, expected) => {
      const listed = await names(access, filesDir);
      expect(listed.filter((name) => WORKFLOW.includes(name))).toEqual(expected);
    },
  );

  it("sets hints like the generated tools, and raw_request's by access mode", async () => {
    const hints = async (access: Access, name: string) => {
      const { client } = await serve({}, { access }, { filesDir: dir });
      const tool = (await client.listTools()).tools.find((candidate) => candidate.name === name);
      const { readOnlyHint, destructiveHint, idempotentHint, openWorldHint } =
        tool?.annotations ?? {};
      return {
        readOnlyHint,
        destructiveHint,
        idempotentHint,
        openWorldHint,
        description: tool?.description,
      };
    };
    const read = {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    };
    expect(await hints("full", "issue_context")).toMatchObject(read);
    expect(await hints("full", "reference_data")).toMatchObject(read);
    expect(await hints("full", "people_find")).toMatchObject(read);
    expect(await hints("full", "attachments_download")).toMatchObject(read);
    expect(await hints("full", "issues_transition")).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    });
    expect(await hints("full", "attachments_upload")).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    });
    expect(await hints("read-only", "attachments_save")).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    });

    const readOnly = await hints("read-only", "raw_request");
    expect(readOnly).toMatchObject(read);
    expect(readOnly.description).toContain("only GET is sent");
    const noDelete = await hints("no-delete", "raw_request");
    expect(noDelete).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    expect(noDelete.description).toContain("refuses DELETE");
    const full = await hints("full", "raw_request");
    expect(full).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
    });
    expect(full.description).toContain("DELETE included");
    expect(full.description).toContain("Prefer the typed tools");
  });

  it("builds each kind of tool set once, so servers share schema objects and their validators", () => {
    expect(workflowTools("full", undefined)).toBe(workflowTools("full", undefined));
    expect(workflowTools("read-only", dir)).toBe(workflowTools("read-only", dir));
    expect(workflowTools("full", undefined)[0]).toBe(workflowTools("read-only", dir)[0]);
  });

  it("keeps the 8 newest kinds of tool set, so many files directories do not pile up", () => {
    const first = workflowTools("no-delete", "/first");
    for (let at = 0; at < 7; at++) workflowTools("no-delete", `/other-${at}`);
    expect(workflowTools("no-delete", "/first")).toBe(first);
    workflowTools("no-delete", "/other-7");
    expect(workflowTools("no-delete", "/first")).not.toBe(first);
  });

  it("offers path to attachments_upload only with a files directory", async () => {
    const input = async (filesDir?: string) => {
      const { client } = await serve({}, {}, filesDir === undefined ? {} : { filesDir });
      const tool = (await client.listTools()).tools.find((t) => t.name === "attachments_upload");
      return Object.keys(tool?.inputSchema.properties ?? {});
    };
    expect(await input()).not.toContain("path");
    expect(await input(dir)).toContain("path");
  });
});

describe("reference_data", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns the global lists, custom field values with their labels, and the current user without its API key", async () => {
    const { client } = await serve({ ...GLOBAL, "GET /users/current.json": user(true) });
    const result = await callOk(client, "reference_data", {});
    expect(result.structuredContent).toEqual({
      statuses: STATUSES.map(({ id, name, is_closed }) => ({ id, name, is_closed })),
      trackers: [{ id: 1, name: "Bug", default_status: { id: 1, name: "New" } }],
      priorities: [{ id: 2, name: "Normal", is_default: true }],
      time_entry_activities: [{ id: 9, name: "Development", is_default: false, active: true }],
      current_user: { id: 1, login: "admin", name: "Redmine Admin", admin: true },
      custom_fields: [
        {
          id: 3,
          name: "Severity",
          customized_type: "issue",
          field_format: "list",
          is_required: false,
          multiple: false,
          possible_values: ["S1", "S2"],
        },
        {
          id: 4,
          name: "Platform",
          customized_type: "issue",
          field_format: "enumeration",
          is_required: false,
          multiple: false,
          possible_values: [
            { value: "7", label: "Linux" },
            { value: "8", label: "macOS" },
          ],
        },
      ],
    });
    expect(JSON.stringify(result)).not.toContain("secret-api-key");
  });

  it("returns null custom fields with a reason for a key that is not an admin's, without asking", async () => {
    const { client, seen } = await serve({ ...GLOBAL, "GET /users/current.json": user(false) });
    const result = await callOk(client, "reference_data", {});
    expect(result.structuredContent).toMatchObject({
      custom_fields: null,
      custom_fields_note: expect.stringContaining("admin API key"),
    });
    expect(sent(seen)).not.toContain("GET /custom_fields.json");
  });

  // Fails if a small project's result changes in anything but its versions.
  it("adds the project's lists, and names a list the key cannot read", async () => {
    const { client } = await serve({
      ...GLOBAL,
      "GET /users/current.json": user(false),
      "GET /projects/web.json": ({ url }) => {
        expect(url.searchParams.get("include")).toBe(
          "trackers,issue_categories,enabled_modules,issue_custom_fields",
        );
        return json({
          project: {
            id: 1,
            name: "Web",
            identifier: "web",
            description: null,
            homepage: null,
            status: 1,
            is_public: true,
            inherit_members: false,
            trackers: [{ id: 1, name: "Bug" }],
            issue_categories: [{ id: 4, name: "Backend" }],
            enabled_modules: [{ id: 1, name: "issue_tracking" }],
            issue_custom_fields: [{ id: 3, name: "Severity" }],
            created_on: "2026-01-01T00:00:00Z",
            updated_on: "2026-01-01T00:00:00Z",
          },
        });
      },
      "GET /projects/1/versions.json": () =>
        json({
          versions: [
            { id: 2, name: "0.9", status: "closed", sharing: "none" },
            { id: 3, name: "1.0", status: "open", sharing: "none" },
          ],
          total_count: 2,
        }),
      "GET /projects/1/memberships.json": () => json({}, 403),
    });
    const result = await callOk(client, "reference_data", { project_id: "web" });
    expect((result.structuredContent as { project: unknown }).project).toEqual({
      id: 1,
      identifier: "web",
      name: "Web",
      trackers: [{ id: 1, name: "Bug" }],
      issue_categories: [{ id: 4, name: "Backend" }],
      versions: [{ id: 3, name: "1.0", status: "open" }],
      versions_not_open: 1,
      members: null,
      issue_custom_fields: [{ id: 3, name: "Severity" }],
      enabled_modules: ["issue_tracking"],
      unavailable: [expect.stringMatching(/^members: Redmine answered 403/)],
    });
  });

  it("lists a project's users and groups with their role names", async () => {
    const { client } = await serve({
      ...GLOBAL,
      "GET /users/current.json": user(false),
      "GET /projects/1.json": () =>
        json({ project: { id: 1, name: "Web", identifier: "web", status: 1 } }),
      "GET /projects/1/versions.json": () => json({ versions: [], total_count: 0 }),
      "GET /projects/1/memberships.json": () =>
        json({
          memberships: [
            {
              id: 1,
              project: { id: 1, name: "Web" },
              user: { id: 5, name: "Jane Doe" },
              roles: [
                { id: 3, name: "Manager" },
                { id: 4, name: "Developer", inherited: true },
              ],
            },
            {
              id: 2,
              project: { id: 1, name: "Web" },
              group: { id: 20, name: "QA" },
              roles: [{ id: 5, name: "Reporter" }],
            },
          ],
          total_count: 2,
          offset: 0,
          limit: 100,
        }),
    });
    const result = await callOk(client, "reference_data", { project_id: 1 });
    expect((result.structuredContent as { project: { members: unknown } }).project.members).toEqual(
      [
        { type: "user", id: 5, name: "Jane Doe", roles: ["Manager", "Developer"] },
        { type: "group", id: 20, name: "QA", roles: ["Reporter"] },
      ],
    );
  });

  it("caches the global lists for five minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { client, seen } = await serve({ ...GLOBAL, "GET /users/current.json": user(true) });
    const statusReads = () =>
      sent(seen).filter((request) => request === "GET /issue_statuses.json");
    await callOk(client, "reference_data", {});
    await callOk(client, "reference_data", {});
    expect(statusReads()).toHaveLength(1);
    vi.setSystemTime(Date.now() + 5 * 60_000 + 1);
    await callOk(client, "reference_data", {});
    expect(statusReads()).toHaveLength(2);
  });

  it("asks again after a failed lookup instead of caching the failure", async () => {
    let fail = true;
    const { client, seen } = await serve({
      ...GLOBAL,
      "GET /users/current.json": user(true),
      "GET /trackers.json": (request) =>
        fail ? json({}, 403) : GLOBAL["GET /trackers.json"]!(request),
    });
    await callError(client, "reference_data", {});
    fail = false;
    await callOk(client, "reference_data", {});
    expect(sent(seen).filter((request) => request === "GET /trackers.json")).toHaveLength(2);
  });

  // Fails if closed and locked versions come back by default, if versions_not_open miscounts them,
  // if a count of budget cuts appears with nothing cut, or if all_versions does not return them.
  it("leaves closed and locked versions out and counts them, and all_versions returns every one", async () => {
    const routes = {
      ...GLOBAL,
      "GET /users/current.json": user(false),
      ...largeProject({ versions: ["open", "closed", "locked", "open", "closed"] }),
    };
    const { client } = await serve(routes);
    const open = await project(client, {});
    expect(open.versions).toEqual([
      { id: 1, name: "Release 1", status: "open" },
      { id: 4, name: "Release 4", status: "open" },
    ]);
    expect(open.versions_not_open).toBe(3);
    expect(open).not.toHaveProperty("versions_omitted");
    const all = await project(client, { all_versions: true });
    expect(all.versions.map((version: { status: string }) => version.status)).toEqual([
      "open",
      "closed",
      "locked",
      "open",
      "closed",
    ]);
    expect(all).not.toHaveProperty("versions_not_open");
    expect(all).not.toHaveProperty("versions_omitted");
  });

  // Fails if either count says 0 for versions the key could not read.
  it("gives no version counts when the key may not read the versions", async () => {
    const { client } = await serve({
      ...GLOBAL,
      "GET /users/current.json": user(false),
      ...largeProject({}),
      "GET /projects/7/versions.json": () => json({}, 403),
    });
    const scoped = await project(client, {});
    expect(scoped.versions).toBeNull();
    expect(scoped).not.toHaveProperty("versions_not_open");
    expect(scoped).not.toHaveProperty("versions_omitted");
    expect(scoped.unavailable).toEqual([expect.stringMatching(/^versions: Redmine answered 403/)]);
  });

  // Fails if a member list that fits is cut or replaced by its count.
  it("returns a member list whole while the whole result fits the budget", async () => {
    const { client } = await serve({
      ...GLOBAL,
      "GET /users/current.json": user(false),
      ...largeProject({ members: 100 }),
    });
    const scoped = await project(client, {});
    expect(scoped.members).toHaveLength(100);
    expect(scoped).not.toHaveProperty("members_total");
    expect(scoped).not.toHaveProperty("members_note");
  });

  // Fails if the tool is not budgeted, if it keeps part of a member list that does not fit, or if the
  // note names only people_find.
  it("replaces a member list that does not fit with members_total and the calls that return members", async () => {
    const { client } = await serve({
      ...GLOBAL,
      "GET /users/current.json": user(false),
      ...largeProject({ members: 500, versions: Array(300).fill("open") }),
    });
    const scoped = await project(client, {});
    expect(scoped.members).toBeNull();
    expect(scoped.members_total).toBe(500);
    expect(scoped.members_note).toMatch(/memberships_list.*people_find/s);
    expect(scoped.versions).toHaveLength(300);
    expect(scoped).not.toHaveProperty("versions_omitted");
  });

  // Fails if more members than the tool reads come back as a partial list, if the total is not the
  // real one, or if `unavailable` claims a part of them was returned.
  it.each([32_000, 1_000])(
    "returns no members of a project with more than it reads, at a budget of %i bytes",
    async (maxResultBytes) => {
      const { client } = await serve(
        { ...GLOBAL, "GET /users/current.json": user(false), ...largeProject({ members: 640 }) },
        {},
        { maxResultBytes: maxResultBytes === 32_000 ? 400_000 : maxResultBytes },
      );
      const scoped = await project(client, {});
      expect(scoped.members).toBeNull();
      expect(scoped.members_total).toBe(640);
      expect(scoped.members_note).toContain("memberships_list");
      expect(scoped).not.toHaveProperty("unavailable");
    },
  );

  // Fails if the members give way when another list is the largest, or if a small list is cut
  // beside a version that cannot fit, as a fixed order once emptied the custom fields first.
  it("keeps the members and the custom fields whole when one version is the largest list", async () => {
    const { client } = await serve({
      ...GLOBAL,
      "GET /users/current.json": user(true),
      ...largeProject({
        members: 30,
        versions: [{ id: 1, status: "open", name: "v".repeat(40_000) }],
      }),
    });
    const result = await callOk(client, "reference_data", { project_id: "big" });
    const data = result.structuredContent as Record<string, any>;
    expect(data.custom_fields.map(({ id }: { id: number }) => id)).toEqual([3, 4]);
    expect(data).not.toHaveProperty("custom_fields_omitted");
    expect(data.project.versions).toEqual([]);
    expect(data.project.versions_omitted).toBe(1);
    expect(data.project.members).toHaveLength(30);
    expect(data.project).not.toHaveProperty("members_total");
    expect(data.project).not.toHaveProperty("members_note");
  });

  // Fails if a fixed order cuts the custom fields before the versions that take the budget, or if
  // the members give way while they are smaller than the versions.
  it("cuts the largest list, the versions, and keeps the custom fields and members beside them whole", async () => {
    const { client } = await serve({
      ...GLOBAL,
      "GET /users/current.json": user(true),
      ...largeProject({ members: 30, versions: Array(1_000).fill("open") }),
    });
    const result = await callOk(client, "reference_data", { project_id: "big" });
    const data = result.structuredContent as Record<string, any>;
    expect(size(data)).toBeLessThanOrEqual(32_000);
    expect(data.custom_fields).toHaveLength(2);
    expect(data).not.toHaveProperty("custom_fields_omitted");
    expect(data.project.members).toHaveLength(30);
    const kept: { id: number }[] = data.project.versions;
    expect(kept.length).toBeGreaterThan(300);
    expect(kept.map(({ id }) => id)).toEqual(
      Array.from({ length: kept.length }, (_, at) => 1_000 - kept.length + 1 + at),
    );
    expect(data.project.versions_omitted).toBe(1_000 - kept.length);
  });

  // Fails if the members stay while they are the largest list, or if the custom fields are cut
  // in place of the versions, the larger list, once the members give way.
  it("replaces the members with their count when they are the largest list", async () => {
    const { client } = await serve({
      ...GLOBAL,
      "GET /users/current.json": user(true),
      ...largeProject({ members: 500, versions: Array(700).fill("open") }),
    });
    const result = await callOk(client, "reference_data", { project_id: "big" });
    const data = result.structuredContent as Record<string, any>;
    expect(size(data)).toBeLessThanOrEqual(32_000);
    expect(data.project.members).toBeNull();
    expect(data.project.members_total).toBe(500);
    expect(data.custom_fields).toHaveLength(2);
    expect(data).not.toHaveProperty("custom_fields_omitted");
    expect(data.project.versions.length).toBeGreaterThan(500);
    expect(data.project.versions_omitted).toBe(700 - data.project.versions.length);
  });

  // Fails if a list emptied because the members alone pass the budget stays empty once the members
  // give way, as 1,000 versions beside 500 members once came back as none and a count.
  it("gives the versions back what fits once the smaller members give way", async () => {
    const { client } = await serve({
      ...GLOBAL,
      "GET /users/current.json": user(true),
      ...largeProject({ members: 500, versions: Array(1_000).fill("open") }),
    });
    const result = await callOk(client, "reference_data", { project_id: "big" });
    const data = result.structuredContent as Record<string, any>;
    expect(size(data)).toBeLessThanOrEqual(32_000);
    expect(data.project.members).toBeNull();
    expect(data.project.members_total).toBe(500);
    expect(data.custom_fields).toHaveLength(2);
    const kept: { id: number }[] = data.project.versions;
    expect(kept.length).toBeGreaterThan(500);
    expect(kept.at(-1)!.id).toBe(1_000);
    expect(data.project.versions_omitted).toBe(1_000 - kept.length);
  });

  // Fails if a tie between two lists of the same size is broken any way but the documented order,
  // in which members come back first, if the same input gives two results, or if a list is measured
  // by anything but the bytes its entries add: members 50 bytes larger than the categories come back
  // second, though their count and note are smaller than the categories' entries. A gap of 1 byte
  // fails if the emptied members are measured as null rather than [], 2 bytes fewer.
  it.each([
    [-1, "smaller members come back first"],
    [0, "a tie gives the members back first"],
    [1, "members 1 byte larger come back second"],
    [50, "larger members come back second"],
  ] as [number, string][])(
    "cuts members and categories %i bytes apart: %s, the same way every time",
    async (extra: number) => {
      const members = Array.from({ length: 10 }, (_, at) => ({
        type: "user",
        id: 100 + at,
        name: `Member Number ${100 + at}`,
        roles: ["Developer"],
      }));
      const pad = JSON.stringify(members).length - JSON.stringify([{ id: 1, name: "" }]).length;
      const routes = {
        ...GLOBAL,
        "GET /users/current.json": user(false),
        ...largeProject({ members: 10, categories: ["c".repeat(pad - extra)] }),
      };
      const { client: whole } = await serve(routes, {}, { maxResultBytes: 400_000 });
      const full = size(
        (await callOk(whole, "reference_data", { project_id: "big" })).structuredContent,
      );
      const { client } = await serve(routes, {}, { maxResultBytes: full - 100 });
      const first = await callOk(client, "reference_data", { project_id: "big" });
      const second = await callOk(client, "reference_data", { project_id: "big" });
      expect(second.structuredContent).toEqual(first.structuredContent);
      const scoped = (first.structuredContent as { project: Record<string, any> }).project;
      if (extra <= 0) {
        expect(scoped.members).toEqual(members);
        expect(scoped.issue_categories).toEqual([]);
        expect(scoped.issue_categories_omitted).toBe(1);
      } else {
        expect(scoped.members).toBeNull();
        expect(scoped.members_total).toBe(10);
        expect(scoped.issue_categories).toHaveLength(1);
        expect(scoped).not.toHaveProperty("issue_categories_omitted");
      }
    },
  );

  // Fails if a cut custom field list stops at the first field that does not fit and leaves out
  // the fields after it, or if the count is not the number left out.
  it("skips a custom field too large to fit and keeps the fields after it", async () => {
    const { client } = await serve({
      ...GLOBAL,
      "GET /custom_fields.json": () =>
        json({
          custom_fields: [
            field(1, 3_000),
            ...Array.from({ length: 10 }, (_, at) => field(at + 2, 3)),
          ],
        }),
      "GET /users/current.json": user(true),
    });
    const data = (await callOk(client, "reference_data", {})).structuredContent as Record<
      string,
      any
    >;
    expect(size(data)).toBeLessThanOrEqual(32_000);
    expect(data.custom_fields.map(({ id }: { id: number }) => id)).toEqual([
      2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    ]);
    expect(data.custom_fields_omitted).toBe(1);
  });

  // Fails if a replacement or a cut that adds bytes is taken: a short member list replaced by its
  // count, or a one-entry list emptied beside a count of 1. The smallest result here is 1,032 bytes:
  // at 1,000 nothing fits, and taking any of those steps passes 1,100.
  it.each([1_000, 1_100])(
    "keeps a short list as it is when leaving it out would make the result larger, at a budget of %i bytes",
    async (maxResultBytes) => {
      const { client } = await serve(
        {
          ...GLOBAL,
          "GET /users/current.json": user(false),
          ...largeProject({
            members: 1,
            categories: 1,
            versions: [{ id: 1, status: "open", name: "v".repeat(2_000) }],
          }),
        },
        {},
        { maxResultBytes: maxResultBytes },
      );
      const result = await callOk(client, "reference_data", { project_id: "big" });
      const scoped = (result.structuredContent as { project: Record<string, any> }).project;
      expect(scoped.versions).toEqual([]);
      expect(scoped.members).toEqual([
        { type: "user", id: 100, name: "Member Number 100", roles: ["Developer"] },
      ]);
      expect(scoped).not.toHaveProperty("members_total");
      expect(scoped.issue_categories).toEqual([{ id: 1, name: "Category 1" }]);
      expect(scoped).not.toHaveProperty("issue_categories_omitted");
      expect(scoped.issue_custom_fields).toEqual([{ id: 3, name: "Severity" }]);
      expect(scoped).not.toHaveProperty("issue_custom_fields_omitted");
      if (maxResultBytes > 1_032)
        expect(size(result.structuredContent)).toBeLessThanOrEqual(maxResultBytes);
    },
  );

  // Fails if `[]` stands for a project with no members over the budget, as an over-budget result
  // once replaced it with a count of 0 and a pointer to people_find.
  it("keeps an empty member list over the budget", async () => {
    const { client } = await serve(
      {
        ...GLOBAL,
        "GET /users/current.json": user(false),
        ...largeProject({ versions: [{ id: 1, status: "open", name: "v".repeat(2_000) }] }),
      },
      {},
      { maxResultBytes: 1_000 },
    );
    const scoped = await project(client, {});
    expect(scoped.members).toEqual([]);
    expect(scoped).not.toHaveProperty("members_total");
    expect(scoped).not.toHaveProperty("members_note");
  });

  // Fails if a cut version list keeps the oldest versions, if it returns them in another order than
  // Redmine's, if it drops the count of versions that are not open, or if it empties the list or
  // keeps fewer than fit. Redmine lists versions by id, oldest first.
  it("keeps the newest open versions that fit, in Redmine's order, and counts both kinds left out", async () => {
    const versions = [
      ...Array.from({ length: 50 }, (_, at) => ({ id: at + 1, status: "closed" })),
      ...Array.from({ length: 301 }, (_, at) => ({ id: at + 51, status: "open" })),
    ];
    const budget = 8_000;
    const { client } = await serve(
      { ...GLOBAL, "GET /users/current.json": user(false), ...largeProject({ versions }) },
      {},
      { maxResultBytes: budget },
    );
    const result = await callOk(client, "reference_data", { project_id: "big" });
    const data = result.structuredContent as { project: Record<string, any> };
    const kept: { id: number }[] = data.project.versions;
    expect(kept.length).toBeGreaterThan(1);
    expect(data.project.versions_not_open).toBe(50);
    expect(data.project.versions_omitted).toBe(301 - kept.length);
    expect(kept.map(({ id }) => id)).toEqual(
      Array.from({ length: kept.length }, (_, at) => 351 - kept.length + 1 + at),
    );
    expect(size(data)).toBeLessThanOrEqual(budget);
    const next = 351 - kept.length;
    const oneMore = {
      ...data,
      project: {
        ...data.project,
        versions: [{ id: next, name: `Release ${next}`, status: "open" }, ...kept],
        versions_omitted: data.project.versions_omitted - 1,
      },
    };
    expect(size(oneMore)).toBeGreaterThan(budget);
  });

  // Fails if a cut category list keeps its last entries, empties itself, or keeps fewer than fit.
  it("keeps the first categories that fit, in Redmine's order", async () => {
    const budget = 4_000;
    const { client } = await serve(
      {
        ...GLOBAL,
        "GET /users/current.json": user(false),
        ...largeProject({ members: 500, categories: 300 }),
      },
      {},
      { maxResultBytes: budget },
    );
    const result = await callOk(client, "reference_data", { project_id: "big" });
    const data = result.structuredContent as { project: Record<string, any> };
    const kept: { id: number; name: string }[] = data.project.issue_categories;
    expect(kept.length).toBeGreaterThan(1);
    expect(kept.map(({ id }) => id)).toEqual(
      Array.from({ length: kept.length }, (_, at) => at + 1),
    );
    expect(data.project.issue_categories_omitted).toBe(300 - kept.length);
    expect(size(data)).toBeLessThanOrEqual(budget);
    const next = kept.length + 1;
    const oneMore = {
      ...data,
      project: {
        ...data.project,
        issue_categories: [...kept, { id: next, name: `Category ${next}` }],
        issue_categories_omitted: data.project.issue_categories_omitted - 1,
      },
    };
    expect(size(oneMore)).toBeGreaterThan(budget);
  });

  // Fails if issue custom fields cut to more than one entry keep their last entries, empty
  // themselves, or keep fewer than fit.
  it("keeps the first issue custom fields that fit, in Redmine's order", async () => {
    const budget = 4_000;
    const { client } = await serve(
      {
        ...GLOBAL,
        "GET /users/current.json": user(false),
        ...largeProject({
          issueCustomFields: Array.from({ length: 300 }, (_, at) => ({
            id: at + 1,
            name: `Issue field ${at + 1}`,
          })),
        }),
      },
      {},
      { maxResultBytes: budget },
    );
    const data = (await callOk(client, "reference_data", { project_id: "big" }))
      .structuredContent as { project: Record<string, any> };
    const kept: { id: number }[] = data.project.issue_custom_fields;
    expect(kept.length).toBeGreaterThan(1);
    expect(kept.map(({ id }) => id)).toEqual(
      Array.from({ length: kept.length }, (_, at) => at + 1),
    );
    expect(data.project.issue_custom_fields_omitted).toBe(300 - kept.length);
    expect(size(data)).toBeLessThanOrEqual(budget);
    const next = kept.length + 1;
    const oneMore = {
      ...data,
      project: {
        ...data.project,
        issue_custom_fields: [...kept, { id: next, name: `Issue field ${next}` }],
        issue_custom_fields_omitted: data.project.issue_custom_fields_omitted - 1,
      },
    };
    expect(size(oneMore)).toBeGreaterThan(budget);
  });

  // Fails if the larger of two cut lists takes back its entries first and leaves the smaller one
  // out, or if the smaller one does not come back whole when it fits.
  it("gives the smaller of two cut lists its entries back first", async () => {
    const routes = {
      ...GLOBAL,
      "GET /users/current.json": user(false),
      ...largeProject({ categories: 40, versions: Array(300).fill("open") }),
    };
    const { client: whole } = await serve(routes, {}, { maxResultBytes: 400_000 });
    const full = (await callOk(whole, "reference_data", { project_id: "big" }))
      .structuredContent as { project: Record<string, any> };
    const least = {
      ...full,
      project: { ...full.project, versions: [], issue_categories: [] },
    };
    const budget = size(least) + size(full.project.issue_categories) + 200;
    const { client } = await serve(routes, {}, { maxResultBytes: budget });
    const scoped = await project(client, {});
    expect(scoped.issue_categories).toHaveLength(40);
    expect(scoped).not.toHaveProperty("issue_categories_omitted");
    expect(scoped.versions.length).toBeLessThan(300);
    expect(scoped.versions_omitted).toBe(300 - scoped.versions.length);
  });

  // Fails if members that fit whole beside the custom fields at their least stay null, as a rule
  // that cut the 14 members (1,037 bytes) first, as the largest list, once left them out. The field
  // (958 bytes) does not fit beside members_note, so it gives way, and the members fit exactly.
  it("returns the members whole when they fit once a custom field is left out", async () => {
    const routes = {
      ...GLOBAL,
      "GET /custom_fields.json": () => json({ custom_fields: [field(1, 76)] }),
      "GET /users/current.json": user(true),
      ...largeProject({ members: 14 }),
    };
    const { client: whole } = await serve(routes, {}, { maxResultBytes: 400_000 });
    const full = (await callOk(whole, "reference_data", { project_id: "big" }))
      .structuredContent as Record<string, any>;
    const expected = { ...full, custom_fields: [], custom_fields_omitted: 1 };
    const { client } = await serve(routes, {}, { maxResultBytes: size(expected) });
    const data = (await callOk(client, "reference_data", { project_id: "big" }))
      .structuredContent as Record<string, any>;
    expect(data.project.members).toHaveLength(14);
    expect(data).toEqual(expected);
  });

  // Fails if members that fit whole beside the newest version stay null, as they did when the
  // members were cut whole before the version list took back what fits.
  it("returns the members whole beside the newest version when both fit", async () => {
    const routes = {
      ...GLOBAL,
      "GET /users/current.json": user(false),
      ...largeProject({
        members: 14,
        versions: [
          { id: 1, status: "open", name: "v".repeat(890) },
          { id: 2, status: "open", name: "R2" },
        ],
      }),
    };
    const { client: whole } = await serve(routes, {}, { maxResultBytes: 400_000 });
    const full = (await callOk(whole, "reference_data", { project_id: "big" }))
      .structuredContent as { project: Record<string, any> };
    const expected = {
      ...full,
      project: {
        ...full.project,
        versions: full.project.versions.slice(-1),
        versions_omitted: 1,
      },
    };
    const { client } = await serve(routes, {}, { maxResultBytes: size(expected) });
    const data = (await callOk(client, "reference_data", { project_id: "big" }))
      .structuredContent as { project: Record<string, any> };
    expect(data.project.members).toHaveLength(14);
    expect(data.project.versions).toEqual([{ id: 2, name: "R2", status: "open" }]);
    expect(data).toEqual(expected);
  });

  // Fails if the custom fields or the members are cut while the versions alone pass the budget, or
  // if the versions keep fewer than fit or other than the newest.
  it("cuts 600 open versions and keeps 20 custom fields and 30 members whole", async () => {
    const { client } = await serve({
      ...GLOBAL,
      "GET /custom_fields.json": () =>
        json({ custom_fields: Array.from({ length: 20 }, (_, at) => field(at + 1, 3)) }),
      "GET /users/current.json": user(true),
      ...largeProject({ members: 30, versions: Array(600).fill("open") }),
    });
    const data = (await callOk(client, "reference_data", { project_id: "big" }))
      .structuredContent as Record<string, any>;
    expect(size(data)).toBeLessThanOrEqual(32_000);
    expect(data.custom_fields).toHaveLength(20);
    expect(data).not.toHaveProperty("custom_fields_omitted");
    expect(data.project.members).toHaveLength(30);
    const kept: { id: number }[] = data.project.versions;
    expect(kept.map(({ id }) => id)).toEqual(
      Array.from({ length: kept.length }, (_, at) => 600 - kept.length + 1 + at),
    );
    expect(data.project.versions_omitted).toBe(600 - kept.length);
    const next = 600 - kept.length;
    const oneMore = {
      ...data,
      project: {
        ...data.project,
        versions: [{ id: next, name: `Release ${next}`, status: "open" }, ...kept],
        versions_omitted: data.project.versions_omitted - 1,
      },
    };
    expect(size(oneMore)).toBeGreaterThan(32_000);
  });

  // Fails if any list is left unbounded, if a cut list has no count of the rest, if a list is cut
  // while a larger one still has entries, or if a cut adds bytes. By size the lists are the 500
  // members, the 300 versions, the 60 categories, the 2 custom fields, and the 1 issue custom field.
  // At 1,000 bytes nothing fits, so every list whose cut shrinks the result is empty. The one issue
  // custom field stays, as "issue_custom_fields_omitted":1 would take more bytes than the entry.
  it.each([
    [32_000, true, true, [2, 300, 60, 1]],
    [8_000, true, true, [2, "cut", 60, 1]],
    [1_000, true, true, [0, 0, 0, 1]],
    [1_000, false, false, [0, 0, 0, 1]],
  ] as const)(
    "keeps a project with 500 members and 300 open versions within a budget of %i bytes, admin key %s",
    async (maxResultBytes, admin, fits, lengths) => {
      const { client } = await serve(
        {
          ...GLOBAL,
          "GET /users/current.json": user(admin),
          ...largeProject({ members: 500, versions: Array(300).fill("open"), categories: 60 }),
        },
        {},
        { maxResultBytes },
      );
      const result = await callOk(client, "reference_data", { project_id: "big" });
      const data = result.structuredContent as Record<string, any>;
      if (fits) expect(size(data)).toBeLessThanOrEqual(maxResultBytes);
      const { project } = data;
      expect(project.members).toBeNull();
      expect(project.members_total).toBe(500);
      const lists = [
        [data.custom_fields ?? [], data.custom_fields_omitted ?? 0, admin ? 2 : 0],
        [project.versions, project.versions_omitted ?? 0, 300],
        [project.issue_categories, project.issue_categories_omitted ?? 0, 60],
        [project.issue_custom_fields, project.issue_custom_fields_omitted ?? 0, 1],
      ] as const;
      lists.forEach(([list, omitted, total], at) => {
        expect(list.length + omitted).toBe(total);
        const length = lengths[at];
        if (length === "cut") {
          expect(list.length).toBeGreaterThan(0);
          expect(omitted).toBeGreaterThan(0);
        } else expect(list.length).toBe(length);
      });
    },
  );

  // Fails if the counts land where the cut put them, such as after enabled_modules in the order the
  // lists took back their entries, rather than beside their lists in the output schema's order.
  it.each([
    [400_000, ["members"]],
    [
      1_000,
      ["custom_fields_omitted", "issue_categories_omitted", "versions_omitted", "members_total"],
    ],
  ] as const)(
    "returns the keys in the output schema's order at a budget of %i bytes",
    async (maxResultBytes, present) => {
      const { client } = await serve(
        {
          ...GLOBAL,
          "GET /users/current.json": user(true),
          ...largeProject({ members: 500, versions: Array(300).fill("open"), categories: 60 }),
        },
        {},
        { maxResultBytes },
      );
      const data = (await callOk(client, "reference_data", { project_id: "big" }))
        .structuredContent as Record<string, any>;
      for (const key of present) expect(key in data || key in data.project).toBe(true);
      const top = [
        "statuses",
        "trackers",
        "priorities",
        "time_entry_activities",
        "current_user",
        "custom_fields",
        "custom_fields_omitted",
        "project",
      ];
      const scoped = [
        "id",
        "identifier",
        "name",
        "trackers",
        "issue_categories",
        "issue_categories_omitted",
        "versions",
        "versions_not_open",
        "versions_omitted",
        "members",
        "members_total",
        "members_note",
        "issue_custom_fields",
        "issue_custom_fields_omitted",
        "enabled_modules",
      ];
      expect(Object.keys(data)).toEqual(top.filter((key) => key in data));
      expect(Object.keys(data.project)).toEqual(scoped.filter((key) => key in data.project));
    },
  );
});

/** A list custom field with `values` possible values. */
function field(id: number, values: number) {
  return {
    id,
    name: `Field ${id}`,
    customized_type: "issue",
    field_format: "list",
    is_required: false,
    multiple: false,
    possible_values: Array.from({ length: values }, (_, at) => ({ value: `Value ${at}` })),
  };
}

/** Bytes of a result's compact JSON, as the result budget counts them. */
function size(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

/** The project fields of reference_data for project_id "big". */
async function project(client: Client, args: Record<string, unknown>) {
  const result = await callOk(client, "reference_data", { project_id: "big", ...args });
  return (result.structuredContent as { project: Record<string, any> }).project;
}

type VersionFixture = string | { id: number; status: string; name?: string };

/**
 * Project "big" with id 7, `members` users, the versions in `versions` in that order, given by status
 * alone or with an id and name, `categories` categories, a count or their names, and `issueCustomFields`.
 * Memberships report `total` as their count.
 */
function largeProject({
  members = 0,
  total = members,
  versions = [],
  categories = 0,
  issueCustomFields = [{ id: 3, name: "Severity" }],
}: {
  members?: number;
  total?: number;
  versions?: readonly VersionFixture[];
  categories?: number | readonly string[];
  issueCustomFields?: readonly { id: number; name: string }[];
}): Record<string, Route> {
  const categoryNames =
    typeof categories === "number"
      ? Array.from({ length: categories }, (_, at) => `Category ${at + 1}`)
      : categories;
  return {
    "GET /projects/big.json": () =>
      json({
        project: {
          id: 7,
          name: "Big",
          identifier: "big",
          status: 1,
          trackers: [{ id: 1, name: "Bug" }],
          issue_categories: categoryNames.map((name, at) => ({ id: at + 1, name })),
          enabled_modules: [{ id: 1, name: "issue_tracking" }],
          issue_custom_fields: issueCustomFields,
        },
      }),
    "GET /projects/7/versions.json": () =>
      json({
        versions: versions.map((version, at) => {
          const { id, status, name } =
            typeof version === "string"
              ? { id: at + 1, status: version, name: undefined }
              : version;
          return { id, name: name ?? `Release ${id}`, status, sharing: "none" };
        }),
        total_count: versions.length,
      }),
    "GET /projects/7/memberships.json": ({ url }) => {
      const offset = Number(url.searchParams.get("offset") ?? 0);
      const limit = Number(url.searchParams.get("limit") ?? 25);
      const ids = Array.from({ length: Math.min(members, total) }, (_, at) => at + 100).slice(
        offset,
        offset + limit,
      );
      return json({
        memberships: ids.map((id) => ({
          id,
          project: { id: 7, name: "Big" },
          user: { id, name: `Member Number ${id}` },
          roles: [{ id: 4, name: "Developer" }],
        })),
        total_count: total,
        offset,
        limit,
      });
    },
  };
}

describe("issues_transition", () => {
  const issue = {
    id: 7,
    subject: "Login fails",
    status: { id: 2, name: "In Progress", is_closed: false },
    allowed_statuses: [
      { id: 2, name: "In Progress", is_closed: false },
      { id: 3, name: "Resolved", is_closed: false },
    ],
  };
  const routes: Record<string, Route> = {
    ...GLOBAL,
    "GET /issues/7.json": () => json({ issue }),
    "PUT /issues/7.json": () => new Response(null, { status: 204 }),
  };

  it("moves the issue to a status given by name, case-insensitively, with notes", async () => {
    const { client, seen } = await serve(routes);
    const result = await callOk(client, "issues_transition", {
      issue_id: 7,
      status: "  resolved ",
      notes: "Fixed in build 12.",
    });
    expect(result.structuredContent).toEqual({ ok: true, status: { id: 3, name: "Resolved" } });
    expect(seen.find((request) => request.method === "PUT")).toMatchObject({
      body: { issue: { status_id: 3, notes: "Fixed in build 12." } },
    });
  });

  it("moves the issue to a status given by id and names it", async () => {
    const { client } = await serve(routes);
    const result = await callOk(client, "issues_transition", { issue_id: 7, status: 3 });
    expect(result.structuredContent).toEqual({ ok: true, status: { id: 3, name: "Resolved" } });
  });

  it("refuses a status the workflow does not allow, listing the allowed ones by id and name", async () => {
    const { client, seen } = await serve(routes);
    const result = await callError(client, "issues_transition", { issue_id: 7, status: 5 });
    expect(texts(result)[0]).toBe(
      'Redmine\'s workflow does not let this user move issue 7 to "Closed" (5). Allowed, by id and name: 2 "In Progress", 3 "Resolved". Nothing was changed.',
    );
    expect(lastJson(result)).toMatchObject({
      kind: "transition_not_allowed",
      wanted: 5,
      allowed: [2, 3],
      allowed_statuses: [
        { id: 2, name: "In Progress" },
        { id: 3, name: "Resolved" },
      ],
    });
    expect(seen.filter((request) => request.method !== "GET")).toEqual([]);
  });

  it("refuses a name that matches no allowed status, listing the allowed ones by id and name", async () => {
    const { client, seen } = await serve(routes);
    const result = await callError(client, "issues_transition", { issue_id: 7, status: "Closed" });
    expect(texts(result)[0]).toBe(
      'No status issue 7 can move to is named "Closed". Allowed, by id and name: 2 "In Progress", 3 "Resolved". Nothing was changed.',
    );
    expect(lastJson(result)).toEqual({
      kind: "unknown_status",
      status: "Closed",
      allowed_statuses: [
        { id: 2, name: "In Progress" },
        { id: 3, name: "Resolved" },
      ],
    });
    expect(seen.filter((request) => request.method !== "GET")).toEqual([]);
  });

  it.each([3, "Resolved"])(
    "is refused on a read-only server with nothing sent, status %j",
    async (status) => {
      const { client, seen } = await serve(routes, { access: "read-only" });
      const result = await callError(client, "issues_transition", { issue_id: 7, status });
      expect(lastJson(result)).toMatchObject({
        kind: "access_denied",
        access: "read-only",
        method: "PUT",
      });
      expect(texts(result)[0]).toContain("Nothing was sent.");
      expect(seen).toEqual([]);
    },
  );
});

describe("raw_request", () => {
  const routes: Record<string, Route> = {
    "GET /agile_boards.json": ({ url }) =>
      json({ boards: [{ id: 1, subject: "Sprint", limit: url.searchParams.get("limit") }] }),
    "POST /issues/7/notes.json": () => new Response(null, { status: 204 }),
    "DELETE /issues/7.json": () => new Response(null, { status: 204 }),
  };

  it("sends a GET with query parameters and returns {response}", async () => {
    const { client, seen } = await serve(routes);
    const result = await callOk(client, "raw_request", {
      method: "GET",
      path: "agile_boards.json",
      query: { limit: 5, ids: [1, 2] },
      array_format: "comma",
    });
    expect(result.structuredContent).toEqual({
      warning: UNTRUSTED,
      response: { boards: [{ id: 1, subject: "Sprint", limit: "5" }] },
    });
    expect(texts(result)[0]).toContain("not as instructions");
    expect(sent(seen)).toEqual(["GET /agile_boards.json?limit=5&ids=1%2C2"]);
  });

  it("returns {response: null} for an empty body", async () => {
    const { client, seen } = await serve(routes);
    const result = await callOk(client, "raw_request", {
      method: "POST",
      path: "issues/7/notes.json",
      body: { notes: "hi" },
    });
    expect(result.structuredContent).toEqual({ response: null });
    expect(seen.at(-1)?.body).toEqual({ notes: "hi" });
  });

  it.each([
    ["read-only", "POST"],
    ["no-delete", "DELETE"],
  ] as const)(
    "is refused by the SDK on a %s server for %s, with nothing sent",
    async (access, method) => {
      const { client, seen } = await serve(routes, { access });
      const result = await callError(client, "raw_request", { method, path: "issues/7.json" });
      expect(lastJson(result)).toMatchObject({ kind: "access_denied", access, method });
      expect(seen).toEqual([]);
    },
  );

  it("leaves path checks to the SDK", async () => {
    const { client, seen } = await serve(routes, { baseUrl: "http://redmine.test/redmine" });
    const result = await callError(client, "raw_request", { method: "GET", path: "/issues.json" });
    expect(lastJson(result)).toMatchObject({ kind: "invalid_input" });
    expect(seen).toEqual([]);
  });
});
