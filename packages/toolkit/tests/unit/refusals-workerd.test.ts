import { describe, expect, test, vi } from "vite-plus/test";
import { createRedmineTools } from "../../src/index.ts";
import { asInput } from "../input.ts";
import MISSING_ISSUE_ID from "../missing-issue-id.json" with { type: "json" };

vi.mock("#validator", () => import("../../src/validator/cfworker.ts"));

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
    MISSING_ISSUE_ID.cfworker,
    String.raw`{"name":"RedmineError","message":"Invalid input: #: Instance does not have required property \"issue_id\".","kind":"invalid_input","detail":"#: Instance does not have required property \"issue_id\"."}`,
  ],
  [
    "a wrong type",
    "issues_get",
    { issue_id: "abc" },
    'Invalid input for issues_get: #: Property "issue_id" does not match schema.; #/issue_id: Instance type "string" is invalid. Expected "integer". Nothing was sent.',
    String.raw`{"name":"RedmineError","message":"Invalid input: #: Property \"issue_id\" does not match schema.; #/issue_id: Instance type \"string\" is invalid. Expected \"integer\".","kind":"invalid_input","detail":"#: Property \"issue_id\" does not match schema.; #/issue_id: Instance type \"string\" is invalid. Expected \"integer\"."}`,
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
    'Invalid input for issues_get: #: Property "include" does not match schema.; #/include: Items did not match schema.; #/include/0: Instance does not match any of ["children","attachments","relations","changesets","journals","watchers","allowed_statuses"]. Nothing was sent.',
    String.raw`{"name":"RedmineError","message":"Invalid input: #: Property \"include\" does not match schema.; #/include: Items did not match schema.; #/include/0: Instance does not match any of [\"children\",\"attachments\",\"relations\",\"changesets\",\"journals\",\"watchers\",\"allowed_statuses\"].","kind":"invalid_input","detail":"#: Property \"include\" does not match schema.; #/include: Items did not match schema.; #/include/0: Instance does not match any of [\"children\",\"attachments\",\"relations\",\"changesets\",\"journals\",\"watchers\",\"allowed_statuses\"]."}`,
  ],
  [
    "a number above its maximum",
    "issues_list",
    { limit: 1000 },
    'Invalid input for issues_list: #: Property "limit" does not match schema.; #/limit: 1000 is greater than 100. Nothing was sent.',
    String.raw`{"name":"RedmineError","message":"Invalid input: #: Property \"limit\" does not match schema.; #/limit: 1000 is greater than 100.","kind":"invalid_input","detail":"#: Property \"limit\" does not match schema.; #/limit: 1000 is greater than 100."}`,
  ],
  [
    "a number below its minimum",
    "issues_list",
    { offset: -1 },
    'Invalid input for issues_list: #: Property "offset" does not match schema.; #/offset: -1 is less than 0. Nothing was sent.',
    String.raw`{"name":"RedmineError","message":"Invalid input: #: Property \"offset\" does not match schema.; #/offset: -1 is less than 0.","kind":"invalid_input","detail":"#: Property \"offset\" does not match schema.; #/offset: -1 is less than 0."}`,
  ],
  [
    "a workflow tool without a required field",
    "issue_context",
    {},
    'Invalid input for issue_context: #: Instance does not have required property "issue_id". Nothing was sent.',
    String.raw`{"name":"RedmineError","message":"Invalid input: #: Instance does not have required property \"issue_id\".","kind":"invalid_input","detail":"#: Instance does not have required property \"issue_id\"."}`,
  ],
  [
    "a workflow tool with a wrong type",
    "issue_context",
    { issue_id: "x" },
    'Invalid input for issue_context: #: Property "issue_id" does not match schema.; #/issue_id: Instance type "string" is invalid. Expected "integer". Nothing was sent.',
    String.raw`{"name":"RedmineError","message":"Invalid input: #: Property \"issue_id\" does not match schema.; #/issue_id: Instance type \"string\" is invalid. Expected \"integer\".","kind":"invalid_input","detail":"#: Property \"issue_id\" does not match schema.; #/issue_id: Instance type \"string\" is invalid. Expected \"integer\"."}`,
  ],
  [
    "a workflow tool with a number out of range",
    "issue_context",
    { issue_id: 0 },
    'Invalid input for issue_context: #: Property "issue_id" does not match schema.; #/issue_id: 0 is less than 0. Nothing was sent.',
    String.raw`{"name":"RedmineError","message":"Invalid input: #: Property \"issue_id\" does not match schema.; #/issue_id: 0 is less than 0.","kind":"invalid_input","detail":"#: Property \"issue_id\" does not match schema.; #/issue_id: 0 is less than 0."}`,
  ],
  [
    "a workflow tool with a string field given a number",
    "issues_transition",
    { issue_id: 1, status: 3, notes: 5 },
    'Invalid input for issues_transition: #: Property "notes" does not match schema.; #/notes: Instance type "number" is invalid. Expected "string". Nothing was sent.',
    String.raw`{"name":"RedmineError","message":"Invalid input: #: Property \"notes\" does not match schema.; #/notes: Instance type \"number\" is invalid. Expected \"string\".","kind":"invalid_input","detail":"#: Property \"notes\" does not match schema.; #/notes: Instance type \"number\" is invalid. Expected \"string\"."}`,
  ],
  [
    "two errors",
    "issues_get",
    { issue_id: "abc", include: 5 },
    'Invalid input for issues_get: #: Property "issue_id" does not match schema.; #/issue_id: Instance type "string" is invalid. Expected "integer". Nothing was sent.',
    String.raw`{"name":"RedmineError","message":"Invalid input: #: Property \"issue_id\" does not match schema.; #/issue_id: Instance type \"string\" is invalid. Expected \"integer\".","kind":"invalid_input","detail":"#: Property \"issue_id\" does not match schema.; #/issue_id: Instance type \"string\" is invalid. Expected \"integer\"."}`,
  ],
  [
    "a broken format",
    "issues_create",
    { project_id: 1, subject: "Crash", start_date: "tomorrow" },
    'Invalid input for issues_create: #: Property "start_date" does not match schema.; #/start_date: Instance does not match any subschemas.; #/start_date: String does not match format "date".; #/start_date: Instance type "string" is invalid. Expected "null". Nothing was sent.',
    String.raw`{"name":"RedmineError","message":"Invalid input: #: Property \"start_date\" does not match schema.; #/start_date: Instance does not match any subschemas.; #/start_date: String does not match format \"date\".; #/start_date: Instance type \"string\" is invalid. Expected \"null\".","kind":"invalid_input","detail":"#: Property \"start_date\" does not match schema.; #/start_date: Instance does not match any subschemas.; #/start_date: String does not match format \"date\".; #/start_date: Instance type \"string\" is invalid. Expected \"null\"."}`,
  ],
  [
    "a between with values that are not dates",
    "issues_list",
    { where: { created_on: { between: [true, null] } } },
    'Invalid input for issues_list: where.created_on does not take that form. Filter by creation date or timestamp. Value: date. Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date. Nothing was sent.',
    String.raw`{"name":"RedmineError","message":"Invalid input: where.created_on does not take that form. Filter by creation date or timestamp. Value: date. Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: \"...\"} in Redmine's own syntax, such as a relative date.","kind":"invalid_input","detail":"where.created_on does not take that form. Filter by creation date or timestamp. Value: date. Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: \"...\"} in Redmine's own syntax, such as a relative date."}`,
  ],
];

describe("@cfworker/json-schema, which runs on Cloudflare Workers and in browsers", () => {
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
