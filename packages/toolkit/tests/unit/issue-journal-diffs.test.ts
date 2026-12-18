import { expect, test } from "vite-plus/test";
import { createRedmineTools } from "../../src/index.ts";

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });

const ISSUE = {
  id: 7,
  project: { id: 1, name: "Web" },
  tracker: { id: 1, name: "Bug" },
  status: { id: 2, name: "In Progress", is_closed: false },
  priority: { id: 2, name: "Normal" },
  author: { id: 1, name: "Redmine Admin" },
  subject: "Login fails",
  description: "Steps",
  start_date: null,
  due_date: null,
  estimated_hours: null,
  total_estimated_hours: null,
  closed_on: null,
  done_ratio: 0,
  is_private: false,
  created_on: "2026-10-01T10:00:00Z",
  updated_on: "2026-10-02T10:00:00Z",
};

function journal(details: Array<object>) {
  return {
    id: 81,
    user: { id: 1, name: "Redmine Admin" },
    notes: "",
    created_on: "2026-10-02T10:00:00Z",
    updated_on: "2026-10-02T10:00:00Z",
    private_notes: false,
    details,
  };
}

async function issueWith(details: Array<object>) {
  const { call } = createRedmineTools({
    baseUrl: "http://redmine.test",
    auth: { apiKey: "test-key" },
    fetch: async () => json({ issue: { ...ISSUE, journals: [journal(details)] } }),
  });
  const result = await call("issues_get", { issue_id: 7, include: ["journals"] });
  expect(result.isError, JSON.stringify(result.content)).toBeFalsy();
  return result.structuredContent;
}

const lines = (label: string) =>
  Array.from({ length: 40 }, (_, n) => `${label} line ${n}: ${"some text ".repeat(8)}`);

test("a long description edit comes as a line diff in place of old_value and new_value", async () => {
  const before = lines("Step");
  const after = before.with(20, "Step line 20: changed");
  const issue = await issueWith([
    {
      property: "attr",
      name: "description",
      old_value: before.join("\r\n"),
      new_value: after.join("\r\n"),
    },
  ]);
  expect(issue).toHaveProperty("journals.0.details.0", {
    property: "attr",
    name: "description",
    diff: [
      "@@ line 20 @@",
      `  ${before[19]}`,
      `- ${before[20]}`,
      "+ Step line 20: changed",
      `  ${before[21]}`,
    ].join("\n"),
  });
});

test("short single-line changes keep old_value and new_value beside a diffed one", async () => {
  const short = [
    { property: "attr", name: "status_id", old_value: "1", new_value: "2" },
    { property: "attr", name: "description", old_value: "Steps", new_value: "Steps to reproduce" },
    { property: "cf", name: "3", old_value: "a", new_value: "b" },
  ];
  const issue = await issueWith([
    ...short,
    { property: "cf", name: "4", old_value: "one\ntwo", new_value: "one\n2" },
  ]);
  expect(issue).toHaveProperty("journals.0.details", [
    ...short,
    { property: "cf", name: "4", diff: "@@ line 1 @@\n  one\n- two\n+ 2" },
  ]);
});

test("a multi-line custom field change comes as a line diff", async () => {
  const issue = await issueWith([
    { property: "cf", name: "3", old_value: "one\ntwo\nthree", new_value: "one\n2\nthree" },
  ]);
  expect(issue).toHaveProperty("journals.0.details.0", {
    property: "cf",
    name: "3",
    diff: "@@ line 1 @@\n  one\n- two\n+ 2\n  three",
  });
});

test("a long diff comes cut, beside journal_uri, the journal whose text holds every line of it", async () => {
  const [old, next] = [lines("Old"), lines("New")];
  const details = [
    {
      property: "attr",
      name: "description",
      old_value: old.join("\n"),
      new_value: next.join("\n"),
    },
  ];
  const issue = await issueWith(details);
  expect(issue).toHaveProperty("journals.0.details.0", {
    property: "attr",
    name: "description",
    diff: expect.stringMatching(/^@@ line 1 @@\n- Old line 0: [^]{900,1100}$/),
    journal_uri: "redmine://issues/7/journals/81",
  });
  const { call } = createRedmineTools({
    baseUrl: "http://redmine.test",
    auth: { apiKey: "test-key" },
    fetch: async () => json({ issue: { ...ISSUE, journals: [journal(details)] } }),
  });
  const read = await call("text_read", { uri: "redmine://issues/7/journals/81" });
  const whole = ["@@ line 1 @@", ...old.map((l) => `- ${l}`), ...next.map((l) => `+ ${l}`)];
  expect(read.structuredContent).toHaveProperty(
    "text",
    expect.stringContaining(whole.map((line) => `  ${line}`).join("\n")),
  );
});

test("a short diff carries no journal_uri", async () => {
  const issue = await issueWith([
    { property: "cf", name: "3", old_value: "one\ntwo", new_value: "one\n2" },
  ]);
  expect(issue).not.toHaveProperty("journals.0.details.0.journal_uri");
});

test("diffs journals before fitting them to the result budget", async () => {
  const before = lines("Step").join("\n");
  const journals = Array.from({ length: 8 }, (_, n) => ({
    ...journal([
      {
        property: "attr",
        name: "description",
        old_value: before,
        new_value: `${before}\nEdit ${n}`,
      },
    ]),
    id: 81 + n,
  }));
  expect(JSON.stringify(journals).length).toBeGreaterThan(32_000);
  const { call } = createRedmineTools({
    baseUrl: "http://redmine.test",
    auth: { apiKey: "test-key" },
    fetch: async () => json({ issue: { ...ISSUE, journals } }),
  });
  const result = await call("issues_get", { issue_id: 7, include: ["journals"] });
  expect(result.structuredContent).toMatchObject({ journals_omitted: 0 });
  expect(result.structuredContent).toHaveProperty("journals.length", 8);
});
