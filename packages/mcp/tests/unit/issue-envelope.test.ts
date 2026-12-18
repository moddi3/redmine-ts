import { describe, expect, it } from "vite-plus/test";
import { lastJson } from "../connect.ts";
import type { ToolArgs } from "../connect.ts";
import { callError, callOk, hashOf, json, serve, writes } from "./harness.ts";
import type { Routes, Seen } from "./harness.ts";

// A proxy or a plugin can answer an issue read with 200 and its own JSON in place of the issue.
const NO_ISSUE = { errors: ["x"] };
const HIDDEN = "[hidden by @redmine-ts/toolkit]";
const OTHER_KEY = "b".repeat(40);

const ISSUE = {
  id: 7,
  project: { id: 1, name: "Web" },
  tracker: { id: 1, name: "Bug" },
  status: { id: 1, name: "New", is_closed: false },
  priority: { id: 2, name: "Normal" },
  author: { id: 1, name: "Redmine Admin" },
  subject: "Login fails",
  description: "Steps",
  done_ratio: 0,
  is_private: false,
  created_on: "2026-12-18T09:00:00Z",
  updated_on: "2026-12-18T09:00:00Z",
  allowed_statuses: [{ id: 1, name: "New", is_closed: false }],
  journals: [
    {
      id: 81,
      user: { id: 1, name: "Redmine Admin" },
      notes: "First reply",
      private_notes: false,
      created_on: "2026-12-18T10:00:00Z",
      updated_on: "2026-12-18T10:00:00Z",
      details: [],
    },
  ],
};

function routes(issue: (request: Seen) => Response): Routes {
  return {
    "GET /issues/7.json": issue,
    "PUT /issues/7.json": () => new Response(null, { status: 204 }),
    "PUT /journals/81.json": () => new Response(null, { status: 204 }),
    "GET /users/current.json": () =>
      json({ user: { id: 1, login: "admin", firstname: "Redmine", lastname: "Admin" } }),
  };
}

describe("an issue read that answers 200 without an issue", () => {
  it.each<[string, ToolArgs]>([
    ["issue_context", { issue_id: 7 }],
    ["text_read", { uri: "redmine://issues/7/description" }],
    ["text_read", { uri: "redmine://issues/7/journals/81" }],
    ["text_read", { uri: "redmine://issues/7/journals/81/notes" }],
    [
      "text_edit",
      {
        uri: "redmine://issues/7/description",
        hash: "000000000000",
        edits: [{ old: "Steps", new: "Step" }],
      },
    ],
    [
      "text_edit",
      {
        uri: "redmine://issues/7/journals/81/notes",
        hash: "000000000000",
        edits: [{ old: "Steps", new: "Step" }],
      },
    ],
    ["issues_apply_update", { issue_id: 7, notes: "Fixed." }],
  ])("is a tool error from %s %j naming the status and the body", async (tool, args) => {
    const { client, seen } = await serve(routes(() => json(NO_ISSUE)));
    const result = await callError(client, tool, args);
    expect(lastJson(result)).toMatchObject({
      kind: "protocol",
      reason: "missing_record",
      status: 200,
      body: JSON.stringify(NO_ISSUE),
    });
    expect(writes(seen)).toEqual([]);
  });

  it.each<[string, ToolArgs]>([
    ["issue_context", { issue_id: 7 }],
    [
      "text_edit",
      {
        uri: "redmine://issues/7/description",
        hash: "000000000000",
        edits: [{ old: "Steps", new: "Step" }],
      },
    ],
  ])("is a tool error from %s %j when the body is empty", async (tool, args) => {
    const { client } = await serve(routes(() => new Response("", { status: 200 })));
    const result = await callError(client, tool, args);
    expect(lastJson(result)).toMatchObject({
      kind: "protocol",
      reason: "missing_record",
      status: 200,
      body: "",
    });
  });

  it.each<[string, ToolArgs]>([
    ["issue_context", { issue_id: 7 }],
    [
      "text_edit",
      {
        uri: "redmine://issues/7/description",
        hash: "000000000000",
        edits: [{ old: "Steps", new: "Step" }],
      },
    ],
  ])("hides an API key in the body from %s %j", async (tool, args) => {
    const { client } = await serve(routes(() => json({ user: { id: 2, api_key: OTHER_KEY } })));
    const result = await callError(client, tool, args);
    expect(lastJson(result)).toMatchObject({
      body: JSON.stringify({ user: { id: 2, api_key: HIDDEN } }),
    });
    expect(JSON.stringify(result)).not.toContain(OTHER_KEY);
  });

  it("text_edit returns the edit without a journal when only the read-back answers so", async () => {
    let reads = 0;
    const { client, seen } = await serve(
      routes(() => (reads++ === 0 ? json({ issue: ISSUE }) : json(NO_ISSUE))),
    );
    const result = await callOk(client, "text_edit", {
      uri: "redmine://issues/7/description",
      hash: hashOf("Steps"),
      edits: [{ old: "Steps", new: "Step" }],
    });
    expect(result.structuredContent).toMatchObject({ uri: "redmine://issues/7/description" });
    expect(result.structuredContent).not.toHaveProperty("journal");
    expect(writes(seen)).toEqual(["PUT /issues/7.json"]);
  });

  it("issues_apply_update still writes once, unverified, when only the journal reads answer so", async () => {
    const { client, seen } = await serve(
      routes((request) =>
        request.url.searchParams.get("include") === "allowed_statuses"
          ? json({ issue: ISSUE })
          : json(NO_ISSUE),
      ),
    );
    const result = await callOk(client, "issues_apply_update", { issue_id: 7, notes: "Fixed." });
    expect(result.structuredContent).toMatchObject({ unverified: true });
    expect(result.structuredContent).not.toHaveProperty("journal");
    expect(writes(seen)).toEqual(["PUT /issues/7.json"]);
  });
});
