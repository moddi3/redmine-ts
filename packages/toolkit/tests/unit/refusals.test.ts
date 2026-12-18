import { describe, expect, test } from "vite-plus/test";
import { createRedmineTools } from "../../src/index.ts";
import { asInput } from "../input.ts";
import MISSING_ISSUE_ID from "../missing-issue-id.json" with { type: "json" };

const refuse: typeof fetch = () => {
  throw new Error("the tools sent a request");
};

const { call } = createRedmineTools({
  baseUrl: "http://redmine.test",
  auth: { apiKey: "test-key" },
  fetch: refuse,
});

const MCP_0_10_0_REFUSALS: Array<[string, string, unknown, string, string]> = [
  [
    "a missing required field",
    "issues_get",
    {},
    MISSING_ISSUE_ID.ajv,
    '{"name":"RedmineError","message":"Invalid input: data must have required property \'issue_id\'","kind":"invalid_input","detail":"data must have required property \'issue_id\'"}',
  ],
  [
    "a wrong type",
    "issues_get",
    { issue_id: "abc" },
    "Invalid input for issues_get: data/issue_id must be integer. Nothing was sent.",
    '{"name":"RedmineError","message":"Invalid input: data/issue_id must be integer","kind":"invalid_input","detail":"data/issue_id must be integer"}',
  ],
  [
    "an unknown argument",
    "issues_get",
    { issue_id: 1, bogus: 1 },
    'Invalid input for issues_get: unknown argument "bogus"; issues_get takes issue_id, include, description_offset. Nothing was sent.',
    String.raw`{"name":"RedmineError","message":"Invalid input: unknown argument \"bogus\"; issues_get takes issue_id, include, description_offset","kind":"invalid_input","detail":"unknown argument \"bogus\"; issues_get takes issue_id, include, description_offset"}`,
  ],
  [
    "unknown arguments",
    "users_current",
    { a: 1, b: 2 },
    'Invalid input for users_current: unknown arguments "a", "b"; users_current takes include. Nothing was sent.',
    String.raw`{"name":"RedmineError","message":"Invalid input: unknown arguments \"a\", \"b\"; users_current takes include","kind":"invalid_input","detail":"unknown arguments \"a\", \"b\"; users_current takes include"}`,
  ],
  [
    "an unknown filter in where",
    "issues_list",
    { where: { nope: 1 } },
    'Invalid input for issues_list: unknown filter "nope", known filters: issue_id, project_id, subproject_id, tracker_id, status_id, priority_id, assigned_to_id, author_id, author.group, author.role, member_of_group, assigned_to_role, fixed_version_id, fixed_version.due_date, fixed_version.status, category_id, parent_id, child_id, subject, description, notes, created_on, updated_on, closed_on, start_date, due_date, estimated_hours, spent_time, done_ratio, is_private, attachment, attachment_description, watcher_id, updated_by, last_updated_by, project.status, relates, duplicates, duplicated, blocks, blocked, precedes, follows, copied_to, copied_from, any_searchable, cf_<id>. Nothing was sent.',
    String.raw`{"name":"RedmineError","message":"Invalid input: unknown filter \"nope\", known filters: issue_id, project_id, subproject_id, tracker_id, status_id, priority_id, assigned_to_id, author_id, author.group, author.role, member_of_group, assigned_to_role, fixed_version_id, fixed_version.due_date, fixed_version.status, category_id, parent_id, child_id, subject, description, notes, created_on, updated_on, closed_on, start_date, due_date, estimated_hours, spent_time, done_ratio, is_private, attachment, attachment_description, watcher_id, updated_by, last_updated_by, project.status, relates, duplicates, duplicated, blocks, blocked, precedes, follows, copied_to, copied_from, any_searchable, cf_<id>","kind":"invalid_input","detail":"unknown filter \"nope\", known filters: issue_id, project_id, subproject_id, tracker_id, status_id, priority_id, assigned_to_id, author_id, author.group, author.role, member_of_group, assigned_to_role, fixed_version_id, fixed_version.due_date, fixed_version.status, category_id, parent_id, child_id, subject, description, notes, created_on, updated_on, closed_on, start_date, due_date, estimated_hours, spent_time, done_ratio, is_private, attachment, attachment_description, watcher_id, updated_by, last_updated_by, project.status, relates, duplicates, duplicated, blocks, blocked, precedes, follows, copied_to, copied_from, any_searchable, cf_<id>"}`,
  ],
  [
    "a filter in the wrong form",
    "issues_list",
    { where: { assigned_to_id: { gte: "x" } } },
    'Invalid input for issues_list: where.assigned_to_id does not take that form. Filter by assignee. Value: id, `me` for current user and their groups. Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date. Nothing was sent.',
    '{"name":"RedmineError","message":"Invalid input: where.assigned_to_id does not take that form. Filter by assignee. Value: id, `me` for current user and their groups. Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: \\"...\\"} in Redmine\'s own syntax, such as a relative date.","kind":"invalid_input","detail":"where.assigned_to_id does not take that form. Filter by assignee. Value: id, `me` for current user and their groups. Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: \\"...\\"} in Redmine\'s own syntax, such as a relative date."}',
  ],
  [
    "a value outside an enum",
    "issues_get",
    { issue_id: 1, include: ["bogus"] },
    "Invalid input for issues_get: data/include/0 must be equal to one of the allowed values. Nothing was sent.",
    '{"name":"RedmineError","message":"Invalid input: data/include/0 must be equal to one of the allowed values","kind":"invalid_input","detail":"data/include/0 must be equal to one of the allowed values"}',
  ],
  [
    "a number above its maximum",
    "issues_list",
    { limit: 1000 },
    "Invalid input for issues_list: data/limit must be <= 100. Nothing was sent.",
    '{"name":"RedmineError","message":"Invalid input: data/limit must be <= 100","kind":"invalid_input","detail":"data/limit must be <= 100"}',
  ],
  [
    "a number below its minimum",
    "issues_list",
    { offset: -1 },
    "Invalid input for issues_list: data/offset must be >= 0. Nothing was sent.",
    '{"name":"RedmineError","message":"Invalid input: data/offset must be >= 0","kind":"invalid_input","detail":"data/offset must be >= 0"}',
  ],
  [
    "a workflow tool without a required field",
    "issue_context",
    {},
    "Invalid input for issue_context: data must have required property 'issue_id'. Nothing was sent.",
    '{"name":"RedmineError","message":"Invalid input: data must have required property \'issue_id\'","kind":"invalid_input","detail":"data must have required property \'issue_id\'"}',
  ],
  [
    "a workflow tool with a wrong type",
    "issue_context",
    { issue_id: "x" },
    "Invalid input for issue_context: data/issue_id must be integer. Nothing was sent.",
    '{"name":"RedmineError","message":"Invalid input: data/issue_id must be integer","kind":"invalid_input","detail":"data/issue_id must be integer"}',
  ],
  [
    "a workflow tool with a number out of range",
    "issue_context",
    { issue_id: 0 },
    "Invalid input for issue_context: data/issue_id must be > 0. Nothing was sent.",
    '{"name":"RedmineError","message":"Invalid input: data/issue_id must be > 0","kind":"invalid_input","detail":"data/issue_id must be > 0"}',
  ],
  [
    "a workflow tool with a string field given a number",
    "issues_transition",
    { issue_id: 1, status: 3, notes: 5 },
    "Invalid input for issues_transition: data/notes must be string. Nothing was sent.",
    '{"name":"RedmineError","message":"Invalid input: data/notes must be string","kind":"invalid_input","detail":"data/notes must be string"}',
  ],
  [
    "two errors",
    "issues_get",
    { issue_id: "abc", include: 5 },
    "Invalid input for issues_get: data/issue_id must be integer, data/include must be array. Nothing was sent.",
    '{"name":"RedmineError","message":"Invalid input: data/issue_id must be integer, data/include must be array","kind":"invalid_input","detail":"data/issue_id must be integer, data/include must be array"}',
  ],
  [
    "a broken format",
    "issues_create",
    { project_id: 1, subject: "Crash", start_date: "tomorrow" },
    'Invalid input for issues_create: data/start_date must match format "date", data/start_date must be null, data/start_date must match a schema in anyOf. Nothing was sent.',
    String.raw`{"name":"RedmineError","message":"Invalid input: data/start_date must match format \"date\", data/start_date must be null, data/start_date must match a schema in anyOf","kind":"invalid_input","detail":"data/start_date must match format \"date\", data/start_date must be null, data/start_date must match a schema in anyOf"}`,
  ],
  [
    "a between with values that are not dates",
    "issues_list",
    { where: { created_on: { between: [true, null] } } },
    'Invalid input for issues_list: where.created_on does not take that form. Filter by creation date or timestamp. Value: date. Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date. Nothing was sent.',
    String.raw`{"name":"RedmineError","message":"Invalid input: where.created_on does not take that form. Filter by creation date or timestamp. Value: date. Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: \"...\"} in Redmine's own syntax, such as a relative date.","kind":"invalid_input","detail":"where.created_on does not take that form. Filter by creation date or timestamp. Value: date. Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: \"...\"} in Redmine's own syntax, such as a relative date."}`,
  ],
];

describe("Ajv, which runs on Node and Bun", () => {
  test.each(MCP_0_10_0_REFUSALS)(
    "refuses %s with the same text",
    async (_title, name, args, text, data) => {
      expect(await call(name, asInput(args))).toEqual({
        isError: true,
        content: [
          { type: "text", text },
          { type: "text", text: data },
        ],
      });
    },
  );
});
