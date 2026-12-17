import { createRedmine } from "@redmine-ts/sdk";
import { describe, expect, test } from "vite-plus/test";
import { createRedmineTools } from "../../src/index.ts";
import { createLookups, MAX_LOGIN_LOOKUPS, resolveIssueUpdate } from "../../src/workflows.ts";
import type { IssueUpdateByName } from "../../src/workflows.ts";

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const PEOPLE = [
  { id: 10, name: "Ivan Petrov", login: "ipetrov" },
  { id: 11, name: "Ivan Sidorov", login: "isidorov" },
  { id: 12, name: "Anna Smith", login: "asmith" },
  { id: 13, name: "Vladimir Ivanov", login: "vlad" },
];

const ISSUE = {
  id: 7,
  project: { id: 1, name: "Web" },
  tracker: { id: 1, name: "Bug" },
  status: { id: 1, name: "New", is_closed: false },
  priority: { id: 2, name: "Normal" },
  author: { id: 12, name: "Anna Smith" },
  fixed_version: { id: 30, name: "1.0" },
  subject: "Login fails",
  description: "",
  done_ratio: 0,
  is_private: false,
  created_on: "2026-10-01T10:00:00Z",
  updated_on: "2026-10-02T10:00:00Z",
  custom_fields: [
    { id: 5, name: "Severity", value: "Minor" },
    { id: 6, name: "Reviewer", value: "" },
    { id: 7, name: "Labels", multiple: true, value: ["ui"] },
  ],
  allowed_statuses: [
    { id: 1, name: "New", is_closed: false },
    { id: 2, name: "In Progress", is_closed: false },
  ],
};

interface DefinitionExtra {
  multiple?: boolean;
  possible_values?: Array<{ value: string; label: string }>;
}

const definition = (
  id: number,
  name: string,
  field_format: string,
  extra: DefinitionExtra = {},
) => ({
  id,
  name,
  description: null,
  customized_type: "issue",
  field_format,
  regexp: "",
  min_length: null,
  max_length: null,
  is_required: false,
  is_filter: false,
  searchable: false,
  multiple: false,
  default_value: null,
  visible: true,
  editable: true,
  ...extra,
});

const values = (...labels: Array<string>) => labels.map((label) => ({ value: label, label }));

type Route = (url: URL) => Response;

function routes(admin: boolean, members = PEOPLE): Map<string, Route> {
  const me = { id: 12, login: "asmith", firstname: "Anna", lastname: "Smith", admin };
  return new Map<string, Route>(
    Object.entries({
      "/issues/7.json": () => json({ issue: ISSUE }),
      "/issue_statuses.json": () =>
        json({
          issue_statuses: [
            { id: 1, name: "New", is_closed: false },
            { id: 2, name: "In Progress", is_closed: false },
            { id: 3, name: "Resolved", is_closed: false },
            { id: 5, name: "Closed", is_closed: true },
          ],
        }),
      "/enumerations/issue_priorities.json": () =>
        json({
          issue_priorities: [
            { id: 1, name: "Low", is_default: false },
            { id: 2, name: "Normal", is_default: true },
            { id: 3, name: "High", is_default: false },
            { id: 4, name: "Higher", is_default: false },
          ],
        }),
      "/projects/1.json": () =>
        json({
          project: {
            id: 1,
            name: "Web",
            identifier: "web",
            trackers: [
              { id: 1, name: "Bug" },
              { id: 2, name: "Feature" },
            ],
          },
        }),
      "/projects/1/versions.json": () =>
        json({
          versions: [
            { id: 30, name: "1.0", status: "open", project: { id: 1, name: "Web" } },
            { id: 31, name: "1.1", status: "open", project: { id: 1, name: "Web" } },
            { id: 29, name: "0.9", status: "closed", project: { id: 1, name: "Web" } },
          ],
          total_count: 3,
        }),
      "/projects/1/issue_categories.json": () =>
        json({
          issue_categories: [
            { id: 40, name: "Backend", project: { id: 1, name: "Web" } },
            { id: 41, name: "Frontend", project: { id: 1, name: "Web" } },
          ],
          total_count: 2,
        }),
      "/projects/1/memberships.json": () =>
        json({
          memberships: members.map(({ id, name }, at) => ({
            id: 100 + at,
            project: { id: 1, name: "Web" },
            user: { id, name },
            roles: [{ id: 3, name: "Developer" }],
          })),
          total_count: members.length,
          offset: 0,
          limit: 100,
        }),
      "/users/current.json": () => json({ user: me }),
      "/users.json": (url) => {
        if (!admin) {
          return json({}, 403);
        }
        const name = url.searchParams.get("name") ?? "";
        const users = members
          .filter((person) => person.login.includes(name) || person.name.includes(name))
          .map(user);
        return json({ users, total_count: users.length, offset: 0, limit: 100 });
      },
      "/custom_fields.json": () =>
        admin
          ? json({
              custom_fields: [
                definition(5, "Severity", "list", {
                  possible_values: values("Minor", "Major", "Critical"),
                }),
                definition(6, "Reviewer", "user"),
                definition(7, "Labels", "list", {
                  multiple: true,
                  possible_values: values("ui", "api"),
                }),
              ],
            })
          : json({}, 403),
    }),
  );
}

function user({ id, name, login }: { id: number; name: string; login: string }) {
  const [firstname = "", lastname = ""] = name.split(" ");
  return { id, login, firstname, lastname };
}

function setup(admin = false, members = PEOPLE) {
  const table = routes(admin, members);
  const sent: Array<string> = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    sent.push(`${request.method} ${url.pathname}`);
    const person = /^\/users\/(\d+)\.json$/.exec(url.pathname);
    if (person !== null) {
      const found = members.find(({ id }) => id === Number(person[1]));
      return found === undefined ? json({}, 404) : json({ user: user(found) });
    }
    return table.get(url.pathname)?.(url) ?? json({}, 404);
  };
  const config = { baseUrl: "http://redmine.test", auth: { apiKey: "test-key" }, fetch };
  const rm = createRedmine(config);
  const lookups = createLookups(rm)();
  return {
    sent,
    config,
    resolve: (update: Omit<IssueUpdateByName, "issue_id">) =>
      resolveIssueUpdate(rm, lookups, { issue_id: 7, ...update }),
  };
}

describe("people", () => {
  test("takes an exact login", async () => {
    const { resolve } = setup();
    const resolved = await resolve({ assignee: "isidorov" });
    expect(resolved.picks).toEqual([
      {
        field: "assignee",
        given: "isidorov",
        id: 11,
        name: "Ivan Sidorov",
        login: "isidorov",
        by: "login",
      },
    ]);
    expect(resolved.changes).toEqual({ assigned_to_id: 11 });
    expect(resolved.diff).toEqual([
      {
        field: "assignee",
        from: null,
        to: { id: 11, name: "Ivan Sidorov", login: "isidorov" },
      },
    ]);
    expect(resolved).not.toHaveProperty("logins_checked");
  });

  test("takes an exact login through the user list with an admin key", async () => {
    const { resolve, sent } = setup(true);
    const resolved = await resolve({ assignee: "vlad" });
    expect(resolved.picks[0]).toMatchObject({ id: 13, login: "vlad", by: "login" });
    expect(sent).toContain("GET /users.json");
  });

  test("takes an exact full name, ignoring case and word order", async () => {
    const { resolve } = setup();
    const resolved = await resolve({ assignee: "petrov IVAN" });
    expect(resolved.picks[0]).toMatchObject({ id: 10, login: "ipetrov", by: "name" });
    expect(resolved.refusals).toEqual([]);
  });

  test("takes a single partial match", async () => {
    const { resolve } = setup();
    const resolved = await resolve({ assignee: "Sidorov" });
    expect(resolved.picks[0]).toMatchObject({ id: 11, login: "isidorov", by: "partial" });
  });

  test.each([false, true])(
    "refuses two members with the same full name and lists both logins (admin key: %s)",
    async (admin) => {
      const twins = [...PEOPLE, { id: 14, name: "Ivan Petrov", login: "ipetrov2" }];
      const { resolve } = setup(admin, twins);
      const resolved = await resolve({ assignee: "Ivan Petrov" });
      expect(resolved.refusals).toEqual([
        {
          field: "assignee",
          given: "Ivan Petrov",
          kind: "ambiguous",
          candidates: [
            { id: 10, name: "Ivan Petrov", login: "ipetrov" },
            { id: 14, name: "Ivan Petrov", login: "ipetrov2" },
          ],
        },
      ]);
      expect(resolved).toMatchObject({ picks: [], changes: {}, diff: [] });
    },
  );

  test.each([false, true])(
    "refuses a full name that is another member's login (admin key: %s)",
    async (admin) => {
      const members = [
        { id: 20, name: "Anna", login: "anna1" },
        { id: 21, name: "Bob Kay", login: "anna" },
      ];
      const { resolve } = setup(admin, members);
      const resolved = await resolve({ assignee: "anna" });
      expect(resolved.refusals).toEqual([
        {
          field: "assignee",
          given: "anna",
          kind: "ambiguous",
          candidates: [
            { id: 20, name: "Anna", login: "anna1" },
            { id: 21, name: "Bob Kay", login: "anna" },
          ],
        },
      ]);
      expect(resolved.changes).toEqual({});
    },
  );

  test("refuses several matches and lists every candidate with name and login", async () => {
    const { resolve } = setup();
    const resolved = await resolve({ assignee: "Ivan" });
    expect(resolved.refusals).toEqual([
      {
        field: "assignee",
        given: "Ivan",
        kind: "ambiguous",
        candidates: [
          { id: 10, name: "Ivan Petrov", login: "ipetrov" },
          { id: 11, name: "Ivan Sidorov", login: "isidorov" },
          { id: 13, name: "Vladimir Ivanov", login: "vlad" },
        ],
      },
    ]);
    expect(resolved.changes).toEqual({});
    expect(resolved.diff).toEqual([]);
  });

  test("refuses a name that matches no member, with the members", async () => {
    const { resolve } = setup();
    const resolved = await resolve({ assignee: "Zed" });
    expect(resolved.refusals).toEqual([
      {
        field: "assignee",
        given: "Zed",
        kind: "unknown",
        valid: [
          { id: 12, name: "Anna Smith" },
          { id: 10, name: "Ivan Petrov" },
          { id: 11, name: "Ivan Sidorov" },
          { id: 13, name: "Vladimir Ivanov" },
        ],
      },
    ]);
  });

  test('takes "me" as the key\'s user', async () => {
    const { resolve } = setup();
    const resolved = await resolve({ assignee: "me" });
    expect(resolved.picks[0]).toMatchObject({
      id: 12,
      name: "Anna Smith",
      login: "asmith",
      by: "me",
    });
    expect(resolved.changes).toEqual({ assigned_to_id: 12 });
  });

  test('refuses "me" when the key\'s user is not a member', async () => {
    const { resolve } = setup(
      false,
      PEOPLE.filter(({ id }) => id !== 12),
    );
    const resolved = await resolve({ assignee: "me" });
    expect(resolved.refusals).toEqual([{ field: "assignee", given: "me", kind: "not_member" }]);
    expect(resolved).toMatchObject({ picks: [], changes: {} });
  });

  test("checks no login of a non-admin key in a project with more members than it looks up", async () => {
    const many = [
      ...PEOPLE,
      ...Array.from({ length: MAX_LOGIN_LOOKUPS }, (_, at) => ({
        id: 200 + at,
        name: `Member ${at}`,
        login: `m${at}`,
      })),
    ];
    const { resolve, sent } = setup(false, many);
    const resolved = await resolve({ assignee: "isidorov" });
    expect(resolved.refusals[0]).toMatchObject({ kind: "unknown", more: many.length - 25 });
    expect(resolved.logins_checked).toBe(false);
    expect(sent.filter((line) => /^GET \/users\/\d+\.json$/.test(line))).toEqual([]);
  });

  test("null unassigns", async () => {
    const { resolve } = setup();
    const resolved = await resolve({ assignee: null });
    expect(resolved.diff).toEqual([]);
    expect(resolved.changes).toEqual({});
  });
});

describe("statuses", () => {
  test("takes a status the workflow allows", async () => {
    const { resolve } = setup();
    const resolved = await resolve({ status: "in progress" });
    expect(resolved.changes).toEqual({ status_id: 2 });
    expect(resolved.diff).toEqual([
      { field: "status", from: { id: 1, name: "New" }, to: { id: 2, name: "In Progress" } },
    ]);
  });

  test("refuses a transition the workflow forbids, with the allowed statuses", async () => {
    const { resolve } = setup();
    const resolved = await resolve({ status: "Closed" });
    expect(resolved.refusals).toEqual([
      {
        field: "status",
        given: "Closed",
        kind: "transition_not_allowed",
        allowed: [{ id: 2, name: "In Progress" }],
      },
    ]);
    expect(resolved.changes).toEqual({});
  });

  test("refuses an unknown status with the allowed ones", async () => {
    const { resolve } = setup();
    const resolved = await resolve({ status: "Done" });
    expect(resolved.refusals).toEqual([
      {
        field: "status",
        given: "Done",
        kind: "unknown",
        valid: [{ id: 2, name: "In Progress" }],
      },
    ]);
  });

  test("leaves out a status the issue already has", async () => {
    const { resolve } = setup();
    const resolved = await resolve({ status: "New" });
    expect(resolved).toMatchObject({ diff: [], refusals: [], changes: {} });
  });
});

describe("other names", () => {
  test("take a single partial match and refuse several", async () => {
    const { resolve } = setup();
    const resolved = await resolve({ tracker: "feat", priority: "hi", category: "Front" });
    expect(resolved.changes).toEqual({ tracker_id: 2, category_id: 41 });
    expect(resolved.refusals).toEqual([
      {
        field: "priority",
        given: "hi",
        kind: "ambiguous",
        candidates: [
          { id: 3, name: "High" },
          { id: 4, name: "Higher" },
        ],
      },
    ]);
  });

  test("take an exact name over a partial one", async () => {
    const { resolve } = setup();
    const resolved = await resolve({ priority: "High" });
    expect(resolved.changes).toEqual({ priority_id: 3 });
  });

  test("match only open versions, and null clears one", async () => {
    const { resolve } = setup();
    expect((await resolve({ target_version: "1.1" })).changes).toEqual({ fixed_version_id: 31 });
    expect((await resolve({ target_version: "0.9" })).refusals).toEqual([
      {
        field: "target_version",
        given: "0.9",
        kind: "unknown",
        valid: [
          { id: 30, name: "1.0" },
          { id: 31, name: "1.1" },
        ],
      },
    ]);
    const cleared = await resolve({ target_version: null });
    expect(cleared.changes).toEqual({ fixed_version_id: null });
    expect(cleared.diff).toEqual([
      { field: "target_version", from: { id: 30, name: "1.0" }, to: null },
    ]);
  });
});

describe("custom fields", () => {
  test("with an admin key, match values by name against the definitions", async () => {
    const { resolve } = setup(true);
    const resolved = await resolve({
      custom_fields: { severity: "major", Reviewer: "Ivan Petrov", Labels: ["ui", "API"] },
    });
    expect(resolved.custom_fields_from).toBe("definitions");
    expect(resolved.refusals).toEqual([]);
    expect(resolved.changes.custom_fields).toEqual([
      { id: 5, value: "Major" },
      { id: 6, value: "10" },
      { id: 7, value: ["ui", "api"] },
    ]);
    expect(resolved.picks).toEqual([
      {
        field: "custom_field",
        custom_field: { id: 6, name: "Reviewer" },
        given: "Ivan Petrov",
        id: 10,
        name: "Ivan Petrov",
        login: "ipetrov",
        by: "name",
      },
    ]);
    expect(resolved.diff).toEqual([
      {
        field: "custom_field",
        custom_field: { id: 5, name: "Severity" },
        from: { id: "Minor", name: "Minor" },
        to: { id: "Major", name: "Major" },
      },
      {
        field: "custom_field",
        custom_field: { id: 6, name: "Reviewer" },
        from: null,
        to: { id: "10", name: "Ivan Petrov", login: "ipetrov" },
      },
      {
        field: "custom_field",
        custom_field: { id: 7, name: "Labels" },
        from: [{ id: "ui", name: "ui" }],
        to: [
          { id: "ui", name: "ui" },
          { id: "api", name: "api" },
        ],
      },
    ]);
  });

  test("with an admin key, refuse an unknown value, several values in a single field, and an unknown field", async () => {
    const { resolve } = setup(true);
    const resolved = await resolve({
      custom_fields: { Severity: "Huge", Reviewer: "Ivan", Labels: ["ui"], Size: "XL" },
    });
    expect(resolved.refusals).toEqual([
      {
        field: "custom_field",
        custom_field: { id: 5, name: "Severity" },
        given: "Huge",
        kind: "unknown",
        valid: [
          { id: "Minor", name: "Minor" },
          { id: "Major", name: "Major" },
          { id: "Critical", name: "Critical" },
        ],
      },
      expect.objectContaining({
        custom_field: { id: 6, name: "Reviewer" },
        given: "Ivan",
        kind: "ambiguous",
      }),
      {
        field: "custom_field",
        given: "Size",
        kind: "unknown",
        valid: [
          { id: 5, name: "Severity" },
          { id: 6, name: "Reviewer" },
          { id: 7, name: "Labels" },
        ],
      },
    ]);
    const single = await resolve({ custom_fields: { Severity: ["Minor", "Major"] } });
    expect(single.refusals).toEqual([
      {
        field: "custom_field",
        custom_field: { id: 5, name: "Severity" },
        given: "Minor, Major",
        kind: "not_multiple",
      },
    ]);
  });

  test("without an admin key, take field names from the issue and values as given", async () => {
    const { resolve, sent } = setup(false);
    const resolved = await resolve({ custom_fields: { Severity: "anything", Reviewer: "Ivan" } });
    expect(resolved.custom_fields_from).toBe("issue");
    expect(resolved.refusals).toEqual([]);
    expect(resolved.changes.custom_fields).toEqual([
      { id: 5, value: "anything" },
      { id: 6, value: "Ivan" },
    ]);
    expect(resolved.diff[0]).toEqual({
      field: "custom_field",
      custom_field: { id: 5, name: "Severity" },
      from: { id: "Minor", name: null },
      to: { id: "anything", name: null },
    });
    expect(sent).not.toContain("GET /custom_fields.json");
  });

  test("refuse two names for the same field", async () => {
    const { resolve } = setup(true);
    const resolved = await resolve({ custom_fields: { Severity: "Major", severity: "Critical" } });
    expect(resolved.refusals).toEqual([
      {
        field: "custom_field",
        custom_field: { id: 5, name: "Severity" },
        given: "severity",
        kind: "duplicate",
        same_as: "Severity",
      },
    ]);
    expect(resolved.changes.custom_fields).toEqual([{ id: 5, value: "Major" }]);
  });

  test('null or "" clears a field', async () => {
    const { resolve } = setup(true);
    const resolved = await resolve({ custom_fields: { Severity: "", Labels: null } });
    expect(resolved.changes.custom_fields).toEqual([
      { id: 5, value: "" },
      { id: 7, value: [] },
    ]);
  });
});

test("sends only GET requests", async () => {
  const { resolve, sent } = setup(true);
  await resolve({
    status: "Closed",
    tracker: "Feature",
    assignee: "me",
    target_version: "1.1",
    category: "Backend",
    custom_fields: { Severity: "Major" },
  });
  expect(sent.length).toBeGreaterThan(0);
  expect(sent.filter((line) => !line.startsWith("GET "))).toEqual([]);
});

describe("issues_propose_update", () => {
  test("is listed in read-only mode and returns the changes issues_update takes", async () => {
    const { config } = setup();
    const tools = createRedmineTools({ ...config, access: "read-only" });
    expect(tools.tools.map(({ name }) => name)).toContain("issues_propose_update");
    const result = await tools.call("issues_propose_update", {
      issue_id: 7,
      status: "In Progress",
      assignee: "Sidorov",
      subject: "Login fails on Safari",
      notes: "Taking this.",
    });
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toMatchObject({
      issue: { id: 7, subject: "Login fails", project: { id: 1, name: "Web" } },
      diff: [
        { field: "subject", from: "Login fails", to: "Login fails on Safari" },
        { field: "status", from: { id: 1, name: "New" }, to: { id: 2, name: "In Progress" } },
        expect.objectContaining({ field: "assignee" }),
      ],
      refusals: [],
      changes: {
        status_id: 2,
        assigned_to_id: 11,
        subject: "Login fails on Safari",
        notes: "Taking this.",
      },
    });
  });

  test("returns refusals as data, not as an error", async () => {
    const { config } = setup();
    const tools = createRedmineTools(config);
    const result = await tools.call("issues_propose_update", { issue_id: 7, status: "Closed" });
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toMatchObject({
      refusals: [{ field: "status", kind: "transition_not_allowed" }],
      changes: {},
    });
  });
});
