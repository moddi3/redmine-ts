import { createRedmine, RedmineError } from "@redmine-ts/sdk";
import type { User } from "@redmine-ts/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { createRedmineTools } from "../../src/index.ts";
import type { CallToolResult, JsonObject } from "../../src/index.ts";
import { describeServers } from "./env.ts";

describeServers("issues_apply_update", (server) => {
  const marker = `au${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const sharedFirstName = `Ivan${marker}`;
  const admin = createRedmine({ baseUrl: server.baseUrl, auth: { apiKey: server.adminKey } });
  const member = createRedmine({ baseUrl: server.baseUrl, auth: { apiKey: server.jsmithKey } });
  const toolsFor = (apiKey: string, fetch?: typeof globalThis.fetch) =>
    createRedmineTools({
      baseUrl: server.baseUrl,
      auth: { apiKey },
      version: server.version,
      access: "no-delete",
      ...(fetch && { fetch }),
    });
  const asMember = toolsFor(server.jsmithKey);
  const asAdmin = toolsFor(server.adminKey);
  const cleanup: Array<() => Promise<void>> = [];
  let kovalenko: User;
  let morozov: User;

  async function person(key: string, lastname: string): Promise<User> {
    const login = `${key}-${marker}`;
    const created = await admin.users.create({
      login,
      firstname: sharedFirstName,
      lastname,
      mail: `${login}@example.net`,
      password: "apply-update-pass-1",
    });
    cleanup.push(() => admin.users.delete({ user_id: created.id }));
    return created;
  }

  async function newIssue(
    custom_fields = [{ id: server.customFields.Severity!, value: "S1" as string | Array<string> }],
  ): Promise<number> {
    const issue = await admin.issues.create({
      project_id: server.projectIdentifier,
      subject: `Apply by name ${marker}`,
      custom_fields,
    });
    cleanup.unshift(() => admin.issues.delete({ issue_id: issue.id }));
    return issue.id;
  }

  const apply = (
    tools: typeof asMember,
    issue_id: number,
    args: JsonObject,
  ): Promise<CallToolResult> => tools.call("issues_apply_update", { issue_id, ...args });

  const message = (result: CallToolResult): string | undefined => {
    const [first] = result.content;
    return first?.type === "text" ? first.text : undefined;
  };

  const severity = async (issue_id: number) =>
    (await admin.issues.get({ issue_id })).custom_fields?.find(
      ({ id }) => id === server.customFields.Severity,
    )?.value;

  beforeAll(async () => {
    const roles = await admin.roles.list().all();
    const developer = roles.find((role) => role.name === "Developer")!.id;
    kovalenko = await person("ak", "Kovalenko");
    morozov = await person("am", "Morozov");
    for (const user of [kovalenko, morozov]) {
      await admin.memberships.create({
        project_id: server.projectIdentifier,
        user_id: user.id,
        role_ids: [developer],
      });
    }
  });

  afterAll(async () => {
    const failed: Array<unknown> = [];
    for (const undo of cleanup) {
      await undo().catch((error: unknown) => {
        if (!RedmineError.is(error, "not_found")) {
          failed.push(error);
        }
      });
    }
    expect(failed).toEqual([]);
  });

  it("refuses a shared first name and writes nothing", async () => {
    const issue_id = await newIssue();
    const before = await admin.issues.get({ issue_id });
    const result = await apply(asMember, issue_id, {
      status: "In Progress",
      assignee: sharedFirstName,
      notes: "Taking this.",
    });
    expect(result.isError).toBe(true);
    expect(message(result)).toContain(
      `"${sharedFirstName} Kovalenko" (${kovalenko.login}, ${kovalenko.id})`,
    );
    expect(message(result)).toContain(
      `"${sharedFirstName} Morozov" (${morozov.login}, ${morozov.id})`,
    );
    const after = await admin.issues.get({ issue_id, include: ["journals"] });
    expect(after.updated_on).toBe(before.updated_on);
    expect(after.status.id).toBe(before.status.id);
    expect(after.journals).toEqual([]);
  });

  it("refuses a status the member's workflow forbids and writes nothing", async () => {
    const issue_id = await newIssue();
    const issue = await admin.issues.get({ issue_id });
    const allowed = new Set(
      (await member.issues.get({ issue_id, include: ["allowed_statuses"] })).allowed_statuses.map(
        ({ id }) => id,
      ),
    );
    const statuses = await admin.issueStatuses.list().all();
    const forbidden = statuses.find(({ id }) => id !== issue.status.id && !allowed.has(id));
    expect(forbidden, "the member's workflow forbids some status").toBeDefined();
    const result = await apply(asMember, issue_id, {
      status: forbidden!.name,
      assignee: morozov.login,
    });
    expect(result.isError).toBe(true);
    const after = await admin.issues.get({ issue_id });
    expect(after.updated_on).toBe(issue.updated_on);
    expect(after.assigned_to).toBeUndefined();
  });

  it("with a member key, sets the status, assignee and a custom field by name in one write", async () => {
    const issue_id = await newIssue();
    const result = await apply(asMember, issue_id, {
      status: "in progress",
      assignee: morozov.login,
      custom_fields: { Severity: "S2" },
      notes: `Applied ${marker}`,
    });
    expect(result.isError, JSON.stringify(result.content)).toBeUndefined();
    const after = await admin.issues.get({ issue_id, include: ["journals"] });
    expect(after.status.name).toBe("In Progress");
    expect(after.assigned_to?.id).toBe(morozov.id);
    expect(await severity(issue_id)).toBe("S2");
    const journal = after.journals.find((one) => one.notes === `Applied ${marker}`);
    expect(result.structuredContent).toMatchObject({
      ok: true,
      custom_fields_from: "issue",
      picks: [{ id: morozov.id, login: morozov.login, by: "login" }],
      journal: { id: journal!.id },
    });
    expect(after.journals).toHaveLength(1);
  });

  it("with an admin key, matches a custom field value by name and writes it", async () => {
    const issue_id = await newIssue();
    const result = await apply(asAdmin, issue_id, {
      assignee: `${sharedFirstName} Kovalenko`,
      custom_fields: { severity: "s3" },
    });
    expect(result.isError, JSON.stringify(result.content)).toBeUndefined();
    expect(result.structuredContent).toMatchObject({ custom_fields_from: "definitions" });
    const after = await admin.issues.get({ issue_id });
    expect(after.assigned_to?.id).toBe(kovalenko.id);
    expect(await severity(issue_id)).toBe("S3");
  });

  it("reports a status Redmine saved without applying when the issue closed before the write", async () => {
    const issue_id = await newIssue();
    const statuses = await admin.issueStatuses.list().all();
    const closed = statuses.find(({ is_closed }) => is_closed)!;
    let closedFirst = false;
    const closing: typeof globalThis.fetch = async (input, init) => {
      const request = new Request(input, init);
      if (request.method === "PUT" && !closedFirst) {
        closedFirst = true;
        await admin.issues.update({ issue_id, status_id: closed.id });
      }
      return fetch(request);
    };
    const notes = `Raced ${marker}`;
    const result = await apply(toolsFor(server.jsmithKey, closing), issue_id, {
      status: "in progress",
      notes,
    });
    expect(result.isError, JSON.stringify(result.content)).toBeUndefined();
    const after = await admin.issues.get({ issue_id, include: ["journals"] });
    expect(after.status.id).toBe(closed.id);
    const journal = after.journals.find((one) => one.notes === notes);
    expect(result.structuredContent).toMatchObject({
      message: `Saved, but Redmine did not apply: status (is "${closed.name}").`,
      ok: true,
      diff: [],
      not_applied: [
        {
          field: "status",
          wanted: { name: "In Progress" },
          actual: { id: closed.id, name: closed.name },
        },
      ],
      journal: { id: journal!.id },
    });
  });

  it("with an admin key, clears a multiple-value custom field with an empty array", async () => {
    const issue_id = await newIssue([
      { id: server.customFields.Severity!, value: "S1" },
      { id: server.customFields.Tags!, value: ["a", "b"] },
    ]);
    const result = await apply(asAdmin, issue_id, { custom_fields: { Tags: [] } });
    expect(result.isError, JSON.stringify(result.content)).toBeUndefined();
    expect(result.structuredContent).toMatchObject({
      diff: [{ field: "custom_field", to: [] }],
    });
    expect(result.structuredContent).not.toHaveProperty("not_applied");
    const tags = (await admin.issues.get({ issue_id })).custom_fields?.find(
      ({ id }) => id === server.customFields.Tags,
    )?.value;
    expect([tags].flat().filter((one) => one !== "")).toEqual([]);
  });

  it("with a member key, returns Redmine's 422 for a custom field value it refuses", async () => {
    const issue_id = await newIssue();
    const before = await admin.issues.get({ issue_id });
    const result = await apply(asMember, issue_id, { custom_fields: { Severity: "S9" } });
    expect(result.isError).toBe(true);
    expect(message(result)).toMatch(/^Redmine rejected issues_apply_update: /);
    expect((await admin.issues.get({ issue_id })).updated_on).toBe(before.updated_on);
  });

  describe("with a role that may edit its own issues but not add notes", () => {
    let login: string;
    let issue_id: number;
    let tools: typeof asMember;

    beforeAll(async () => {
      const roles = await admin.roles.list().all();
      const ownEditor = roles.find((role) => role.name === "Own Issues Editor")!.id;
      login = `on-${marker}`;
      const user = await admin.users.create({
        login,
        firstname: "Notes",
        lastname: `Dropper${marker}`,
        mail: `${login}@example.net`,
        password: "apply-update-pass-1",
      });
      cleanup.push(() => admin.users.delete({ user_id: user.id }));
      await admin.memberships.create({
        project_id: server.projectIdentifier,
        user_id: user.id,
        role_ids: [ownEditor],
      });
      const own = await admin
        .with({ as: login })
        .issues.create({ project_id: server.projectIdentifier, subject: `Own ${marker}` });
      issue_id = own.id;
      cleanup.unshift(() => admin.issues.delete({ issue_id }));
      // The admin key acts as the user, so the user's role decides what Redmine keeps.
      tools = toolsFor(server.adminKey, (input, init) => {
        const request = new Request(input, init);
        request.headers.set("X-Redmine-Switch-User", login);
        return fetch(request);
      });
    });

    it("returns ok: false and names the notes when Redmine drops notes sent alone", async () => {
      const result = await apply(tools, issue_id, { notes: "Dropped by Redmine." });
      expect(result.isError).toBeUndefined();
      expect(result.structuredContent).toMatchObject({
        message:
          "Redmine answered success but applied none of the update: notes (no new journal holds them).",
        ok: false,
        diff: [],
        not_applied: [{ field: "notes", wanted: "Dropped by Redmine." }],
      });
      expect(result.structuredContent).not.toHaveProperty("journal");
      const after = await admin.issues.get({ issue_id, include: ["journals"] });
      expect(after.journals?.filter(({ notes }) => notes)).toEqual([]);
    });

    it("reports the applied priority and names the dropped notes", async () => {
      const before = await admin.issues.get({ issue_id });
      const priorities = await admin.enumerations.listIssuePriorities().all();
      const other = priorities.find(({ id }) => id !== before.priority.id)!;
      const result = await apply(tools, issue_id, {
        priority: other.name,
        notes: "Also dropped.",
      });
      expect(result.structuredContent).toMatchObject({
        message: "Saved, but Redmine did not apply: notes (no new journal holds them).",
        ok: true,
        diff: [{ field: "priority", to: { id: other.id, name: other.name } }],
        not_applied: [{ field: "notes", wanted: "Also dropped." }],
      });
      const after = await admin.issues.get({ issue_id, include: ["journals"] });
      expect(after.priority.id).toBe(other.id);
      expect(after.journals?.filter(({ notes }) => notes)).toEqual([]);
    });
  });
});
