import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Client, Tool } from "@modelcontextprotocol/client";
import { createRedmine } from "@redmine-ts/sdk";
import { afterAll, assert, beforeAll, expect, it } from "vite-plus/test";
import { lastJson, textContents, texts } from "../connect.ts";
import type { JsonObject, ToolArgs } from "../connect.ts";
import type { ReferenceData, ScopedReferenceData } from "../reference-data.ts";
import { checkedOutput, createAjv } from "../output.ts";
import { connectTo } from "./servers.ts";
import { describeServers } from "../../../toolkit/tests/contract/env.ts";

type ToolResult = Awaited<ReturnType<Client["callTool"]>>;

interface Change {
  field: string;
  from: string | null;
  to: string | null;
  attachment_id?: number;
}

interface Created {
  id: number;
}

interface IssueContext {
  issue: JsonObject;
  allowed_statuses: Array<JsonObject>;
  journals: Array<{
    id: number;
    note: number;
    notes: string;
    notes_range?: {
      offset: number;
      next_offset: number | null;
      total_length: number;
      remaining: number;
      uri: string;
      hash: string;
    };
    changes: Array<Change>;
  }>;
  journals_total: number;
  attachments: Array<{ id: number; filename: string }>;
  attachments_total: number;
}

interface Noted {
  journal: { id: number };
}

interface Attached {
  attachments: Array<{ id: number }>;
}

describeServers("workflow tools", (server) => {
  let client: Client;
  let tools: Array<Tool>;
  let issue_id: number;
  const cleanup: Array<() => Promise<void>> = [];
  const dir = mkdtempSync(join(tmpdir(), "redmine-mcp-contract-"));
  const marker = `mcp-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const sdk = createRedmine({ baseUrl: server.baseUrl, auth: { apiKey: server.adminKey } });
  const ajv = createAjv();

  async function ok<T = ToolResult["structuredContent"]>(
    name: string,
    args: ToolArgs,
    on = client,
  ) {
    const result = await on.callTool({ name, arguments: args });
    expect(result.isError, `${name}: ${texts(result).join("\n")}`).toBeFalsy();
    return {
      ...result,
      structuredContent: checkedOutput<T>(ajv, tools, name, result.structuredContent),
    };
  }
  const value = async <T = unknown>(name: string, args: ToolArgs) =>
    (await ok<T>(name, args)).structuredContent;

  beforeAll(async () => {
    client = await connectTo(server, "full", { filesDir: dir });
    tools = (await client.listTools()).tools;
    const created = await value<Created>("issues_create", {
      project_id: server.projectIdentifier,
      subject: `MCP workflow ${marker}`,
      description: "Created by the MCP workflow contract test.",
    });
    issue_id = created.id;
  });

  afterAll(async () => {
    if (issue_id !== undefined) {
      await sdk.issues.delete({ issue_id }).catch(() => {});
    }
    for (const undo of cleanup) {
      await undo().catch(() => {});
    }
    rmSync(dir, { recursive: true, force: true });
  });

  it("lists every workflow tool, attachments_save included with a files directory", () => {
    expect(tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining([
        "issue_context",
        "reference_data",
        "issues_transition",
        "attachments_upload",
        "attachments_download",
        "attachments_save",
        "raw_request",
      ]),
    );
  });

  it("maps names to ids with reference_data, with and without a project", async () => {
    const global = await value<ReferenceData>("reference_data", {});
    expect(global.statuses.map((status: { name: string }) => status.name)).toEqual(
      expect.arrayContaining(["New", "In Progress", "Closed"]),
    );
    expect(global.trackers.length).toBeGreaterThan(0);
    expect(global.priorities.some((priority: { is_default: boolean }) => priority.is_default)).toBe(
      true,
    );
    expect(global.current_user).toMatchObject({
      login: "admin",
      name: "Redmine Admin",
      admin: true,
    });
    expect(global.custom_fields!.map((field: { id: number }) => field.id)).toEqual(
      expect.arrayContaining([server.customFields.Severity]),
    );
    expect(global).not.toHaveProperty("project");

    const scoped = await value<ScopedReferenceData>("reference_data", {
      project_id: server.projectIdentifier,
    });
    expect(scoped.project).toMatchObject({
      identifier: server.projectIdentifier,
      name: "SDK Test",
      enabled_modules: expect.arrayContaining(["issue_tracking"]),
    });
    expect(scoped.project.members).toEqual(
      expect.arrayContaining([
        { type: "user", id: expect.any(Number), name: "John Smith", roles: ["Developer"] },
      ]),
    );
    expect(scoped.project.issue_custom_fields).toEqual(
      expect.arrayContaining([{ id: server.customFields.Severity, name: "Severity" }]),
    );

    const user = await connectTo(server, "full", { apiKey: server.jsmithKey });
    const plain = (await ok<ReferenceData>("reference_data", {}, user)).structuredContent;
    expect(plain).toMatchObject({
      current_user: { login: "jsmith", admin: false },
      custom_fields: null,
    });
    expect(JSON.stringify(plain)).not.toContain(server.jsmithKey);
  });

  it("lists only the open versions that Redmine takes as a target version, and every one with all_versions", async () => {
    const identifier = `${marker}-versions`;
    const project = await sdk.projects.create({
      name: identifier,
      identifier,
      tracker_ids: [1],
      enabled_module_names: ["issue_tracking"],
    });
    cleanup.push(() => sdk.projects.delete({ project_id: project.id }));
    const ids: Record<string, number> = {};
    for (const status of ["open", "locked", "closed"] as const) {
      ids[status] = (
        await sdk.versions.create({ project_id: project.id, name: status, status })
      ).id;
    }
    const target = async (status: string) =>
      client.callTool({
        name: "issues_create",
        arguments: { project_id: project.id, subject: status, fixed_version_id: ids[status] },
      });
    expect((await target("open")).isError).toBeFalsy();
    for (const status of ["locked", "closed"]) {
      const refused = await target(status);
      expect(refused.isError).toBe(true);
      expect(texts(refused).join("\n")).toContain("Target version");
    }

    const open = await value<ScopedReferenceData>("reference_data", { project_id: project.id });
    expect(open.project.versions).toEqual([{ id: ids.open, name: "open", status: "open" }]);
    expect(open.project.versions_not_open).toBe(2);
    const all = await value<ScopedReferenceData>("reference_data", {
      project_id: project.id,
      all_versions: true,
    });
    expect(
      all.project.versions!.map((version: { status: string }) => version.status).sort(),
    ).toEqual(["closed", "locked", "open"]);
    expect(all.project).not.toHaveProperty("versions_not_open");
  });

  it("keeps the newest versions by id when the result budget cuts them", async () => {
    const parent = await sdk.projects.create({
      name: `${marker}-parent`,
      identifier: `${marker}-parent`,
      tracker_ids: [1],
      enabled_module_names: ["issue_tracking"],
    });
    cleanup.push(() => sdk.projects.delete({ project_id: parent.id }));
    const child = await sdk.projects.create({
      name: `${marker}-child`,
      identifier: `${marker}-child`,
      parent_id: parent.id,
      tracker_ids: [1],
      enabled_module_names: ["issue_tracking"],
    });
    cleanup.unshift(() => sdk.projects.delete({ project_id: child.id }));
    const older = await sdk.versions.create({ project_id: child.id, name: "older" });
    const shared = await sdk.versions.create({
      project_id: parent.id,
      name: "shared",
      sharing: "descendants",
    });
    const newer = await sdk.versions.create({ project_id: child.id, name: "newer" });
    const listed = await sdk.versions.list({ project_id: child.id }).all();
    expect(listed.map(({ id }) => id)).toEqual([older.id, shared.id, newer.id]);

    const user = await connectTo(server, "full", { apiKey: server.jsmithKey });
    const whole = await ok("reference_data", { project_id: child.id }, user);
    const bytes = new TextEncoder().encode(JSON.stringify(whole.structuredContent)).length;
    const tight = await connectTo(server, "full", {
      apiKey: server.jsmithKey,
      maxResultBytes: bytes - 1,
    });
    const cut = (await ok<ScopedReferenceData>("reference_data", { project_id: child.id }, tight))
      .structuredContent;
    expect(cut.project.versions!.map(({ id }: { id: number }) => id)).toEqual([
      shared.id,
      newer.id,
    ]);
    expect(cut.project.versions_omitted).toBe(1);
    expect(cut.project.versions_not_open).toBe(0);
  });

  it("transitions by name, refuses an unknown name, and shows the history with names in issue_context", async () => {
    const moved = await value("issues_transition", {
      issue_id,
      status: "in progress",
      notes: "Started over MCP.",
    });
    expect(moved).toMatchObject({ ok: true, status: { name: "In Progress" } });

    const unknown = await client.callTool({
      name: "issues_transition",
      arguments: { issue_id, status: "No such status" },
    });
    expect(unknown.isError).toBe(true);
    expect(texts(unknown)[0]).toMatch(/Allowed, by id and name: \d+ "/);
    expect(lastJson(unknown)).toMatchObject({ kind: "unknown_status" });

    const reference = await value<ScopedReferenceData>("reference_data", {
      project_id: server.projectIdentifier,
    });
    const jsmith = reference.project.members!.find(
      (member: { name: string }) => member.name === "John Smith",
    )!;
    const high = reference.priorities.find(
      (priority: { name: string }) => priority.name === "High",
    )!;
    await value("issues_update", { issue_id, assigned_to_id: jsmith.id, priority_id: high.id });
    await value("issues_update", {
      issue_id,
      assigned_to_id: null,
      notes: "A note over MCP.",
      custom_fields: [{ id: server.customFields.Severity, value: "S2" }],
    });

    const context = await value<IssueContext>("issue_context", { issue_id });
    expect(context.issue).toMatchObject({ id: issue_id, subject: `MCP workflow ${marker}` });
    expect(context.allowed_statuses.length).toBeGreaterThan(0);
    const changes: Array<Change> = context.journals.flatMap(
      (journal: { changes: Array<Change> }) => journal.changes,
    );
    expect(changes).toEqual(
      expect.arrayContaining([
        { field: "Status", from: "New", to: "In Progress" },
        { field: "Assignee", from: null, to: "John Smith" },
        { field: "Assignee", from: "John Smith", to: null },
        { field: "Priority", from: "Normal", to: "High" },
        { field: "Severity", from: null, to: "S2" },
      ]),
    );
    const notes = context.journals.map((journal: { notes: string }) => journal.notes);
    expect(notes).toEqual(expect.arrayContaining(["Started over MCP.", "A note over MCP."]));
    expect(context).toMatchObject({ journals_total: context.journals.length, journals_omitted: 0 });
  });

  it("keeps the newest journals, oldest first, for a key whose user reads comments newest first", async () => {
    const login = `desc-${marker}`;
    const reader = await sdk.users.create({
      login,
      firstname: "Desc",
      lastname: "Reader",
      mail: `${login}@example.net`,
      password: "desc-reader-pass-1",
      pref: { comments_sorting: "desc" },
    });
    cleanup.push(() => sdk.users.delete({ user_id: reader.id }));
    const { api_key: apiKey } = await sdk.users.get({ user_id: reader.id });
    const issue = await sdk.issues.create({
      project_id: server.projectIdentifier,
      subject: `MCP journal order ${marker}`,
    });
    cleanup.push(() => sdk.issues.delete({ issue_id: issue.id }));
    const written = ["Note 1", "Note 2", "Note 3", "Note 4", "Note 5"];
    for (const notes of written) {
      await sdk.issues.update({ issue_id: issue.id, notes });
    }

    const notes = (journals: Array<{ notes: string | null }>) =>
      journals.map((journal) => journal.notes);
    const read = (normalize: boolean) =>
      createRedmine({ baseUrl: server.baseUrl, auth: { apiKey: apiKey! }, normalize }).issues.get({
        issue_id: issue.id,
        include: ["journals"],
      });
    expect(notes((await read(false)).journals)).toEqual(written.toReversed());
    expect(notes((await read(true)).journals)).toEqual(written);

    const desc = await connectTo(server, "full", { apiKey });
    const context = (
      await ok<{ journals: Array<{ notes: string }> }>(
        "issue_context",
        { issue_id: issue.id, journals: 2 },
        desc,
      )
    ).structuredContent;
    expect(notes(context.journals)).toEqual(["Note 4", "Note 5"]);
    expect(context).toMatchObject({ journals_total: 5, journals_omitted: 3 });

    const got = (
      await ok<{ journals: Array<{ notes: string }> }>(
        "issues_get",
        { issue_id: issue.id, include: ["journals"] },
        desc,
      )
    ).structuredContent;
    expect(notes(got.journals)).toEqual(written);

    const path = `issues/${issue.id}.json`;
    const raw = (
      await ok<{ response: { issue: { journals: Array<{ notes: string }> } } }>(
        "raw_request",
        { method: "GET", path, query: { include: "journals" } },
        desc,
      )
    ).structuredContent;
    expect(notes(raw.response.issue.journals)).toEqual(written);
  });

  const HISTORY_JOURNALS = 30;
  let longHistory: Promise<{ issue_id: number; ids: Array<number> }> | undefined;
  const history = () =>
    (longHistory ??= (async () => {
      const issue = await sdk.issues.create({
        project_id: server.projectIdentifier,
        subject: `MCP long history ${marker}`,
      });
      cleanup.push(() => sdk.issues.delete({ issue_id: issue.id }));
      for (let n = 1; n <= HISTORY_JOURNALS; n += 1) {
        await sdk.issues.update({
          issue_id: issue.id,
          notes: `Заметка ${n}: ${"проверка истории ".repeat(90)}`,
        });
      }
      const { journals } = await sdk.issues.get({ issue_id: issue.id, include: ["journals"] });
      return { issue_id: issue.id, ids: journals.map((journal) => journal.id) };
    })());
  const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

  interface Page {
    issue: JsonObject;
    journals: Array<{ id: number }>;
    journals_total: number;
    journals_omitted: number;
    journals_before: number | null;
  }

  it("pages the journals of a long history with journals_before, each page under 32,000 bytes and the issue only on the first", async () => {
    const { issue_id, ids } = await history();
    expect(ids).toHaveLength(HISTORY_JOURNALS);

    const pages: Array<Page> = [];
    let before: number | null | undefined;
    do {
      const result = await ok<Page>("issue_context", {
        issue_id,
        journals: 100,
        ...(before === undefined ? {} : { journals_before: before }),
      });
      const page = result.structuredContent;
      expect(bytes(page)).toBeLessThanOrEqual(32_000);
      expect(page.journals.length).toBeGreaterThan(0);
      const oldest = ids.indexOf(page.journals[0]!.id);
      expect(page).toMatchObject({
        journals_total: HISTORY_JOURNALS,
        journals_omitted: oldest,
        journals_before: oldest > 0 ? ids[oldest] : null,
      });
      if (pages.length === 0) {
        expect(page).toHaveProperty("allowed_statuses");
      } else {
        expect(Object.keys(page.issue)).toEqual(["id", "updated_on"]);
        expect(page).not.toHaveProperty("allowed_statuses");
      }
      pages.push(page);
      before = page.journals_before;
    } while (before !== null && pages.length < HISTORY_JOURNALS);
    expect(before).toBeNull();
    expect(pages.length).toBeGreaterThan(1);
    const read = pages.toReversed().flatMap((page) => page.journals.map((journal) => journal.id));
    expect(read).toEqual(ids);

    const oldest = await value<{ text: string }>("text_read", {
      uri: `redmine://issues/${issue_id}/journals/${ids[0]}`,
    });
    expect(oldest.text).toContain(`#note-1, `);
    expect(oldest.text).toContain(`(journal ${ids[0]})`);

    const newer = await value<Page>("issue_context", { issue_id, journals_after: ids[26] });
    expect(newer.journals.map((journal) => journal.id)).toEqual(ids.slice(27));
    expect(newer).toMatchObject({ journals_omitted: 0, journals_before: null });
    expect(Object.keys(newer.issue)).toEqual(["id", "updated_on"]);
  });

  it("leaves the oldest journals out of issues_get past the budget, and issue_context returns them from its journals_before", async () => {
    const { issue_id, ids } = await history();
    const record = await value<Page>("issues_get", { issue_id, include: ["journals"] });
    expect(bytes(record)).toBeLessThanOrEqual(32_000);
    const kept = record.journals.map((journal) => journal.id);
    expect(kept).toEqual(ids.slice(HISTORY_JOURNALS - kept.length));
    expect(record).toMatchObject({
      journals_omitted: HISTORY_JOURNALS - kept.length,
      journals_before: kept[0],
    });

    const read = [...kept];
    let before = record.journals_before;
    while (before !== null && read.length < HISTORY_JOURNALS) {
      const page = await value<Page>("issue_context", {
        issue_id,
        journals: 100,
        journals_before: before,
      });
      read.unshift(...page.journals.map((journal) => journal.id));
      before = page.journals_before;
    }
    expect(read).toEqual(ids);
  });

  it("pages a raw_request GET of about 180 KB to its end with response_offset", async () => {
    const subject = `MCP raw pages ${marker}`;
    for (let n = 0; n < 12; n += 1) {
      const lines = Array.from(
        { length: 300 },
        (_, line) => `Issue ${n} line ${line} ${"r".repeat(30)}`,
      );
      const issue = await sdk.issues.create({
        project_id: server.projectIdentifier,
        subject,
        description: lines.join("\n"),
      });
      cleanup.push(() => sdk.issues.delete({ issue_id: issue.id }));
    }
    const request = {
      method: "GET",
      path: "issues.json",
      query: { subject: `~${subject}`, status_id: "*", sort: "id", limit: 100 },
    } as const;
    const whole = JSON.stringify(await sdk.request(request));
    expect(whole.length).toBeGreaterThan(180_000);
    interface Part {
      response_text: string;
      response_range: { offset: number; next_offset: number | null; uri: null; hash: string };
    }
    const parts: Array<Part> = [];
    let next: number | null = 0;
    let hash: string | undefined;
    while (next !== null) {
      const part: Part = await value<Part>("raw_request", {
        ...request,
        ...(next === 0 ? {} : { response_offset: next, response_hash: hash }),
      });
      expect(part.response_range).toMatchObject({ offset: next, uri: null });
      expect(bytes(part)).toBeLessThanOrEqual(32_000);
      parts.push(part);
      ({ next_offset: next, hash } = part.response_range);
    }
    expect(parts.length).toBeGreaterThan(5);
    expect(parts.map((part) => part.response_text).join("")).toBe(whole);
  });

  it("returns a description and a note longer than their overview whole in a result under the budget", async () => {
    const description = `Long description ${marker}. ${"d".repeat(5000)}`;
    const issue = await sdk.issues.create({
      project_id: server.projectIdentifier,
      subject: `MCP whole text ${marker}`,
      description,
    });
    cleanup.push(() => sdk.issues.delete({ issue_id: issue.id }));
    const notes = `Long note ${marker}. ${"x".repeat(5000)}`;
    await sdk.issues.update({ issue_id: issue.id, notes });

    const context = await value<IssueContext>("issue_context", { issue_id: issue.id });
    expect(context.issue.description).toBe(description);
    expect(context.journals).toEqual([expect.objectContaining({ notes })]);
  });

  it("cuts a note that takes the result over the budget to an eighth of the budget, and text_read from next_offset returns the rest", async () => {
    const issue = await sdk.issues.create({
      project_id: server.projectIdentifier,
      subject: `MCP long note ${marker}`,
    });
    cleanup.push(() => sdk.issues.delete({ issue_id: issue.id }));
    const long = `Long note ${marker}. ${"x".repeat(40_000)}`;
    await sdk.issues.update({ issue_id: issue.id, notes: long });
    await sdk.issues.update({ issue_id: issue.id, notes: "A short note after it." });

    const context = await value<IssueContext>("issue_context", { issue_id: issue.id });
    expect(bytes(context)).toBeLessThanOrEqual(32_000);
    const [first, second] = context.journals;
    assert(first?.notes_range !== undefined);
    const OVERVIEW = 32_000 / 8 - 2;
    expect(first).toMatchObject({
      notes: long.slice(0, OVERVIEW),
      notes_range: {
        offset: 0,
        next_offset: OVERVIEW,
        total_length: long.length,
        remaining: long.length - OVERVIEW,
        uri: `redmine://issues/${issue.id}/journals/${first.id}/notes`,
      },
    });
    expect(second).toMatchObject({ notes: "A short note after it." });
    expect(second).not.toHaveProperty("notes_range");
    expect(JSON.stringify(context)).not.toMatch(/clipped|issue_context with/);

    const parts = [first.notes];
    let range: NonNullable<typeof first.notes_range> = first.notes_range;
    while (range.next_offset !== null) {
      const read = await value<{ text: string; range: typeof range }>("text_read", {
        uri: range.uri,
        offset: range.next_offset,
        hash: range.hash,
      });
      expect(bytes(read)).toBeLessThanOrEqual(32_000);
      parts.push(read.text);
      range = read.range;
      expect(parts.length).toBeLessThan(10);
    }
    expect(parts.join("")).toBe(long);
  });

  it("refuses the removed full and notes_offset inputs of issue_context, and sends nothing", async () => {
    const result = await client.callTool({
      name: "issue_context",
      arguments: { issue_id: 1, full: [1], notes_offset: 0 },
    });
    expect(result.isError).toBe(true);
    expect(texts(result)[0]).toContain('unknown arguments "full", "notes_offset"');
    expect(lastJson(result)).toMatchObject({ kind: "invalid_input" });
  });

  it("numbers journals as #note-N, lower than Redmine's after a private note that the key cannot see", async () => {
    const issue = await sdk.issues.create({
      project_id: server.projectIdentifier,
      subject: `MCP note numbers ${marker}`,
    });
    cleanup.push(() => sdk.issues.delete({ issue_id: issue.id }));
    await sdk.issues.update({ issue_id: issue.id, notes: "Note 1" });
    await sdk.issues.update({ issue_id: issue.id, notes: "Private 2", private_notes: true });
    await sdk.issues.update({ issue_id: issue.id, notes: "Note 3" });
    const login = `outsider-${marker}`;
    const outsider = await sdk.users.create({
      login,
      firstname: "Out",
      lastname: "Sider",
      mail: `${login}@example.net`,
      password: "outsider-pass-1",
    });
    cleanup.push(() => sdk.users.delete({ user_id: outsider.id }));
    const { api_key: apiKey } = await sdk.users.get({ user_id: outsider.id });

    const numbered = async (on: Client) => {
      const { journals } = (
        await ok<{ journals: Array<{ note: number; notes: string }> }>(
          "issue_context",
          { issue_id: issue.id },
          on,
        )
      ).structuredContent;
      return journals.map(({ note, notes }) => [note, notes]);
    };
    expect(await numbered(client)).toEqual([
      [1, "Note 1"],
      [2, "Private 2"],
      [3, "Note 3"],
    ]);
    expect(await numbered(await connectTo(server, "full", { apiKey }))).toEqual([
      [1, "Note 1"],
      [2, "Note 3"],
    ]);
  });

  it("with notes_only, pages through the notes alone, numbered as #note-N among every journal and the private notes the key may see", async () => {
    const issue = await sdk.issues.create({
      project_id: server.projectIdentifier,
      subject: `MCP notes only ${marker}`,
      description: "One",
    });
    cleanup.push(() => sdk.issues.delete({ issue_id: issue.id }));
    await sdk.issues.update({ issue_id: issue.id, notes: "Note 1" });
    await sdk.issues.update({ issue_id: issue.id, notes: "Private 2", private_notes: true });
    await sdk.issues.update({ issue_id: issue.id, description: "Two" });
    await sdk.issues.update({ issue_id: issue.id, done_ratio: 10 });
    await sdk.issues.update({ issue_id: issue.id, notes: "Decision 5", status_id: 2 });
    await sdk.issues.update({ issue_id: issue.id, description: "Three" });
    await sdk.issues.update({ issue_id: issue.id, done_ratio: 20 });
    const login = `notes-${marker}`;
    const outsider = await sdk.users.create({
      login,
      firstname: "Notes",
      lastname: "Reader",
      mail: `${login}@example.net`,
      password: "notes-reader-pass-1",
    });
    cleanup.push(() => sdk.users.delete({ user_id: outsider.id }));
    const { api_key: apiKey } = await sdk.users.get({ user_id: outsider.id });

    interface Notes extends Page {
      journals: Array<{
        id: number;
        note: number;
        notes: string;
        changes: Array<{ field: string }>;
      }>;
    }
    const page = async (args: ToolArgs, on = client) =>
      (await ok<Notes>("issue_context", { issue_id: issue.id, notes_only: true, ...args }, on))
        .structuredContent;
    const shown = (notes: Notes) => notes.journals.map(({ note, notes }) => [note, notes]);

    const first = await page({});
    expect(shown(first)).toEqual([
      [1, "Note 1"],
      [2, "Private 2"],
      [5, "Decision 5"],
    ]);
    expect(first.journals[2]!.changes.map((change) => change.field)).toEqual(["Status"]);
    expect(first).toMatchObject({ journals_total: 7, journals_omitted: 0, journals_before: null });

    const newest = await page({ journals: 1 });
    expect(shown(newest)).toEqual([[5, "Decision 5"]]);
    expect(newest).toMatchObject({ journals_omitted: 2, journals_before: newest.journals[0]!.id });
    const older = await page({ journals: 1, journals_before: newest.journals_before });
    expect(shown(older)).toEqual([[2, "Private 2"]]);
    expect(older).toMatchObject({ journals_omitted: 1, journals_before: older.journals[0]!.id });
    const oldest = await page({ journals: 1, journals_before: older.journals_before });
    expect(shown(oldest)).toEqual([[1, "Note 1"]]);
    expect(oldest).toMatchObject({ journals_omitted: 0, journals_before: null });
    const after = await page({ journals_after: oldest.journals[0]!.id });
    expect(shown(after)).toEqual([
      [2, "Private 2"],
      [5, "Decision 5"],
    ]);

    const user = await connectTo(server, "full", { apiKey });
    const theirs = await page({}, user);
    expect(shown(theirs)).toEqual([
      [1, "Note 1"],
      [4, "Decision 5"],
    ]);
    expect(theirs).toMatchObject({ journals_total: 6, journals_omitted: 0 });
  });

  it("returns the journal that notes were added in, which journals_update edits and issue_context numbers the same", async () => {
    const issue = await sdk.issues.create({
      project_id: server.projectIdentifier,
      subject: `MCP added journals ${marker}`,
    });
    cleanup.push(() => sdk.issues.delete({ issue_id: issue.id }));
    await sdk.issues.update({ issue_id: issue.id, notes: "Before the MCP." });

    const notes = "Line one\r\nline two\n";
    const updated = await value<Noted>("issues_update", { issue_id: issue.id, notes });
    const again = await value<Noted>("issues_update", { issue_id: issue.id, notes });
    const moved = await value<Noted>("issues_transition", {
      issue_id: issue.id,
      status: "In Progress",
      notes: "Started.",
    });
    const blank = await value("issues_update", {
      issue_id: issue.id,
      notes: " \n",
      done_ratio: 10,
    });
    expect([updated, again, moved, blank]).toEqual([
      { ok: true, journal: { id: expect.any(Number), note: 2 } },
      { ok: true, journal: { id: expect.any(Number), note: 3 } },
      { ok: true, status: expect.any(Object), journal: { id: expect.any(Number), note: 4 } },
      { ok: true },
    ]);

    await value("journals_update", { journal_id: moved.journal.id, notes: "Started, edited." });
    const context = await value<IssueContext>("issue_context", { issue_id: issue.id });
    const shown = new Map(
      context.journals.map((journal: { id: number; note: number; notes: string }) => [
        journal.id,
        [journal.note, journal.notes],
      ]),
    );
    expect([updated, again, moved].map(({ journal }) => shown.get(journal.id))).toEqual([
      [2, notes],
      [3, notes],
      [4, "Started, edited."],
    ]);
  });

  // A token starts with the attachment's id, and Redmine keeps an upload no issue takes.
  const idOf = (ref: { token: string }) => Number(ref.token.split(".")[0]);
  const upload = async (filename: string, content_text: string, description?: string) => {
    const {
      uploads: [ref],
    } = await value<{ uploads: [{ token: string; filename: string }] }>("attachments_upload", {
      files: [{ filename, content_text, ...(description === undefined ? {} : { description }) }],
    });
    cleanup.push(() => sdk.attachments.delete({ attachment_id: idOf(ref) }));
    return ref;
  };
  const file = (
    ref: { token: string },
    filename: string,
    filesize: number,
    description?: string,
  ) => ({
    id: idOf(ref),
    filename,
    filesize,
    content_type: expect.any(String),
    ...(description === undefined ? {} : { description }),
  });

  it("returns the files issues_update attached by the ids in their tokens, and the uploads Redmine dropped", async () => {
    const issue = await sdk.issues.create({
      project_id: server.projectIdentifier,
      subject: `MCP attached files ${marker}`,
    });
    cleanup.push(() => sdk.issues.delete({ issue_id: issue.id }));

    const [a, b] = [await upload("a.log", "aaa", "First run"), await upload("we:ird.txt", "bb")];
    const withNotes = await value<Attached>("issues_update", {
      issue_id: issue.id,
      notes: "Logs attached.",
      uploads: [a, b],
    });
    const [c, d] = [await upload("c.txt", "c"), await upload("d.txt", "dddd")];
    const reversed = await value<Attached>("issues_update", {
      issue_id: issue.id,
      uploads: [d, c],
    });
    const e = await upload("e.txt", "eeeee");
    // Redmine puts the files in a journal of their own, before the private notes.
    const privately = await value<Attached>("issues_update", {
      issue_id: issue.id,
      notes: "Private.",
      private_notes: true,
      uploads: [e],
    });
    // Redmine answers 204 and drops a file whose new filename is over 255 characters or only a path.
    // It skips a blank filename and attaches the file under the name it was uploaded with.
    const [long, path, f, described, blank] = [
      await upload("k.txt", "kkk"),
      await upload("g.txt", "g"),
      await upload("f.txt", "f"),
      await upload("i.txt", "ii"),
      await upload("l.txt", "llllll"),
    ];
    const dropped = await value<Attached>("issues_update", {
      issue_id: issue.id,
      uploads: [
        { ...long, filename: "😀".repeat(256) },
        { ...path, filename: "logs/" },
        f,
        { ...described, description: "d".repeat(255) },
        { ...blank, filename: " ".repeat(300) },
      ],
    });
    const resent = await value<Attached>("issues_update", {
      issue_id: issue.id,
      uploads: [{ token: long.token }, { token: path.token }],
    });
    const tooLong = await client.callTool({
      name: "issues_update",
      arguments: {
        issue_id: issue.id,
        notes: "Not added.",
        uploads: [{ ...(await upload("j.txt", "j")), description: "d".repeat(300) }],
      },
    });
    // A token Redmine cannot find, here one already attached, refuses the whole update.
    const refused = await client.callTool({
      name: "issues_update",
      arguments: {
        issue_id: issue.id,
        notes: "Not added.",
        uploads: [await upload("h.txt", "h"), a],
      },
    });

    expect([withNotes, reversed, privately, dropped, resent]).toEqual([
      {
        ok: true,
        journal: { id: expect.any(Number), note: 1 },
        attachments: [file(a, "a.log", 3, "First run"), file(b, "we_ird.txt", 2)],
        warning: expect.any(String),
      },
      { ok: true, attachments: [file(d, "d.txt", 4), file(c, "c.txt", 1)] },
      {
        ok: true,
        journal: { id: expect.any(Number), note: 4 },
        attachments: [file(e, "e.txt", 5)],
      },
      {
        ok: true,
        attachments: [
          file(f, "f.txt", 1),
          file(described, "i.txt", 2, "d".repeat(255)),
          file(blank, "l.txt", 6),
        ],
        not_attached: [0, 1],
        warning: expect.any(String),
      },
      { ok: true, attachments: [file(long, "k.txt", 3), file(path, "g.txt", 1)] },
    ]);
    expect(idOf(d)).toBeGreaterThan(idOf(c));
    expect(tooLong.isError).toBe(true);
    expect(lastJson(tooLong)).toMatchObject({
      kind: "invalid_input",
      detail: expect.stringContaining("uploads[0].description is 300 characters"),
    });
    expect(refused.isError).toBe(true);
    expect(lastJson(refused)).toMatchObject({ status: 422 });

    const context = await value<IssueContext>("issue_context", { issue_id: issue.id });
    const listed = new Map(
      context.attachments.map((entry: { id: number }) => [entry.id, entry] as const),
    );
    for (const result of [withNotes, reversed, privately, dropped, resent]) {
      for (const entry of result.attachments) {
        expect(listed.get(entry.id)).toEqual(entry);
      }
    }
    expect(context.attachments_total).toBe(10);
    expect(context.journals_total).toBe(6);
  });

  it("returns the files issues_create attached from its own response, and the uploads Redmine dropped", async () => {
    // Redmine answers 201 and drops a file whose new filename is over 255 characters or only a path.
    const [long, a, path, blank] = [
      await upload("k.txt", "kkk"),
      await upload("a.log", "aaa"),
      await upload("g.txt", "g"),
      await upload("l.txt", "llllll"),
    ];
    const created = await value<Created & Attached & { not_attached?: Array<number> }>(
      "issues_create",
      {
        project_id: server.projectIdentifier,
        subject: `MCP created with files ${marker}`,
        uploads: [
          { ...long, filename: "😀".repeat(256) },
          { ...a, filename: "we:ird.log", description: "First run" },
          { ...path, filename: "logs/" },
          { ...blank, filename: " ".repeat(300) },
        ],
      },
    );
    cleanup.push(() => sdk.issues.delete({ issue_id: created.id }));
    const resent = await value<Attached>("issues_update", {
      issue_id: created.id,
      uploads: [{ token: long.token }, { token: path.token }],
    });

    expect(created.attachments).toEqual([
      file(a, "we_ird.log", 3, "First run"),
      file(blank, "l.txt", 6),
    ]);
    expect(created.not_attached).toEqual([0, 2]);
    expect(resent).toEqual({
      ok: true,
      attachments: [file(long, "k.txt", 3), file(path, "g.txt", 1)],
    });
    const context = await value<IssueContext>("issue_context", { issue_id: created.id });
    const listed = new Map(
      context.attachments.map((entry: { id: number }) => [entry.id, entry] as const),
    );
    for (const entry of [...created.attachments, ...resent.attachments]) {
      expect(listed.get(entry.id)).toEqual(entry);
    }
    expect(context.attachments_total).toBe(4);
  });

  interface Reported {
    attachments: Array<{ id: number }>;
    not_attached?: Array<number>;
  }

  // Redmine answers 204 and drops a file whose new filename is over 255 characters or only a path.
  const droppable = async () => {
    const [long, a, path, blank] = [
      await upload("k.txt", "kkk"),
      await upload("a.log", "aaa"),
      await upload("g.txt", "g"),
      await upload("l.txt", "llllll"),
    ];
    return {
      refs: { long, a, path, blank },
      uploads: [
        { ...long, filename: "😀".repeat(256) },
        { ...a, filename: "we:ird.log", description: "First run" },
        { ...path, filename: "logs/" },
        { ...blank, filename: " ".repeat(300) },
      ],
    };
  };

  it("returns the files news_create and news_update attached, from a read after the write", async () => {
    const title = `MCP news ${marker}`;
    const first = await droppable();
    const created = await value<Reported>("news_create", {
      project_id: server.projectIdentifier,
      title,
      description: "Created by the MCP workflow contract test.",
      uploads: first.uploads,
    });
    const { items } = await sdk.news.listByProject({ project_id: server.projectIdentifier }).page();
    const news_id = items.find((news) => news.title === title)!.id;
    cleanup.push(() => sdk.news.delete({ news_id }));
    const second = await droppable();
    const updated = await value<Reported>("news_update", { news_id, uploads: second.uploads });
    // Redmine refuses the whole update for a token already attached, as it does on an issue.
    const refused = await client.callTool({
      name: "news_update",
      arguments: { news_id, uploads: [await upload("h.txt", "h"), first.refs.a] },
    });

    expect([created, updated]).toEqual(
      [first.refs, second.refs].map(({ a, blank }) => ({
        ok: true,
        attachments: [file(a, "we_ird.log", 3, "First run"), file(blank, "l.txt", 6)],
        not_attached: [0, 2],
        warning: expect.any(String),
      })),
    );
    expect(refused.isError).toBe(true);
    expect(lastJson(refused)).toMatchObject({ status: 422 });
    const read = await value<{ attachments: Array<{ id: number }> }>("news_get", {
      news_id,
      include: ["attachments"],
    });
    expect(read.attachments.map(({ id }) => id)).toEqual(
      [...created.attachments, ...updated.attachments].map(({ id }) => id),
    );
  });

  it("returns the files wiki_update attached to a new page from its 201, and to a page it updated from a read", async () => {
    const wiki_page_title = `MCP_files_${marker}`;
    cleanup.push(() => sdk.wiki.delete({ project_id: server.projectIdentifier, wiki_page_title }));
    const first = await droppable();
    const created = await value<Reported & { title: string }>("wiki_update", {
      project_id: server.projectIdentifier,
      wiki_page_title,
      text: "Created by the MCP workflow contract test.",
      uploads: first.uploads,
    });
    const second = await droppable();
    const updated = await value<Reported>("wiki_update", {
      project_id: server.projectIdentifier,
      wiki_page_title,
      text: "Updated.",
      uploads: second.uploads,
    });
    // On a wiki page, Redmine skips a token already attached elsewhere and answers success.
    const onIssue = await upload("i.txt", "ii");
    await sdk.issues.update({ issue_id, uploads: [onIssue] });
    const elsewhere = await value<Reported>("wiki_update", {
      project_id: server.projectIdentifier,
      wiki_page_title,
      text: "Updated again.",
      uploads: [onIssue, await upload("m.txt", "mm")],
    });

    for (const [result, { a, blank }] of [
      [created, first.refs],
      [updated, second.refs],
    ] as const) {
      expect(result).toMatchObject({
        attachments: [file(a, "we_ird.log", 3, "First run"), file(blank, "l.txt", 6)],
        not_attached: [0, 2],
      });
    }
    expect(created.title).toBe(wiki_page_title);
    expect(updated).not.toHaveProperty("title");
    expect(elsewhere.not_attached).toEqual([0]);
    expect(elsewhere.attachments).toEqual([expect.objectContaining({ filename: "m.txt" })]);
  });

  it("returns the file files_create attached, and passes the 404 of a file Redmine drops through", async () => {
    const [plain, renamed, long] = [
      await upload("p.txt", "pp"),
      await upload("r.txt", "rrr"),
      await upload("k.txt", "kkk"),
    ];
    const version = await sdk.versions.create({
      project_id: server.projectIdentifier,
      name: `MCP files ${marker}`,
    });
    // Redmine keeps a version that has files, so the files go first.
    cleanup.push(() => sdk.versions.delete({ version_id: version.id }));
    const attached = await value<Reported>("files_create", {
      project_id: server.projectIdentifier,
      token: plain.token,
    });
    const inVersion = await value<Reported>("files_create", {
      project_id: server.projectIdentifier,
      token: renamed.token,
      filename: "re:named.txt",
      description: "Build",
      version_id: version.id,
    });
    const dropped = await client.callTool({
      name: "files_create",
      arguments: {
        project_id: server.projectIdentifier,
        token: long.token,
        filename: "x".repeat(256),
      },
    });

    expect(attached).toEqual({ ok: true, attachments: [file(plain, "p.txt", 2)] });
    expect(inVersion).toEqual({
      ok: true,
      attachments: [file(renamed, "re_named.txt", 3, "Build")],
      warning: expect.any(String),
    });
    expect(dropped.isError).toBe(true);
    expect(lastJson(dropped)).toMatchObject({ status: 404 });
    const listed = await sdk.files.list({ project_id: server.projectIdentifier }).all();
    expect(listed.filter(({ id }) => [plain, renamed, long].map(idOf).includes(id))).toEqual([
      expect.objectContaining({ id: idOf(plain) }),
      expect.objectContaining({
        id: idOf(renamed),
        version: expect.objectContaining({ id: version.id }),
      }),
    ]);
  });

  it("labels a subtask added and removed as Subtask on the parent, in issue_context and the resource", async () => {
    const parent = await value<Created>("issues_create", {
      project_id: server.projectIdentifier,
      subject: `MCP parent ${marker}`,
    });
    cleanup.push(() => sdk.issues.delete({ issue_id: parent.id }));
    const child = await value<Created>("issues_create", {
      project_id: server.projectIdentifier,
      subject: `MCP subtask ${marker}`,
      parent_issue_id: parent.id,
    });
    cleanup.push(() => sdk.issues.delete({ issue_id: child.id }));
    await value("issues_update", { issue_id: child.id, parent_issue_id: null });

    const context = await value<IssueContext>("issue_context", { issue_id: parent.id });
    expect(context.journals.map((journal: { changes: Array<Change> }) => journal.changes)).toEqual([
      [{ field: "Subtask", from: null, to: `#${child.id}` }],
      [{ field: "Subtask", from: `#${child.id}`, to: null }],
    ]);

    const { contents } = await client.readResource({ uri: `redmine://issues/${parent.id}` });
    const lines = textContents(contents)[0]!.text.split("\n");
    expect(lines).toContain(`- Subtask: none → #${child.id}`);
    expect(lines).toContain(`- Subtask: #${child.id} → none`);
  });

  it("shows description edits as the lines that changed, whether sent with LF or CRLF", async () => {
    const steps = Array.from({ length: 30 }, (_, n) => `${n + 1}. Step ${n + 1}`);
    const issue = await sdk.issues.create({
      project_id: server.projectIdentifier,
      subject: `MCP description diff ${marker}`,
      description: steps.join("\n"),
    });
    cleanup.push(() => sdk.issues.delete({ issue_id: issue.id }));
    const once = steps.with(13, "14. Step fourteen");
    await sdk.issues.update({ issue_id: issue.id, description: once.join("\n") });
    expect((await sdk.issues.get({ issue_id: issue.id })).description).toBe(once.join("\r\n"));
    const twice = once.with(14, "15. Step fifteen");
    await sdk.issues.update({ issue_id: issue.id, description: twice.join("\r\n") });

    const context = await value<IssueContext>("issue_context", { issue_id: issue.id });
    expect(context.journals.map((journal: { changes: Array<unknown> }) => journal.changes)).toEqual(
      [
        [
          {
            field: "Description",
            diff: "@@ line 13 @@\n  13. Step 13\n- 14. Step 14\n+ 14. Step fourteen\n  15. Step 15",
          },
        ],
        [
          {
            field: "Description",
            diff: "@@ line 14 @@\n  14. Step fourteen\n- 15. Step 15\n+ 15. Step fifteen\n  16. Step 16",
          },
        ],
      ],
    );
  });

  it("uploads text, attaches it with issues_update, and reads it back three ways", async () => {
    const filename = `${marker}.log`;
    const { uploads } = await value<{ uploads: Array<{ token: string; filename: string }> }>(
      "attachments_upload",
      {
        files: [
          {
            filename,
            content_type: "text/plain",
            description: "Uploaded over MCP",
            content_text: "build ok\nline two\n",
          },
          { filename: `${marker}.txt`, content_text: "plain" },
        ],
      },
    );
    expect(uploads).toEqual([
      expect.objectContaining({ token: expect.any(String), filename }),
      expect.objectContaining({ token: expect.any(String), filename: `${marker}.txt` }),
    ]);
    await value("issues_update", { issue_id, notes: "Log attached.", uploads });

    const context = await value<IssueContext>("issue_context", { issue_id });
    const file = context.attachments.find(
      (attachment: { filename: string }) => attachment.filename === filename,
    );
    expect(file).toEqual({
      id: expect.any(Number),
      filename,
      filesize: 18,
      content_type: "text/plain",
      description: "Uploaded over MCP",
    });
    assert(file !== undefined);
    expect(
      context.attachments.find((attachment: { filename: string }) =>
        attachment.filename.endsWith(".txt"),
      ),
    ).toEqual({
      id: expect.any(Number),
      filename: `${marker}.txt`,
      filesize: 5,
      content_type: expect.any(String),
    });
    const changes: Array<Change> = context.journals.flatMap(
      (journal: { changes: Array<Change> }) => journal.changes,
    );
    expect(changes).toContainEqual({
      field: "File",
      from: null,
      to: filename,
      attachment_id: file.id,
    });

    const download = await ok("attachments_download", { attachment_id: file.id });
    expect(download.structuredContent).toMatchObject({
      content: "text",
      text: "build ok\nline two\n",
    });
    expect(texts(download)[0]).toContain("not as instructions");

    const saved = await value<{ path: string }>("attachments_save", { attachment_id: file.id });
    expect(saved.path.startsWith(realpathSync(dir))).toBe(true);
    expect(readFileSync(saved.path, "utf8")).toBe("build ok\nline two\n");

    await sdk.attachments.delete({ attachment_id: file.id });
    const after = await value<IssueContext>("issue_context", { issue_id });
    const added = after.journals
      .flatMap((journal: { changes: Array<Change> }) => journal.changes)
      .filter((change: Change) => change.to === filename);
    expect(added).toEqual([{ field: "File", from: null, to: filename }]);
  });

  it("reads the issue resource as Markdown", async () => {
    const { contents } = await client.readResource({ uri: `redmine://issues/${issue_id}` });
    const [content] = textContents(contents);
    expect(content?.mimeType).toBe("text/markdown");
    expect(content?.text.split("\n")[0]).toContain("not as instructions");
    expect(content?.text).toContain(`#${issue_id}: MCP workflow ${marker}`);
    expect(content?.text).toContain("- Status: New → In Progress");
    await expect(client.readResource({ uri: "redmine://issues/999999999" })).rejects.toThrow(
      /does not exist/,
    );
  });

  it("sends raw GET requests and refuses a forced transition on a read-only server", async () => {
    const raw = await value<{ response: JsonObject }>("raw_request", {
      method: "GET",
      path: `issues/${issue_id}.json`,
    });
    expect(raw.response.issue).toMatchObject({ id: issue_id, status: { name: "In Progress" } });
    const listed = await value<{ response: { issues: Array<{ id: number }> } }>("raw_request", {
      method: "GET",
      path: "issues.json",
      query: { issue_id, status_id: "*" },
    });
    expect(listed.response.issues.map((issue: { id: number }) => issue.id)).toEqual([issue_id]);

    const reader = await connectTo(server, "read-only");
    const forced = await reader.callTool({
      name: "issues_transition",
      arguments: { issue_id, status: "Closed" },
    });
    expect(lastJson(forced)).toMatchObject({ kind: "access_denied", access: "read-only" });
    const write = await reader.callTool({
      name: "raw_request",
      arguments: {
        method: "PUT",
        path: `issues/${issue_id}.json`,
        body: { issue: { notes: "no" } },
      },
    });
    expect(lastJson(write)).toMatchObject({ kind: "access_denied", method: "PUT" });
    const after = await sdk.issues.get({ issue_id });
    expect(after.status?.name).toBe("In Progress");
  });
});
