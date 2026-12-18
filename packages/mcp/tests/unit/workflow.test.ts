import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Client } from "@modelcontextprotocol/client";
import type { Access } from "@redmine-ts/sdk";
import { afterAll, afterEach, describe, expect, it, vi } from "vite-plus/test";
import { workflowTools } from "../../../toolkit/src/workflow/index.ts";
import { DEFAULT_RESULT_BYTES, MIN_RESULT_BYTES } from "../../../toolkit/src/result-budget.ts";
import { UNTRUSTED } from "../../../toolkit/src/user-text.ts";
import { lastJson, texts } from "../connect.ts";
import type { ToolArgs } from "../connect.ts";
import { callError, callOk, json, sent, serve } from "./harness.ts";
import type { Route, Routes } from "./harness.ts";
import type { ScopedReferenceData } from "../reference-data.ts";

const ROOM_FOR_EVERYTHING = 400_000;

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

const GLOBAL: Routes = {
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

async function names(access: Access, filesDir?: string): Promise<Array<string>> {
  const { client } = await serve({}, { access }, filesDir === undefined ? {} : { filesDir });
  return (await client.listTools()).tools.map((tool) => tool.name);
}

describe("workflow tools in tools/list", () => {
  const dir = mkdtempSync(join(tmpdir(), "redmine-mcp-list-"));
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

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
      idempotentHint: false,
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
    expect(workflowTools("full")).toBe(workflowTools("full"));
    expect(workflowTools("read-only", { dir })).toBe(workflowTools("read-only", { dir }));
    expect(workflowTools("full")[0]).toBe(workflowTools("read-only", { dir })[0]);
  });

  it("keeps the 8 newest kinds of tool set, so many files directories do not pile up", () => {
    const first = workflowTools("no-delete", { dir: "/first" });
    for (let at = 0; at < 7; at++) {
      workflowTools("no-delete", { dir: `/other-${at}` });
    }
    expect(workflowTools("no-delete", { dir: "/first" })).toBe(first);
    workflowTools("no-delete", { dir: "/other-7" });
    expect(workflowTools("no-delete", { dir: "/first" })).not.toBe(first);
  });

  it("offers path to attachments_upload only with a files directory", async () => {
    const input = async (filesDir?: string) => {
      const { client } = await serve({}, {}, filesDir === undefined ? {} : { filesDir });
      const tool = (await client.listTools()).tools.find((t) => t.name === "attachments_upload");
      return tool?.inputSchema;
    };
    expect(await input()).not.toHaveProperty("properties.files.items.properties.path");
    expect(await input(dir)).toHaveProperty("properties.files.items.properties.path");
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
    const result = await callOk<{ project: unknown }>(client, "reference_data", {
      project_id: "web",
    });
    expect(result.structuredContent.project).toEqual({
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
    const result = await callOk<{ project: { members: unknown } }>(client, "reference_data", {
      project_id: 1,
    });
    expect(result.structuredContent.project.members).toEqual([
      { type: "user", id: 5, name: "Jane Doe", roles: ["Manager", "Developer"] },
      { type: "group", id: 20, name: "QA", roles: ["Reporter"] },
    ]);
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
    expect(all.versions!.map((version: { status: string }) => version.status)).toEqual([
      "open",
      "closed",
      "locked",
      "open",
      "closed",
    ]);
    expect(all).not.toHaveProperty("versions_not_open");
    expect(all).not.toHaveProperty("versions_omitted");
  });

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

  it.each([DEFAULT_RESULT_BYTES, 1000])(
    "returns no members of a project with more than it reads, at a budget of %i bytes",
    async (maxResultBytes) => {
      const { client } = await serve(
        { ...GLOBAL, "GET /users/current.json": user(false), ...largeProject({ members: 640 }) },
        {},
        {
          maxResultBytes:
            maxResultBytes === DEFAULT_RESULT_BYTES ? ROOM_FOR_EVERYTHING : maxResultBytes,
        },
      );
      const scoped = await project(client, {});
      expect(scoped.members).toBeNull();
      expect(scoped.members_total).toBe(640);
      expect(scoped.members_note).toContain("memberships_list");
      expect(scoped).not.toHaveProperty("unavailable");
    },
  );

  it("keeps the members and the custom fields whole when one version is the largest list", async () => {
    const { client } = await serve({
      ...GLOBAL,
      "GET /users/current.json": user(true),
      ...largeProject({
        members: 30,
        versions: [{ id: 1, status: "open", name: "v".repeat(40_000) }],
      }),
    });
    const result = await callOk<ScopedReferenceData>(client, "reference_data", {
      project_id: "big",
    });
    const data = result.structuredContent;
    expect(data.custom_fields!.map(({ id }: { id: number }) => id)).toEqual([3, 4]);
    expect(data).not.toHaveProperty("custom_fields_omitted");
    expect(data.project.versions).toEqual([]);
    expect(data.project.versions_omitted).toBe(1);
    expect(data.project.members).toHaveLength(30);
    expect(data.project).not.toHaveProperty("members_total");
    expect(data.project).not.toHaveProperty("members_note");
  });

  it("cuts the largest list, the versions, and keeps the custom fields and members beside them whole", async () => {
    const { client } = await serve({
      ...GLOBAL,
      "GET /users/current.json": user(true),
      ...largeProject({ members: 30, versions: Array(1000).fill("open") }),
    });
    const result = await callOk<ScopedReferenceData>(client, "reference_data", {
      project_id: "big",
    });
    const data = result.structuredContent;
    expect(size(data)).toBeLessThanOrEqual(DEFAULT_RESULT_BYTES);
    expect(data.custom_fields).toHaveLength(2);
    expect(data).not.toHaveProperty("custom_fields_omitted");
    expect(data.project.members).toHaveLength(30);
    const kept: Array<{ id: number }> = data.project.versions!;
    expect(kept.length).toBeGreaterThan(300);
    expect(kept.map(({ id }) => id)).toEqual(
      Array.from({ length: kept.length }, (_, at) => 1000 - kept.length + 1 + at),
    );
    expect(data.project.versions_omitted).toBe(1000 - kept.length);
  });

  it("replaces the members with their count when they are the largest list", async () => {
    const { client } = await serve({
      ...GLOBAL,
      "GET /users/current.json": user(true),
      ...largeProject({ members: 500, versions: Array(700).fill("open") }),
    });
    const result = await callOk<ScopedReferenceData>(client, "reference_data", {
      project_id: "big",
    });
    const data = result.structuredContent;
    expect(size(data)).toBeLessThanOrEqual(DEFAULT_RESULT_BYTES);
    expect(data.project.members).toBeNull();
    expect(data.project.members_total).toBe(500);
    expect(data.custom_fields).toHaveLength(2);
    expect(data).not.toHaveProperty("custom_fields_omitted");
    expect(data.project.versions!.length).toBeGreaterThan(500);
    expect(data.project.versions_omitted).toBe(700 - data.project.versions!.length);
  });

  it("gives the versions back what fits once the smaller members give way", async () => {
    const { client } = await serve({
      ...GLOBAL,
      "GET /users/current.json": user(true),
      ...largeProject({ members: 500, versions: Array(1000).fill("open") }),
    });
    const result = await callOk<ScopedReferenceData>(client, "reference_data", {
      project_id: "big",
    });
    const data = result.structuredContent;
    expect(size(data)).toBeLessThanOrEqual(DEFAULT_RESULT_BYTES);
    expect(data.project.members).toBeNull();
    expect(data.project.members_total).toBe(500);
    expect(data.custom_fields).toHaveLength(2);
    const kept: Array<{ id: number }> = data.project.versions!;
    expect(kept.length).toBeGreaterThan(500);
    expect(kept.at(-1)!.id).toBe(1000);
    expect(data.project.versions_omitted).toBe(1000 - kept.length);
  });

  it.each([
    [-1, "smaller members come back first"],
    [0, "a tie gives the members back first"],
    [1, "members 1 byte larger come back second"],
    [50, "larger members come back second"],
  ] as Array<[number, string]>)(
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
      const { client: whole } = await serve(routes, {}, { maxResultBytes: ROOM_FOR_EVERYTHING });
      const full = size(
        (await callOk(whole, "reference_data", { project_id: "big" })).structuredContent,
      );
      const { client } = await serve(routes, {}, { maxResultBytes: full - 100 });
      const first = await callOk<ScopedReferenceData>(client, "reference_data", {
        project_id: "big",
      });
      const second = await callOk(client, "reference_data", { project_id: "big" });
      expect(second.structuredContent).toEqual(first.structuredContent);
      const scoped = first.structuredContent.project;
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

  it("skips a custom field too large to fit and keeps the fields after it", async () => {
    const { client } = await serve({
      ...GLOBAL,
      "GET /custom_fields.json": () =>
        json({
          custom_fields: [
            field(1, 3000),
            ...Array.from({ length: 10 }, (_, at) => field(at + 2, 3)),
          ],
        }),
      "GET /users/current.json": user(true),
    });
    const data = (await callOk<ScopedReferenceData>(client, "reference_data", {}))
      .structuredContent;
    expect(size(data)).toBeLessThanOrEqual(DEFAULT_RESULT_BYTES);
    expect(data.custom_fields!.map(({ id }: { id: number }) => id)).toEqual([
      2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    ]);
    expect(data.custom_fields_omitted).toBe(1);
  });

  const SMALLEST_RESULT_BYTES = 1032;
  const ROOM_FOR_SMALLEST_RESULT_ONLY = 1100;
  it.each([MIN_RESULT_BYTES, ROOM_FOR_SMALLEST_RESULT_ONLY])(
    "keeps a short list as it is when leaving it out would make the result larger, at a budget of %i bytes",
    async (maxResultBytes) => {
      const { client } = await serve(
        {
          ...GLOBAL,
          "GET /users/current.json": user(false),
          ...largeProject({
            members: 1,
            categories: 1,
            versions: [{ id: 1, status: "open", name: "v".repeat(2000) }],
          }),
        },
        {},
        { maxResultBytes },
      );
      const result = await callOk<ScopedReferenceData>(client, "reference_data", {
        project_id: "big",
      });
      const scoped = result.structuredContent.project;
      expect(scoped.versions).toEqual([]);
      expect(scoped.members).toEqual([
        { type: "user", id: 100, name: "Member Number 100", roles: ["Developer"] },
      ]);
      expect(scoped).not.toHaveProperty("members_total");
      expect(scoped.issue_categories).toEqual([{ id: 1, name: "Category 1" }]);
      expect(scoped).not.toHaveProperty("issue_categories_omitted");
      expect(scoped.issue_custom_fields).toEqual([{ id: 3, name: "Severity" }]);
      expect(scoped).not.toHaveProperty("issue_custom_fields_omitted");
      if (maxResultBytes > SMALLEST_RESULT_BYTES) {
        expect(size(result.structuredContent)).toBeLessThanOrEqual(maxResultBytes);
      }
    },
  );

  it("keeps an empty member list over the budget", async () => {
    const { client } = await serve(
      {
        ...GLOBAL,
        "GET /users/current.json": user(false),
        ...largeProject({ versions: [{ id: 1, status: "open", name: "v".repeat(2000) }] }),
      },
      {},
      { maxResultBytes: 1000 },
    );
    const scoped = await project(client, {});
    expect(scoped.members).toEqual([]);
    expect(scoped).not.toHaveProperty("members_total");
    expect(scoped).not.toHaveProperty("members_note");
  });

  // Redmine lists versions by id, oldest first.
  it("keeps the newest open versions that fit, in Redmine's order, and counts both kinds left out", async () => {
    const versions = [
      ...Array.from({ length: 50 }, (_, at) => ({ id: at + 1, status: "closed" })),
      ...Array.from({ length: 301 }, (_, at) => ({ id: at + 51, status: "open" })),
    ];
    const budget = 8000;
    const { client } = await serve(
      { ...GLOBAL, "GET /users/current.json": user(false), ...largeProject({ versions }) },
      {},
      { maxResultBytes: budget },
    );
    const result = await callOk<ScopedReferenceData>(client, "reference_data", {
      project_id: "big",
    });
    const data = result.structuredContent;
    const kept: Array<{ id: number }> = data.project.versions!;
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
        versions_omitted: data.project.versions_omitted! - 1,
      },
    };
    expect(size(oneMore)).toBeGreaterThan(budget);
  });

  it("keeps the first categories that fit, in Redmine's order", async () => {
    const budget = 4000;
    const { client } = await serve(
      {
        ...GLOBAL,
        "GET /users/current.json": user(false),
        ...largeProject({ members: 500, categories: 300 }),
      },
      {},
      { maxResultBytes: budget },
    );
    const result = await callOk<ScopedReferenceData>(client, "reference_data", {
      project_id: "big",
    });
    const data = result.structuredContent;
    const kept: Array<{ id: number; name: string }> = data.project.issue_categories;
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
        issue_categories_omitted: data.project.issue_categories_omitted! - 1,
      },
    };
    expect(size(oneMore)).toBeGreaterThan(budget);
  });

  it("keeps the first issue custom fields that fit, in Redmine's order", async () => {
    const budget = 4000;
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
    const data = (
      await callOk<ScopedReferenceData>(client, "reference_data", {
        project_id: "big",
      })
    ).structuredContent;
    const kept: Array<{ id: number }> = data.project.issue_custom_fields;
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
        issue_custom_fields_omitted: data.project.issue_custom_fields_omitted! - 1,
      },
    };
    expect(size(oneMore)).toBeGreaterThan(budget);
  });

  it("gives the smaller of two cut lists its entries back first", async () => {
    const routes = {
      ...GLOBAL,
      "GET /users/current.json": user(false),
      ...largeProject({ categories: 40, versions: Array(300).fill("open") }),
    };
    const { client: whole } = await serve(routes, {}, { maxResultBytes: ROOM_FOR_EVERYTHING });
    const full = (await callOk<ScopedReferenceData>(whole, "reference_data", { project_id: "big" }))
      .structuredContent;
    const least = {
      ...full,
      project: { ...full.project, versions: [], issue_categories: [] },
    };
    const budget = size(least) + size(full.project.issue_categories) + 200;
    const { client } = await serve(routes, {}, { maxResultBytes: budget });
    const scoped = await project(client, {});
    expect(scoped.issue_categories).toHaveLength(40);
    expect(scoped).not.toHaveProperty("issue_categories_omitted");
    expect(scoped.versions!.length).toBeLessThan(300);
    expect(scoped.versions_omitted).toBe(300 - scoped.versions!.length);
  });

  it("returns the members whole when they fit once a custom field is left out", async () => {
    const routes = {
      ...GLOBAL,
      "GET /custom_fields.json": () => json({ custom_fields: [field(1, 76)] }),
      "GET /users/current.json": user(true),
      ...largeProject({ members: 14 }),
    };
    const { client: whole } = await serve(routes, {}, { maxResultBytes: ROOM_FOR_EVERYTHING });
    const full = (await callOk<ScopedReferenceData>(whole, "reference_data", { project_id: "big" }))
      .structuredContent;
    const expected = { ...full, custom_fields: [], custom_fields_omitted: 1 };
    const { client } = await serve(routes, {}, { maxResultBytes: size(expected) });
    const data = (
      await callOk<ScopedReferenceData>(client, "reference_data", { project_id: "big" })
    ).structuredContent;
    expect(data.project.members).toHaveLength(14);
    expect(data).toEqual(expected);
  });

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
    const { client: whole } = await serve(routes, {}, { maxResultBytes: ROOM_FOR_EVERYTHING });
    const full = (await callOk<ScopedReferenceData>(whole, "reference_data", { project_id: "big" }))
      .structuredContent;
    const expected = {
      ...full,
      project: {
        ...full.project,
        versions: full.project.versions!.slice(-1),
        versions_omitted: 1,
      },
    };
    const { client } = await serve(routes, {}, { maxResultBytes: size(expected) });
    const data = (
      await callOk<ScopedReferenceData>(client, "reference_data", {
        project_id: "big",
      })
    ).structuredContent;
    expect(data.project.members).toHaveLength(14);
    expect(data.project.versions).toEqual([{ id: 2, name: "R2", status: "open" }]);
    expect(data).toEqual(expected);
  });

  it("cuts 600 open versions and keeps 20 custom fields and 30 members whole", async () => {
    const { client } = await serve({
      ...GLOBAL,
      "GET /custom_fields.json": () =>
        json({ custom_fields: Array.from({ length: 20 }, (_, at) => field(at + 1, 3)) }),
      "GET /users/current.json": user(true),
      ...largeProject({ members: 30, versions: Array(600).fill("open") }),
    });
    const data = (
      await callOk<ScopedReferenceData>(client, "reference_data", { project_id: "big" })
    ).structuredContent;
    expect(size(data)).toBeLessThanOrEqual(DEFAULT_RESULT_BYTES);
    expect(data.custom_fields).toHaveLength(20);
    expect(data).not.toHaveProperty("custom_fields_omitted");
    expect(data.project.members).toHaveLength(30);
    const kept: Array<{ id: number }> = data.project.versions!;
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
        versions_omitted: data.project.versions_omitted! - 1,
      },
    };
    expect(size(oneMore)).toBeGreaterThan(DEFAULT_RESULT_BYTES);
  });

  const ROOM_FOR_SOME_VERSIONS = 8000;
  it.each([
    [DEFAULT_RESULT_BYTES, true, true, [2, 300, 60, 1]],
    [ROOM_FOR_SOME_VERSIONS, true, true, [2, "cut", 60, 1]],
    [MIN_RESULT_BYTES, true, true, [0, 0, 0, 1]],
    [MIN_RESULT_BYTES, false, false, [0, 0, 0, 1]],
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
      const result = await callOk<ScopedReferenceData>(client, "reference_data", {
        project_id: "big",
      });
      const data = result.structuredContent;
      if (fits) {
        expect(size(data)).toBeLessThanOrEqual(maxResultBytes);
      }
      const { project } = data;
      expect(project.members).toBeNull();
      expect(project.members_total).toBe(500);
      const lists = [
        [data.custom_fields ?? [], data.custom_fields_omitted ?? 0, admin ? 2 : 0],
        [project.versions!, project.versions_omitted ?? 0, 300],
        [project.issue_categories, project.issue_categories_omitted ?? 0, 60],
        [project.issue_custom_fields, project.issue_custom_fields_omitted ?? 0, 1],
      ] as const;
      lists.forEach(([list, omitted, total], at) => {
        expect(list.length + omitted).toBe(total);
        const length = lengths[at];
        if (length === "cut") {
          expect(list.length).toBeGreaterThan(0);
          expect(omitted).toBeGreaterThan(0);
        } else {
          expect(list.length).toBe(length);
        }
      });
    },
  );

  it.each([
    [ROOM_FOR_EVERYTHING, ["members"]],
    [
      1000,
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
      const data = (
        await callOk<ScopedReferenceData>(client, "reference_data", { project_id: "big" })
      ).structuredContent;
      for (const key of present) {
        expect(key in data || key in data.project).toBe(true);
      }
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

function size(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

async function project(client: Client, args: ToolArgs) {
  const result = await callOk<ScopedReferenceData>(client, "reference_data", {
    project_id: "big",
    ...args,
  });
  return result.structuredContent.project;
}

type VersionFixture = string | { id: number; status: string; name?: string };

function largeProject({
  members = 0,
  total = members,
  versions = [],
  categories = 0,
  issueCustomFields = [{ id: 3, name: "Severity" }],
}: {
  members?: number;
  total?: number;
  versions?: ReadonlyArray<VersionFixture>;
  categories?: number | ReadonlyArray<string>;
  issueCustomFields?: ReadonlyArray<{ id: number; name: string }>;
}): Routes {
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
  const routes: Routes = {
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
  const routes: Routes = {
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
