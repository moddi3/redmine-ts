import { createRedmine, RedmineError } from "@redmine-ts/sdk";
import type { User } from "@redmine-ts/sdk";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";
import { createRedmineTools } from "../../src/index.ts";
import { createLookups, resolveIssueUpdate } from "../../src/workflows.ts";
import type { IssueUpdateByName, ResolvedIssueUpdate } from "../../src/workflows.ts";
import { describeServers } from "./env.ts";

describeServers("resolveIssueUpdate", (server) => {
  const marker = `iu${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const sharedFirstName = `Ivan${marker}`;
  const sharedFullName = `Olga${marker} Shevchenko`;
  const admin = createRedmine({ baseUrl: server.baseUrl, auth: { apiKey: server.adminKey } });
  const member = createRedmine({ baseUrl: server.baseUrl, auth: { apiKey: server.jsmithKey } });
  const cleanup: Array<() => Promise<void>> = [];
  let kovalenko: User;
  let morozov: User;
  let twins: Array<User>;
  let issueId: number;
  let updatedOn: string;
  let versionId: number;
  let categoryId: number;

  const resolverFor = (rm: typeof admin) => {
    const lookups = createLookups(rm)();
    return (update: Omit<IssueUpdateByName, "issue_id">): Promise<ResolvedIssueUpdate> =>
      resolveIssueUpdate(rm, lookups, { issue_id: issueId, ...update });
  };
  const asAdmin = resolverFor(admin);
  const asMember = resolverFor(member);

  async function person(key: string, lastname: string, firstname = sharedFirstName): Promise<User> {
    const login = `${key}-${marker}`;
    const created = await admin.users.create({
      login,
      firstname,
      lastname,
      mail: `${login}@example.net`,
      password: "issue-update-pass-1",
    });
    cleanup.push(() => admin.users.delete({ user_id: created.id }));
    return created;
  }

  beforeAll(async () => {
    const roles = await admin.roles.list().all();
    const developer = roles.find((role) => role.name === "Developer")!.id;
    kovalenko = await person("ik", "Kovalenko");
    morozov = await person("im", "Morozov");
    const [firstname = "", lastname = ""] = sharedFullName.split(" ");
    twins = [await person("os1", lastname, firstname), await person("os2", lastname, firstname)];
    for (const user of [kovalenko, morozov, ...twins]) {
      await admin.memberships.create({
        project_id: server.projectIdentifier,
        user_id: user.id,
        role_ids: [developer],
      });
    }
    const version = await admin.versions.create({
      project_id: server.projectIdentifier,
      name: `Release ${marker}`,
    });
    versionId = version.id;
    cleanup.unshift(() => admin.versions.delete({ version_id: version.id }));
    const category = await admin.issueCategories.create({
      project_id: server.projectIdentifier,
      name: `Billing ${marker}`,
    });
    categoryId = category.id;
    cleanup.unshift(() => admin.issueCategories.delete({ issue_category_id: category.id }));
    const issue = await admin.issues.create({
      project_id: server.projectIdentifier,
      subject: `Update by name ${marker}`,
      custom_fields: [{ id: server.customFields.Severity!, value: "S1" }],
    });
    issueId = issue.id;
    cleanup.unshift(() => admin.issues.delete({ issue_id: issue.id }));
    updatedOn = (await admin.issues.get({ issue_id: issueId })).updated_on;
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

  it.each([
    ["an admin key", asAdmin],
    ["a member key", asMember],
  ])(
    "with %s, refuses a shared first name and lists both people with logins",
    async (_, resolve) => {
      const resolved = await resolve({ assignee: sharedFirstName });
      expect(resolved.refusals).toEqual([
        {
          field: "assignee",
          given: sharedFirstName,
          kind: "ambiguous",
          candidates: expect.arrayContaining([
            { id: kovalenko.id, name: `${sharedFirstName} Kovalenko`, login: kovalenko.login },
            { id: morozov.id, name: `${sharedFirstName} Morozov`, login: morozov.login },
          ]),
        },
      ]);
      expect(resolved.refusals[0]).toMatchObject({ candidates: { length: 2 } });
      expect(resolved.changes).toEqual({});
    },
  );

  it.each([
    ["an admin key", asAdmin],
    ["a member key", asMember],
  ])(
    "with %s, refuses two members with the same full name and lists both logins",
    async (_, resolve) => {
      const resolved = await resolve({ assignee: sharedFullName });
      expect(resolved.refusals).toEqual([
        {
          field: "assignee",
          given: sharedFullName,
          kind: "ambiguous",
          candidates: expect.arrayContaining(
            twins.map(({ id, login }) => ({ id, name: sharedFullName, login })),
          ),
        },
      ]);
      expect(resolved.refusals[0]).toMatchObject({ candidates: { length: 2 } });
      expect(resolved.changes).toEqual({});
    },
  );

  it.each([
    ["an admin key", asAdmin],
    ["a member key", asMember],
  ])(
    "with %s, takes an exact login, an exact full name and a single partial match",
    async (_, resolve) => {
      const byLogin = await resolve({ assignee: morozov.login });
      expect(byLogin.picks[0]).toMatchObject({ id: morozov.id, login: morozov.login, by: "login" });
      expect(byLogin.changes).toEqual({ assigned_to_id: morozov.id });
      const byName = await resolve({ assignee: `${sharedFirstName} Kovalenko` });
      expect(byName.picks[0]).toMatchObject({
        id: kovalenko.id,
        login: kovalenko.login,
        by: "name",
      });
      const partial = await resolve({ assignee: "Kovalenko" });
      expect(partial.picks[0]).toMatchObject({ id: kovalenko.id, by: "partial" });
      expect(partial.diff).toEqual([
        {
          field: "assignee",
          from: null,
          to: { id: kovalenko.id, name: `${sharedFirstName} Kovalenko`, login: kovalenko.login },
        },
      ]);
    },
  );

  it('takes "me" as the key\'s user and refuses a name no member has', async () => {
    const me = await member.users.current();
    const resolved = await asMember({ assignee: "me" });
    expect(resolved.picks[0]).toMatchObject({ id: me.id, login: me.login, by: "me" });
    const unknown = await asMember({ assignee: `Nobody${marker}` });
    expect(unknown.refusals[0]).toMatchObject({ field: "assignee", kind: "unknown" });
  });

  it("refuses a status the member's workflow forbids, with the allowed statuses", async () => {
    const issue = await member.issues.get({ issue_id: issueId, include: ["allowed_statuses"] });
    const allowed = (issue.allowed_statuses ?? []).filter(({ id }) => id !== issue.status.id);
    const statuses = await admin.issueStatuses.list().all();
    const forbidden = statuses.find(
      ({ id }) => id !== issue.status.id && !allowed.some((status) => status.id === id),
    );
    expect(forbidden, "the member's workflow forbids some status").toBeDefined();
    const refused = await asMember({ status: forbidden!.name });
    expect(refused.refusals).toEqual([
      {
        field: "status",
        given: forbidden!.name,
        kind: "transition_not_allowed",
        allowed: allowed.map(({ id, name }) => ({ id, name })),
      },
    ]);
    const [next] = allowed;
    const taken = await asMember({ status: next!.name.toUpperCase() });
    expect(taken.changes).toEqual({ status_id: next!.id });
  });

  it("matches the project's open versions and categories by name", async () => {
    const resolved = await asMember({
      target_version: `release ${marker}`,
      category: `Billing ${marker}`,
    });
    expect(resolved.refusals).toEqual([]);
    expect(resolved.changes).toEqual({ fixed_version_id: versionId, category_id: categoryId });
  });

  it("with an admin key, matches custom field values against the definitions", async () => {
    const resolved = await asAdmin({ custom_fields: { severity: "s2", Tags: ["a", "B"] } });
    expect(resolved.custom_fields_from).toBe("definitions");
    expect(resolved.refusals).toEqual([]);
    expect(resolved.changes.custom_fields).toEqual([
      { id: server.customFields.Severity, value: "S2" },
      { id: server.customFields.Tags, value: ["a", "b"] },
    ]);
    const refused = await asAdmin({ custom_fields: { Severity: "S9" } });
    expect(refused.refusals).toEqual([
      {
        field: "custom_field",
        custom_field: { id: server.customFields.Severity, name: "Severity" },
        given: "S9",
        kind: "unknown",
        valid: [
          { id: "S1", name: "S1" },
          { id: "S2", name: "S2" },
          { id: "S3", name: "S3" },
        ],
      },
    ]);
  });

  it("with a member key, takes field names from the issue and passes values as given", async () => {
    const resolved = await asMember({ custom_fields: { Severity: "S9" } });
    expect(resolved.custom_fields_from).toBe("issue");
    expect(resolved.refusals).toEqual([]);
    expect(resolved.changes.custom_fields).toEqual([
      { id: server.customFields.Severity, value: "S9" },
    ]);
    expect(resolved.diff[0]).toMatchObject({ from: { id: "S1", name: null } });
  });

  it("issues_propose_update returns the changes in read-only mode and changes nothing", async () => {
    const tools = createRedmineTools({
      baseUrl: server.baseUrl,
      auth: { apiKey: server.jsmithKey },
      version: server.version,
      access: "read-only",
    });
    const result = await tools.call("issues_propose_update", {
      issue_id: issueId,
      assignee: morozov.login,
      custom_fields: { Severity: "S3" },
      notes: "Taking this.",
    });
    expect(result.isError, JSON.stringify(result.content)).toBeUndefined();
    expect(result.structuredContent).toMatchObject({
      refusals: [],
      changes: {
        assigned_to_id: morozov.id,
        custom_fields: [{ id: server.customFields.Severity, value: "S3" }],
        notes: "Taking this.",
      },
    });
    const after = await admin.issues.get({ issue_id: issueId });
    expect(after.updated_on).toBe(updatedOn);
    expect(after.assigned_to).toBeUndefined();
  });
});
