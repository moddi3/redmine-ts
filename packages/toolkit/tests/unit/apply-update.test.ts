import { describe, expect, test } from "vite-plus/test";
import { createRedmineTools } from "../../src/index.ts";
import type { CallToolResult, JsonObject } from "../../src/index.ts";
import { isJsonObject } from "../../src/json.ts";
import { setup } from "./fake-redmine.ts";
import type { FakeOptions } from "./fake-redmine.ts";

function apply(options: FakeOptions & { access?: "full" | "no-delete" | "read-only" } = {}) {
  const fake = setup(options);
  const tools = createRedmineTools({ ...fake.config, access: options.access ?? "no-delete" });
  return {
    ...fake,
    tools,
    call: (args: JsonObject) => tools.call("issues_apply_update", { issue_id: 7, ...args }),
  };
}

function texts(result: CallToolResult): Array<string> {
  return result.content.flatMap((block) => (block.type === "text" ? [block.text] : []));
}

function errorData(result: CallToolResult): JsonObject {
  const data: unknown = JSON.parse(texts(result).at(-1) ?? "null");
  return isJsonObject(data) ? data : {};
}

const MANY = Array.from({ length: 25 }, (_, at) => ({
  id: 200 + at,
  name: `Member ${at}`,
  login: `m${at}`,
}));

describe("refusals", () => {
  test.each([
    [
      "several matching people",
      {},
      { assignee: "Ivan" },
      'assignee: "Ivan" matches several: "Ivan Petrov" (ipetrov, 10), "Ivan Sidorov" (isidorov, 11), "Vladimir Ivanov" (vlad, 13). Pass names from these lists. people_find returns the ids of people by name.',
      "ambiguous",
    ],
    [
      "an unknown status",
      {},
      { status: "Done" },
      'status: "Done" matches none. Valid: "In Progress" (2). Pass names from these lists.',
      "unknown",
    ],
    [
      "a forbidden transition",
      {},
      { status: "Closed" },
      'status: "Closed" is a status the workflow does not allow. Allowed: "In Progress" (2). Pass names from these lists.',
      "transition_not_allowed",
    ],
    [
      "several values in a single-value field",
      { admin: true },
      { custom_fields: { Severity: ["Minor", "Major"] } },
      'Custom field "Severity": "Minor, Major" gives several values to a field that takes one.',
      "not_multiple",
    ],
    [
      "a one-word name while logins were not all read",
      { members: [{ id: 20, name: "Anna", login: "anna1" }, ...MANY] },
      { assignee: "anna" },
      'assignee: "anna" is one word, and the members\' logins could not all be read, so it may be another member\'s login. Members whose name matches: "Anna" (anna1, 20). Pass one\'s id. people_find returns the ids of people by name.',
      "login_unchecked",
    ],
    [
      "a one-word name that matches no name while logins were not all read",
      { members: [{ id: 20, name: "Anna", login: "anna1" }, ...MANY] },
      { assignee: "ipetrov" },
      "assignee: \"ipetrov\" is one word, and the members' logins could not all be read, so it may be another member's login. No member's name matches it. Pass the person's id. people_find returns the ids of people by name.",
      "login_unchecked",
    ],
    [
      "the id of a user who is not a member",
      { members: [{ id: 20, name: "Anna", login: "anna1" }] },
      { assignee: 99 },
      'assignee: 99 matches none. Valid: "Anna" (20). Pass names from these lists. people_find returns the ids of people by name.',
      "unknown",
    ],
    [
      '"me" when the key\'s user is not a member',
      { members: [{ id: 20, name: "Anna", login: "anna1" }] },
      { assignee: "me" },
      'assignee: "me" is the key\'s user, who is not a member of the project. people_find returns the ids of people by name.',
      "not_member",
    ],
    [
      "two names for one custom field",
      { admin: true },
      { custom_fields: { Severity: "Minor", severity: "Major" } },
      'Custom field "Severity": "severity" names the same field as "Severity".',
      "duplicate",
    ],
  ])("refuses %s as an error and writes nothing", async (_, options, args, line, kind) => {
    const { call, sent, updates } = apply(options);
    const result = await call({ ...args, notes: "Taking this." });
    expect(result.isError).toBe(true);
    expect(texts(result)[0]).toBe(`Nothing was changed on issue 7. ${line}`);
    expect(errorData(result)).toMatchObject({
      kind: "names_refused",
      issue_id: 7,
      refusals: [{ kind }],
    });
    expect(updates).toEqual([]);
    expect(sent.filter((line) => !line.startsWith("GET "))).toEqual([]);
  });

  test("lists every refusal, and writes none of the names that resolved", async () => {
    const { call, updates } = apply({ admin: true });
    const result = await call({
      status: "Closed",
      assignee: "Zed",
      priority: "High",
      custom_fields: { Severity: "Huge" },
    });
    expect(result.isError).toBe(true);
    expect(texts(result)[0]).toBe(
      [
        "Nothing was changed on issue 7.",
        'status: "Closed" is a status the workflow does not allow. Allowed: "In Progress" (2).',
        'assignee: "Zed" matches none. Valid: "Anna Smith" (12), "Ivan Petrov" (10), "Ivan Sidorov" (11), "Vladimir Ivanov" (13).',
        'Custom field "Severity": "Huge" matches none. Valid: "Minor" (Minor), "Major" (Major), "Critical" (Critical).',
        "Pass names from these lists.",
        "people_find returns the ids of people by name.",
      ].join(" "),
    );
    expect(errorData(result)).toMatchObject({
      refusals: [
        { field: "status", kind: "transition_not_allowed" },
        { field: "assignee", kind: "unknown" },
        {
          field: "custom_field",
          kind: "unknown",
          valid: [{ name: "Minor" }, { name: "Major" }, { name: "Critical" }],
        },
      ],
    });
    expect(updates).toEqual([]);
  });
});

describe("writes", () => {
  test("sends one update with the resolved ids, subject and notes, and returns the journal", async () => {
    const { call, updates } = apply({ admin: true });
    const result = await call({
      status: "in progress",
      assignee: "isidorov",
      custom_fields: { Severity: "major" },
      subject: "Login fails on Safari",
      notes: "Taking this.",
    });
    expect(result.isError).toBeUndefined();
    expect(updates).toEqual([
      {
        status_id: 2,
        assigned_to_id: 11,
        custom_fields: [{ id: 5, value: "Major" }],
        subject: "Login fails on Safari",
        notes: "Taking this.",
      },
    ]);
    expect(result.structuredContent).toEqual({
      ok: true,
      issue: { id: 7, subject: "Login fails on Safari", project: { id: 1, name: "Web" } },
      diff: [
        { field: "subject", from: "Login fails", to: "Login fails on Safari" },
        { field: "status", from: { id: 1, name: "New" }, to: { id: 2, name: "In Progress" } },
        {
          field: "assignee",
          from: null,
          to: { id: 11, name: "Ivan Sidorov", login: "isidorov" },
        },
        {
          field: "custom_field",
          custom_field: { id: 5, name: "Severity" },
          from: { id: "Minor", name: "Minor" },
          to: { id: "Major", name: "Major" },
        },
      ],
      picks: [
        {
          field: "assignee",
          given: "isidorov",
          id: 11,
          name: "Ivan Sidorov",
          login: "isidorov",
          by: "login",
        },
      ],
      journal: { id: 500, note: 1 },
      custom_fields_from: "definitions",
      warning: expect.stringContaining("written by Redmine users"),
    });
  });

  test("sends nothing when nothing changes", async () => {
    const { call, sent } = apply();
    const result = await call({ status: "New", subject: "Login fails" });
    expect(result.structuredContent).toMatchObject({ ok: true, diff: [] });
    expect(sent.filter((line) => !line.startsWith("GET "))).toEqual([]);
  });

  test("sends notes alone in one update and returns their journal", async () => {
    const { call, sent, updates } = apply();
    const result = await call({ notes: "Seen on Safari 18 too." });
    expect(updates).toEqual([{ notes: "Seen on Safari 18 too." }]);
    expect(sent.filter((line) => line.startsWith("PUT "))).toEqual(["PUT /issues/7.json"]);
    expect(result.structuredContent).toMatchObject({
      ok: true,
      diff: [],
      journal: { id: 500, note: 1 },
    });
    expect(result.structuredContent).not.toHaveProperty("not_applied");
  });

  test("moves a change Redmine saved without applying from diff to not_applied", async () => {
    const { call, updates } = apply({ admin: true, dropped: ["status_id", "custom_fields"] });
    const result = await call({
      status: "in progress",
      assignee: "isidorov",
      custom_fields: { Severity: "major" },
      notes: "Taking this.",
    });
    expect(result.isError).toBeUndefined();
    expect(updates).toHaveLength(1);
    const message =
      'Saved, but Redmine did not apply: status (is "New"), custom field "Severity" (is "Minor").';
    expect(result.structuredContent).toMatchObject({
      message,
      ok: true,
      issue: { id: 7, subject: "Login fails" },
      diff: [{ field: "assignee", to: { id: 11, name: "Ivan Sidorov", login: "isidorov" } }],
      not_applied: [
        {
          field: "status",
          wanted: { id: 2, name: "In Progress" },
          actual: { id: 1, name: "New" },
        },
        {
          field: "custom_field",
          custom_field: { id: 5, name: "Severity" },
          wanted: { id: "Major", name: "Major" },
          actual: { id: "Minor", name: "Minor" },
        },
      ],
      journal: { id: 500, note: 1 },
    });
    expect(result.structuredContent).toHaveProperty("diff.length", 1);
    expect(Object.keys(result.structuredContent ?? {}).slice(0, 2)).toEqual(["warning", "message"]);
  });

  test("returns ok: false when Redmine drops notes sent alone", async () => {
    const { call, updates } = apply({ dropped: ["notes"] });
    const result = await call({ notes: "Seen on Safari 18 too." });
    expect(updates).toEqual([{ notes: "Seen on Safari 18 too." }]);
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toMatchObject({
      message:
        "Redmine answered success but applied none of the update: notes (no new journal holds them).",
      ok: false,
      diff: [],
      not_applied: [{ field: "notes", wanted: "Seen on Safari 18 too." }],
    });
    expect(result.structuredContent).not.toHaveProperty("journal");
  });

  test("reports notes Redmine dropped beside a change it applied", async () => {
    const { call } = apply({ dropped: ["notes"] });
    const result = await call({ priority: "High", notes: "Raising it." });
    expect(result.structuredContent).toMatchObject({
      message: "Saved, but Redmine did not apply: notes (no new journal holds them).",
      ok: true,
      diff: [{ field: "priority", to: { id: 3, name: "High" } }],
      not_applied: [{ field: "notes", wanted: "Raising it." }],
    });
    expect(result.structuredContent).not.toHaveProperty("journal");
  });

  test("counts notes as saved when two new journals hold them, and names no journal", async () => {
    const { call } = apply({ twice: true });
    const result = await call({ notes: "Seen on Safari 18 too." });
    expect(result.structuredContent).toMatchObject({ ok: true, diff: [] });
    for (const key of ["message", "not_applied", "journal", "unverified"]) {
      expect(result.structuredContent).not.toHaveProperty(key);
    }
  });

  test("returns ok: false when Redmine applies none of the changes", async () => {
    const { call } = apply({ dropped: ["priority_id"] });
    const result = await call({ priority: "High" });
    expect(result.structuredContent).toMatchObject({
      message: 'Redmine answered success but applied none of the update: priority (is "Normal").',
      ok: false,
      diff: [],
      not_applied: [{ field: "priority", actual: { id: 2, name: "Normal" } }],
    });
  });

  test("treats notes that are only whitespace as absent", async () => {
    const alone = apply();
    expect((await alone.call({ notes: " \n " })).structuredContent).toMatchObject({ ok: true });
    expect(alone.updates).toEqual([]);
    const beside = apply();
    const result = await beside.call({ priority: "High", notes: "  " });
    expect(beside.updates).toEqual([{ priority_id: 3 }]);
    expect(result.structuredContent).not.toHaveProperty("not_applied");
  });

  test("says the notes are unchecked when the journals could not be read before the write", async () => {
    const fake = setup();
    let wrote = false;
    const fetch: typeof globalThis.fetch = async (input, init) => {
      const request = new Request(input, init);
      wrote ||= request.method === "PUT";
      return !wrote && request.url.includes("include=journals")
        ? new Response("{}", { status: 500, headers: { "content-type": "application/json" } })
        : fake.config.fetch(request);
    };
    const tools = createRedmineTools({ ...fake.config, fetch, access: "no-delete", retry: false });
    const result = await tools.call("issues_apply_update", { issue_id: 7, notes: "Taking this." });
    expect(fake.updates).toEqual([{ notes: "Taking this." }]);
    expect(result.structuredContent).toMatchObject({
      message:
        "Saved, but reading the journals back failed, so whether Redmine kept the notes is unchecked.",
      ok: true,
      unverified: true,
    });
    expect(result.structuredContent).not.toHaveProperty("not_applied");
  });

  test("says the update is unverified when reading the issue back fails", async () => {
    const fake = setup();
    let wrote = false;
    const fetch: typeof globalThis.fetch = async (input, init) => {
      const request = new Request(input, init);
      wrote ||= request.method === "PUT";
      return wrote && request.method === "GET"
        ? new Response("{}", { status: 404, headers: { "content-type": "application/json" } })
        : fake.config.fetch(request);
    };
    const tools = createRedmineTools({ ...fake.config, fetch, access: "no-delete" });
    const result = await tools.call("issues_apply_update", { issue_id: 7, status: "In Progress" });
    expect(result.isError).toBeUndefined();
    expect(fake.updates).toEqual([{ status_id: 2 }]);
    expect(result.structuredContent).toMatchObject({
      message: "Saved, but reading the issue back failed, so diff lists what was sent, unchecked.",
      ok: true,
      unverified: true,
      diff: [{ field: "status", to: { id: 2, name: "In Progress" } }],
    });
  });

  test("returns Redmine's messages when it answers 422", async () => {
    const { call } = apply({ updateErrors: ["Severity is not included in the list"] });
    const result = await call({ custom_fields: { Severity: "Huge" } });
    expect(result.isError).toBe(true);
    expect(texts(result)[0]).toBe(
      "Redmine rejected issues_apply_update: Severity is not included in the list. Fix those fields and call again.",
    );
  });
});

describe("access", () => {
  test("is listed in no-delete and full, and hidden and refused in read-only before any request", async () => {
    for (const access of ["no-delete", "full"] as const) {
      expect(apply({ access }).tools.tools.map(({ name }) => name)).toContain(
        "issues_apply_update",
      );
    }
    const { tools, call, sent } = apply({ access: "read-only" });
    expect(tools.tools.map(({ name }) => name)).not.toContain("issues_apply_update");
    const result = await call({ status: "In Progress" });
    expect(result.isError).toBe(true);
    expect(texts(result)[0]).toContain('"read-only" access mode refuses');
    expect(sent).toEqual([]);
  });
});
