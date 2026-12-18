import { createRedmine } from "@redmine-ts/sdk";
import { createLookups, resolveIssueUpdate } from "../../src/workflows.ts";
import type { IssueUpdateByName } from "../../src/workflows.ts";
import { isJsonObject } from "../../src/json.ts";
import type { JsonObject } from "../../src/json.ts";
const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export interface Person {
  id: number;
  name: string;
  login: string;
  locked?: boolean;
}

export const PEOPLE: Array<Person> = [
  { id: 10, name: "Ivan Petrov", login: "ipetrov" },
  { id: 11, name: "Ivan Sidorov", login: "isidorov" },
  { id: 12, name: "Anna Smith", login: "asmith" },
  { id: 13, name: "Vladimir Ivanov", login: "vlad" },
];

const STATUSES = [
  { id: 1, name: "New", is_closed: false },
  { id: 2, name: "In Progress", is_closed: false },
  { id: 3, name: "Resolved", is_closed: false },
  { id: 5, name: "Closed", is_closed: true },
];

const PRIORITIES = [
  { id: 1, name: "Low", is_default: false },
  { id: 2, name: "Normal", is_default: true },
  { id: 3, name: "High", is_default: false },
  { id: 4, name: "Higher", is_default: false },
];

const TRACKERS = [
  { id: 1, name: "Bug" },
  { id: 2, name: "Feature" },
];

const VERSIONS = [
  { id: 30, name: "1.0", status: "open", project: { id: 1, name: "Web" } },
  { id: 31, name: "1.1", status: "open", project: { id: 1, name: "Web" } },
  { id: 29, name: "0.9", status: "closed", project: { id: 1, name: "Web" } },
];

const CATEGORIES = [
  { id: 40, name: "Backend", project: { id: 1, name: "Web" } },
  { id: 41, name: "Frontend", project: { id: 1, name: "Web" } },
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

export interface FakeOptions {
  admin?: boolean;
  members?: Array<Person>;
  /** Users outside the project. */
  others?: Array<Person>;
  updateErrors?: Array<string>;
  /**
   * Fields of an update, such as "status_id", that Redmine answers 204 to and leaves as they were. With
   * "notes", it adds no journal, as for a role that may not add notes.
   */
  dropped?: Array<string>;
  /** Adds each journal twice, as when the same user sends the same notes at the same time. */
  twice?: boolean;
}

function routes(
  admin: boolean,
  members: Array<Person>,
  everyone: Array<Person>,
  issue: () => object,
) {
  const me = { id: 12, login: "asmith", firstname: "Anna", lastname: "Smith", admin };
  return new Map<string, Route>(
    Object.entries({
      "/issues/7.json": () => json({ issue: issue() }),
      "/issue_statuses.json": () => json({ issue_statuses: STATUSES }),
      "/enumerations/issue_priorities.json": () => json({ issue_priorities: PRIORITIES }),
      "/projects/1.json": () =>
        json({
          project: {
            id: 1,
            name: "Web",
            identifier: "web",
            trackers: TRACKERS,
          },
        }),
      "/projects/1/versions.json": () => json({ versions: VERSIONS, total_count: VERSIONS.length }),
      "/projects/1/issue_categories.json": () =>
        json({ issue_categories: CATEGORIES, total_count: CATEGORIES.length }),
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

/** The issue after `update`, as Redmine shows it, leaving out the `dropped` fields. */
function applied(
  issue: JsonObject,
  update: JsonObject,
  members: Array<Person>,
  dropped: Array<string>,
) {
  const next: JsonObject = { ...issue };
  const pick = (list: ReadonlyArray<{ id: number; name: string }>, id: unknown) => {
    const found = list.find((one) => one.id === id);
    return found === undefined ? undefined : { id: found.id, name: found.name };
  };
  const set = (key: string, value: JsonObject | undefined) => {
    if (value === undefined) {
      delete next[key];
    } else {
      next[key] = value;
    }
  };
  for (const [key, value] of Object.entries(update)) {
    if (dropped.includes(key)) {
      continue;
    }
    if (key === "subject" && typeof value === "string") {
      next.subject = value;
    } else if (key === "status_id") {
      set("status", pick(STATUSES, value));
    } else if (key === "tracker_id") {
      set("tracker", pick(TRACKERS, value));
    } else if (key === "priority_id") {
      set("priority", pick(PRIORITIES, value));
    } else if (key === "assigned_to_id") {
      set("assigned_to", pick(members, value));
    } else if (key === "fixed_version_id") {
      set("fixed_version", pick(VERSIONS, value));
    } else if (key === "category_id") {
      set("category", pick(CATEGORIES, value));
    } else if (key === "custom_fields" && Array.isArray(value)) {
      const values = new Map(
        value.flatMap((one) => (isJsonObject(one) ? [[one.id, one.value]] : [])),
      );
      next.custom_fields = ISSUE.custom_fields.map((field) =>
        values.has(field.id) ? { ...field, value: values.get(field.id) ?? null } : field,
      );
    }
  }
  return next;
}

export function setup({
  admin = false,
  members = PEOPLE,
  others = [],
  updateErrors,
  dropped = [],
  twice = false,
}: FakeOptions = {}) {
  const updates: Array<JsonObject> = [];
  const journals = () =>
    updates.flatMap((update, at) =>
      typeof update.notes === "string" && !dropped.includes("notes")
        ? (twice ? [500 + at, 900 + at] : [500 + at]).map((id) => ({
            id,
            user: { id: 12, name: "Anna Smith" },
            notes: update.notes,
            private_notes: false,
            created_on: "2026-10-03T10:00:00Z",
            details: [],
          }))
        : [],
    );
  const issue = () => ({
    ...updates.reduce<JsonObject>((current, update) => applied(current, update, members, dropped), {
      ...ISSUE,
    }),
    journals: journals(),
  });
  const everyone = [...members, ...others];
  const table = routes(admin, members, everyone, issue);
  const sent: Array<string> = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    sent.push(`${request.method} ${url.pathname}`);
    if (request.method === "PUT" && url.pathname === "/issues/7.json") {
      if (updateErrors !== undefined) {
        return json({ errors: updateErrors }, 422);
      }
      const body: unknown = await request.json();
      updates.push(isJsonObject(body) && isJsonObject(body.issue) ? body.issue : {});
      return new Response(null, { status: 204 });
    }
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
    updates,
    config,
    resolve: (update: Omit<IssueUpdateByName, "issue_id">) =>
      resolveIssueUpdate(rm, lookups, { issue_id: 7, ...update }),
  };
}
