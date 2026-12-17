import type { JSONSchemaType } from "ajv/dist/2020.js";
import { assert, beforeAll, expect, it } from "vite-plus/test";
import { createRedmine, RedmineError } from "../../src/index.ts";
import { asInput } from "../input.ts";
import { parsed } from "../schema-checker.ts";
import {
  clientFor,
  cleanups,
  describeServers,
  freshProject,
  ids,
  isoDay,
  unique,
  sorted,
  webSession,
} from "./helpers.ts";

const SPENT_ON: JSONSchemaType<{ time_entries: Array<{ spent_on: string }> }> = {
  type: "object",
  properties: {
    time_entries: {
      type: "array",
      items: {
        type: "object",
        properties: { spent_on: { type: "string" } },
        required: ["spent_on"],
      },
    },
  },
  required: ["time_entries"],
};

describeServers("time entries", (server) => {
  const admin = clientFor(server);
  const cleanup = cleanups();

  let activity_id: number;
  beforeAll(async () => {
    const [first] = await admin.enumerations.listTimeEntryActivities().all();
    if (!first) {
      throw new Error("the seeded server has no time entry activity");
    }
    activity_id = first.id;
  });

  async function projectWithIssue() {
    const project = await freshProject(admin, cleanup);
    const issue = await admin.issues.create({ project_id: project.id, subject: unique("timed") });
    return { project, issue };
  }

  it("creates 1.5 hours on an issue and reads the number 1.5 back", async () => {
    const { project, issue } = await projectWithIssue();

    const created = await admin.timeEntries.create({
      issue_id: issue.id,
      activity_id,
      hours: 1.5,
      spent_on: isoDay(),
      comments: "contract",
    });

    expect(created.hours).toBe(1.5);
    const read = await admin.timeEntries.get({ time_entry_id: created.id });
    expect(read).toMatchObject({
      id: created.id,
      hours: 1.5,
      spent_on: isoDay(),
      comments: "contract",
      issue: { id: issue.id },
      project: { id: project.id },
      user: { name: "Redmine Admin" },
    });
    expect(read.hours).toBeTypeOf("number");
  });

  it("lists entries filtered by issue and by project", async () => {
    const { project, issue } = await projectWithIssue();
    const other = await admin.issues.create({ project_id: project.id, subject: unique("other") });
    const a = await admin.timeEntries.create({ issue_id: issue.id, activity_id, hours: 1.5 });
    const b = await admin.timeEntries.create({ issue_id: issue.id, activity_id, hours: 0.25 });
    await admin.timeEntries.create({ issue_id: other.id, activity_id, hours: 3 });

    const byIssue = await admin.timeEntries.list({ where: { issue_id: issue.id } }).all();
    const byProject = await admin.timeEntries.list({ where: { project_id: project.id } }).all();

    expect(sorted(ids(byIssue))).toEqual(sorted([a.id, b.id]));
    expect(sorted(byIssue.map((e) => e.hours))).toEqual([0.25, 1.5]);
    expect(byProject).toHaveLength(3);
    expect(await admin.timeEntries.list({ where: { issue_id: issue.id } }).count()).toBe(2);
  });

  it("updates hours and comments", async () => {
    const { issue } = await projectWithIssue();
    const created = await admin.timeEntries.create({ issue_id: issue.id, activity_id, hours: 1.5 });

    await admin.timeEntries.update({ time_entry_id: created.id, hours: 2.75, comments: "revised" });

    expect(await admin.timeEntries.get({ time_entry_id: created.id })).toMatchObject({
      hours: 2.75,
      comments: "revised",
    });
  });

  it("deletes an entry and a get afterwards is not_found", async () => {
    const { issue } = await projectWithIssue();
    const created = await admin.timeEntries.create({ issue_id: issue.id, activity_id, hours: 1.5 });

    await expect(admin.timeEntries.delete({ time_entry_id: created.id })).resolves.toBeUndefined();

    const error = await admin.timeEntries
      .get({ time_entry_id: created.id })
      .catch((notFoundError: unknown) => notFoundError);
    expect(RedmineError.is(error, "not_found")).toBe(true);
  });

  it("takes hours as a duration string such as 1:30 and reads the number back", async () => {
    const { issue } = await projectWithIssue();

    const created = await admin.timeEntries.create({
      issue_id: issue.id,
      activity_id,
      hours: "1:30",
    });

    expect(created.hours).toBe(1.5);
  });

  it("deleteMany deletes every entry of ids", async () => {
    const { issue } = await projectWithIssue();
    const entries = [
      await admin.timeEntries.create({ issue_id: issue.id, activity_id, hours: 1 }),
      await admin.timeEntries.create({ issue_id: issue.id, activity_id, hours: 2 }),
    ];

    await admin.timeEntries.deleteMany({ ids: entries.map((e) => e.id) });

    for (const { id } of entries) {
      const error = await admin.timeEntries
        .get({ time_entry_id: id })
        .catch((notFoundError: unknown) => notFoundError);
      expect(RedmineError.is(error, "not_found")).toBe(true);
    }
  });

  it("a saved query ignores from and to but applies sort, and the client refuses from and to beside it", async () => {
    const { project, issue } = await projectWithIssue();
    for (const spent_on of ["2026-01-15", "2026-01-16"]) {
      await admin.timeEntries.create({ issue_id: issue.id, activity_id, hours: 1, spent_on });
    }
    // Redmine creates a saved query only from its HTML form, as a user who can sign in.
    const login = unique("qid");
    const password = "contract-pass-1";
    const owner = await admin.users.create({
      login,
      firstname: "Saved",
      lastname: login,
      mail: `${login}@example.net`,
      password,
      admin: true,
    });
    cleanup.add(() => admin.users.delete({ user_id: owner.id }));
    const { api_key: apiKey } = await admin.users.get({ user_id: owner.id });
    assert(apiKey !== undefined, "the new user's API key");
    const rm = createRedmine({ baseUrl: server.baseUrl, auth: { apiKey } });
    const session = await webSession(server.baseUrl, login, password);
    const page = `projects/${project.identifier}/time_entries`;
    const created = await session.post(page, `projects/${project.identifier}/queries`, {
      type: "TimeEntryQuery",
      "query[name]": login,
      "query[visibility]": "0",
    });
    const queryId = Number(/query_id=(\d+)/.exec(created.headers.get("location") ?? "")?.[1]);
    expect(queryId, "the saved query's id in the redirect").toBeGreaterThan(0);
    cleanup.add(async () => {
      await session.post(page, `queries/${queryId}`, { _method: "delete" });
    });

    const days = async (query: Record<string, string | number>) => {
      const sent = parsed(
        SPENT_ON,
        await rm.request({
          method: "GET",
          path: "time_entries.json",
          query: { project_id: project.id, ...query },
        }),
      );
      return sent.time_entries.map((entry) => entry.spent_on);
    };
    expect(await days({ from: "2099-01-01" })).toEqual([]);
    expect(await days({ to: "2000-01-01" })).toEqual([]);
    const both = ["2026-01-15", "2026-01-16"];
    expect(await days({ query_id: queryId, from: "2099-01-01", sort: "spent_on" })).toEqual(both);
    expect(await days({ query_id: queryId, to: "2000-01-01", sort: "spent_on" })).toEqual(both);
    expect(await days({ query_id: queryId, sort: "spent_on:desc" })).toEqual(both.toReversed());

    const listed = (input: { from?: string; to?: string; sort?: string }) =>
      rm.timeEntries.list({ query_id: queryId, where: { project_id: project.id }, ...input }).all();
    expect((await listed({ sort: "spent_on" })).map((entry) => entry.spent_on)).toEqual(both);
    for (const input of [{ from: "2099-01-01" }, { to: "2000-01-01" }]) {
      const error = await listed(input).catch((listError: unknown) => listError);
      expect(RedmineError.is(error, "invalid_input")).toBe(true);
    }
  });

  it("rejects an entry without hours as a validation error", async () => {
    const { issue } = await projectWithIssue();

    const error = await admin.timeEntries
      .create({ issue_id: issue.id, activity_id, hours: asInput<number>(undefined) })
      .catch((validationError: unknown) => validationError);

    assert(RedmineError.is(error, "validation"));
    expect(error.data.messages.length).toBeGreaterThan(0);
  });
});
