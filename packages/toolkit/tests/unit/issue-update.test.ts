import { createRedmine } from "@redmine-ts/sdk";
import { describe, expect, test } from "vite-plus/test";
import { createRedmineTools } from "../../src/index.ts";
import {
  createLookups,
  MAX_LOGIN_LOOKUPS,
  MAX_MEMBERS,
  resolveIssueUpdate,
} from "../../src/workflows.ts";
import type { IssueUpdateByName } from "../../src/workflows.ts";

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

interface Person {
  id: number;
  name: string;
  login: string;
  locked?: boolean;
}

const PEOPLE: Array<Person> = [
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

/** "Anna" and Bob Kay, whose login is "anna". */
const ANNAS: Array<Person> = [
  { id: 20, name: "Anna", login: "anna1" },
  { id: 21, name: "Bob Kay", login: "anna" },
];

/** A member whose login, "ivan", sorts after the logins of `others`, which hold "ivan" too. */
const BOB_IVAN: Person = { id: 30, name: "Bob Kay", login: "ivan" };

const filler = (count: number): Array<Person> =>
  Array.from({ length: count }, (_, at) => ({
    id: 200 + at,
    name: `Member ${at}`,
    login: `m${at}`,
  }));

const others = (count: number): Array<Person> =>
  Array.from({ length: count }, (_, at) => ({
    id: 1000 + at,
    name: `Other ${at}`,
    login: `aivan${String(at).padStart(3, "0")}`,
  }));

function routes(
  admin: boolean,
  members: Array<Person>,
  everyone: Array<Person>,
): Map<string, Route> {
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
        // As Redmine does: active users whose login or name holds name, by login, at most 100 a page.
        const name = (url.searchParams.get("name") ?? "").toLowerCase();
        const offset = Number(url.searchParams.get("offset") ?? 0);
        const limit = Math.min(100, Number(url.searchParams.get("limit") ?? 25));
        const users = everyone
          .filter(
            (person) =>
              !person.locked &&
              [person.login, person.name].some((text) => text.toLowerCase().includes(name)),
          )
          .sort((a, b) => a.login.localeCompare(b.login));
        return json({
          users: users.slice(offset, offset + limit).map(user),
          total_count: users.length,
          offset,
          limit,
        });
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

function user({ id, name, login, locked }: Person) {
  const [firstname = "", lastname = ""] = name.split(" ");
  return { id, login, firstname, lastname, status: locked ? 3 : 1 };
}

/** `others` are users outside the project. */
function setup(admin = false, members = PEOPLE, others: Array<Person> = []) {
  const everyone = [...members, ...others];
  const table = routes(admin, members, everyone);
  const sent: Array<string> = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    sent.push(`${request.method} ${url.pathname}`);
    const person = /^\/users\/(\d+)\.json$/.exec(url.pathname);
    if (person !== null) {
      const found = everyone.find(({ id }) => id === Number(person[1]));
      // A key without admin rights gets 404 for a locked user.
      return found === undefined || (found.locked && !admin)
        ? json({}, 404)
        : json({ user: user(found) });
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

  test("with a member key, reads every login in a project of 25 members", async () => {
    const { resolve } = setup(false, [...ANNAS, ...filler(MAX_LOGIN_LOOKUPS - ANNAS.length)]);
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
  });

  test("with a member key, refuses a one-word name in a project of 26 members and takes a full name", async () => {
    const { resolve, sent } = setup(false, [
      ...ANNAS,
      ...filler(MAX_LOGIN_LOOKUPS + 1 - ANNAS.length),
    ]);
    const resolved = await resolve({ assignee: "anna" });
    expect(resolved.refusals).toEqual([
      {
        field: "assignee",
        given: "anna",
        kind: "login_unchecked",
        candidates: [{ id: 20, name: "Anna", login: "anna1" }],
      },
    ]);
    expect(resolved.picks).toEqual([]);
    expect(sent.filter((line) => /^GET \/users\/\d+\.json$/.test(line))).toEqual([
      "GET /users/20.json",
    ]);
    const full = await resolve({ assignee: "Bob Kay" });
    expect(full.picks[0]).toMatchObject({ id: 21, login: "anna", by: "name" });
  });

  test("with an admin key, pages through the users that match until the exact login", async () => {
    const { resolve, sent } = setup(true, [...PEOPLE, BOB_IVAN], others(150));
    const resolved = await resolve({ assignee: "ivan" });
    expect(resolved.refusals).toEqual([]);
    expect(resolved.picks[0]).toMatchObject({ id: 30, login: "ivan", by: "login" });
    expect(sent.filter((line) => line === "GET /users.json")).toHaveLength(2);
  });

  test("with an admin key, refuses a one-word name when more than 500 users match before the login", async () => {
    const { resolve, sent } = setup(true, [...PEOPLE, BOB_IVAN], others(600));
    const resolved = await resolve({ assignee: "ivan" });
    expect(resolved.refusals).toEqual([
      {
        field: "assignee",
        given: "ivan",
        kind: "login_unchecked",
        candidates: expect.arrayContaining([
          { id: 10, name: "Ivan Petrov", login: "ipetrov" },
          { id: 11, name: "Ivan Sidorov", login: "isidorov" },
        ]),
      },
    ]);
    expect(sent.filter((line) => line === "GET /users.json")).toHaveLength(5);
  });

  test.each([false, true])(
    "skips a locked member, so a locked exact name gives way to a partial match (admin key: %s)",
    async (admin) => {
      const { resolve } = setup(admin, [
        ...PEOPLE,
        { id: 20, name: "Anna", login: "anna1", locked: true },
      ]);
      const resolved = await resolve({ assignee: "Anna" });
      expect(resolved.refusals).toEqual([]);
      expect(resolved.picks[0]).toMatchObject({ id: 12, name: "Anna Smith", by: "partial" });
    },
  );

  test('takes "me" when the project has more members than it searches', async () => {
    const { resolve } = setup(false, filler(501));
    const resolved = await resolve({ assignee: "me" });
    expect(resolved).toMatchObject({
      more_members: true,
      refusals: [],
      picks: [{ id: 12, login: "asmith", by: "me" }],
      changes: { assigned_to_id: 12 },
    });
  });

  test("with an admin key, refuses a one-word name whose login belongs to a member past the ones searched", async () => {
    const { resolve } = setup(true, [
      { id: 20, name: "Anna", login: "anna1" },
      ...filler(MAX_MEMBERS),
      { id: 21, name: "Bob Kay", login: "anna" },
    ]);
    const resolved = await resolve({ assignee: "anna" });
    expect(resolved.more_members).toBe(true);
    expect(resolved.picks).toEqual([]);
    expect(resolved.refusals).toEqual([
      {
        field: "assignee",
        given: "anna",
        kind: "login_unchecked",
        candidates: [{ id: 20, name: "Anna", login: "anna1" }],
      },
    ]);
  });

  // Redmine shows people in the user display format it is set to. Three of them have no space in a name.
  test.each([
    {
      format: "firstname",
      people: [
        { id: 40, name: "Ivan", login: "ipetrov" },
        { id: 41, name: "Ivan", login: "isidorov" },
      ],
      given: "ipetrov",
      candidates: [],
    },
    {
      format: "lastnamefirstname",
      people: [{ id: 40, name: "PetrovIvan", login: "ipetrov" }],
      given: "PetrovIvan",
      candidates: [{ id: 40, name: "PetrovIvan", login: "ipetrov" }],
    },
  ])(
    "refuses a one-word name in the $format format with the ids to pass, and takes an id",
    async ({ people, given, candidates }) => {
      const { resolve } = setup(false, [...people, ...filler(MAX_LOGIN_LOOKUPS)]);
      const refused = await resolve({ assignee: given });
      expect(refused.refusals).toEqual([
        { field: "assignee", given, kind: "login_unchecked", candidates },
      ]);
      const picked = await resolve({ assignee: 40 });
      expect(picked.refusals).toEqual([]);
      expect(picked.picks).toEqual([
        { field: "assignee", given: 40, id: 40, name: people[0]!.name, login: "ipetrov", by: "id" },
      ]);
      expect(picked.changes).toEqual({ assigned_to_id: 40 });
    },
  );

  test("takes a login in the username format, where the name is the login, since logins are unique", async () => {
    const { resolve } = setup(false, [
      { id: 40, name: "ipetrov", login: "ipetrov" },
      { id: 41, name: "ipetrova", login: "ipetrova" },
      ...filler(MAX_LOGIN_LOOKUPS),
    ]);
    const resolved = await resolve({ assignee: "ipetrov" });
    expect(resolved.refusals).toEqual([]);
    expect(resolved.picks[0]).toMatchObject({ id: 40, login: "ipetrov", by: "login" });
  });

  test("refuses the id of a user who is not a member, listing the members", async () => {
    const { resolve } = setup(false, PEOPLE, [{ id: 99, name: "Out Sider", login: "out" }]);
    const resolved = await resolve({ assignee: 99 });
    expect(resolved.refusals[0]).toMatchObject({
      field: "assignee",
      given: 99,
      kind: "unknown",
      valid: expect.arrayContaining([{ id: 11, name: "Ivan Sidorov" }]),
    });
  });

  test("takes the id of a user past the members searched, as Redmine checks membership", async () => {
    const { resolve } = setup(false, [
      ...filler(MAX_MEMBERS),
      { id: 99, name: "Late Joiner", login: "late" },
    ]);
    const resolved = await resolve({ assignee: 99 });
    expect(resolved).toMatchObject({
      more_members: true,
      refusals: [],
      picks: [{ id: 99, name: "Late Joiner", login: "late", by: "id" }],
      changes: { assigned_to_id: 99 },
    });
  });

  test("takes a user id in a user custom field", async () => {
    const { resolve } = setup(true);
    const resolved = await resolve({ custom_fields: { Reviewer: 11 } });
    expect(resolved.refusals).toEqual([]);
    expect(resolved.picks[0]).toMatchObject({ field: "custom_field", given: 11, id: 11, by: "id" });
    expect(resolved.changes).toEqual({ custom_fields: [{ id: 6, value: "11" }] });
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
