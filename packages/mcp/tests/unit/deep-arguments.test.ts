import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import type { JSONRPCMessage } from "@modelcontextprotocol/client";
import { expect, test } from "vite-plus/test";
import { createRedmineMcpServer } from "../../src/index.ts";

function deepArrays(depth: number): Array<unknown> {
  let value: Array<unknown> = [];
  for (let level = 1; level < depth; level += 1) {
    value = [value];
  }
  return value;
}

interface Nest {
  readonly o?: Nest;
}

function deepObjects(depth: number): Nest {
  let value: Nest = {};
  for (let level = 1; level < depth; level += 1) {
    value = { o: value };
  }
  return value;
}

const ROWS = [
  [
    "arrays",
    "issues_get",
    (depth: number) => ({ issue_id: 1, include: deepArrays(depth) }),
    String.raw`{"result":{"content":[{"type":"text","text":"Invalid input for issues_get: data/include/0 must be string, data/include/0 must be equal to one of the allowed values. Nothing was sent."},{"type":"text","text":"{\"name\":\"RedmineError\",\"message\":\"Invalid input: data/include/0 must be string, data/include/0 must be equal to one of the allowed values\",\"kind\":\"invalid_input\",\"detail\":\"data/include/0 must be string, data/include/0 must be equal to one of the allowed values\"}"}],"isError":true},"jsonrpc":"2.0","id":1}`,
  ],
  [
    "objects",
    "issues_list",
    (depth: number) => ({ where: deepObjects(depth) }),
    String.raw`{"result":{"content":[{"type":"text","text":"Invalid input for issues_list: unknown filter \"o\", known filters: issue_id, project_id, subproject_id, tracker_id, status_id, priority_id, assigned_to_id, author_id, author.group, author.role, member_of_group, assigned_to_role, fixed_version_id, fixed_version.due_date, fixed_version.status, category_id, parent_id, child_id, subject, description, notes, created_on, updated_on, closed_on, start_date, due_date, estimated_hours, spent_time, done_ratio, is_private, attachment, attachment_description, watcher_id, updated_by, last_updated_by, project.status, relates, duplicates, duplicated, blocks, blocked, precedes, follows, copied_to, copied_from, any_searchable, cf_<id>. Nothing was sent."},{"type":"text","text":"{\"name\":\"RedmineError\",\"message\":\"Invalid input: unknown filter \\\"o\\\", known filters: issue_id, project_id, subproject_id, tracker_id, status_id, priority_id, assigned_to_id, author_id, author.group, author.role, member_of_group, assigned_to_role, fixed_version_id, fixed_version.due_date, fixed_version.status, category_id, parent_id, child_id, subject, description, notes, created_on, updated_on, closed_on, start_date, due_date, estimated_hours, spent_time, done_ratio, is_private, attachment, attachment_description, watcher_id, updated_by, last_updated_by, project.status, relates, duplicates, duplicated, blocks, blocked, precedes, follows, copied_to, copied_from, any_searchable, cf_<id>\",\"kind\":\"invalid_input\",\"detail\":\"unknown filter \\\"o\\\", known filters: issue_id, project_id, subproject_id, tracker_id, status_id, priority_id, assigned_to_id, author_id, author.group, author.role, member_of_group, assigned_to_role, fixed_version_id, fixed_version.due_date, fixed_version.status, category_id, parent_id, child_id, subject, description, notes, created_on, updated_on, closed_on, start_date, due_date, estimated_hours, spent_time, done_ratio, is_private, attachment, attachment_description, watcher_id, updated_by, last_updated_by, project.status, relates, duplicates, duplicated, blocks, blocked, precedes, follows, copied_to, copied_from, any_searchable, cf_<id>\"}"}],"isError":true},"jsonrpc":"2.0","id":1}`,
  ],
] as const;

test.each(
  [20_000, 200_000].flatMap((depth) =>
    ROWS.map(([what, name, args, answer]) => [what, depth, name, args(depth), answer] as const),
  ),
)(
  "answers %s nested %i deep with the tool error of 0.10.0, and sends nothing",
  async (_what, _depth, name, args, answer) => {
    const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
    const sent: Array<string> = [];
    const server = createRedmineMcpServer({
      baseUrl: "http://redmine.test",
      auth: { apiKey: "test-key" },
      fetch: (input) => {
        sent.push(String(input));
        return Promise.reject(new Error("no request expected"));
      },
    });
    await server.connect(serverEnd);
    const client = new Client({ name: "redmine-mcp-tests", version: "0.0.0" });
    await client.connect(clientEnd);
    const answers: Array<JSONRPCMessage> = [];
    const receive = clientEnd.onmessage;
    clientEnd.onmessage = (message, extra) => {
      answers.push(message);
      receive?.(message, extra);
    };
    await client.callTool({ name, arguments: args });
    expect(JSON.stringify(answers.at(-1))).toBe(answer);
    expect(sent).toEqual([]);
  },
);
