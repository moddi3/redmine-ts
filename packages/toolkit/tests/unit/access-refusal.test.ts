import type { Access } from "@redmine-ts/sdk";
import { describe, expect, test } from "vite-plus/test";
import { createRedmineTools } from "../../src/index.ts";
import type { JsonObject, Observation } from "../../src/index.ts";

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const ISSUE = {
  id: 1,
  subject: "Login fails",
  description: "",
  project: { id: 1, name: "Web" },
  tracker: { id: 1, name: "Bug" },
  status: { id: 1, name: "New" },
  priority: { id: 2, name: "Normal" },
  author: { id: 1, name: "Ann" },
  journals: [],
  allowed_statuses: [{ id: 3, name: "Resolved" }],
};

/** What a call answers, which requests reached Redmine, and what `observe` saw. */
async function refusal(access: Access, name: string, args: JsonObject) {
  const sent: Array<string> = [];
  const observed: Array<Observation> = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = init?.method ?? "GET";
    sent.push(`${method} ${url.pathname}`);
    if (method !== "GET") {
      return new Response(null, { status: 204 });
    }
    if (url.pathname === "/issues/1/checklists.json") {
      return json({
        checklists: [
          { id: 5, subject: "Fix", is_done: false, is_section: false, position: 1, issue_id: 1 },
        ],
      });
    }
    if (url.pathname === "/issues/1.json") {
      return json({ issue: ISSUE });
    }
    return json({}, 404);
  };
  const { call } = createRedmineTools(
    { baseUrl: "http://redmine.test", auth: { apiKey: "k" }, access, fetch },
    { plugins: ["checklists"], observe: (observation) => observed.push(observation) },
  );
  const result = await call(name, args);
  const texts = result.content.map((block) => (block.type === "text" ? block.text : block.type));
  return {
    isError: result.isError,
    text: texts[0],
    data: texts[1] === undefined ? undefined : JSON.parse(texts[1]),
    sent,
    observed,
  };
}

describe("a tool the access mode refuses", () => {
  test("issues_update in read-only", async () => {
    expect(await refusal("read-only", "issues_update", { issue_id: 1, notes: "Done." }))
      .toMatchInlineSnapshot(`
        {
          "data": {
            "access": "read-only",
            "kind": "access_denied",
            "message": "updateIssue sends PUT, which a client with access "read-only" refuses; nothing was sent",
            "method": "PUT",
            "name": "RedmineError",
            "op": "updateIssue",
          },
          "isError": true,
          "observed": [
            {
              "kind": "refused",
              "tier": "write",
            },
          ],
          "sent": [],
          "text": "issues_update sends PUT, which the "read-only" access mode refuses. Nothing was sent.",
        }
      `);
  });

  test("issues_transition by id in read-only", async () => {
    expect(
      await refusal("read-only", "issues_transition", { issue_id: 1, status: 3, notes: "Done." }),
    ).toMatchInlineSnapshot(`
      {
        "data": {
          "access": "read-only",
          "kind": "access_denied",
          "message": "transitionIssue sends PUT, which a client with access "read-only" refuses; nothing was sent",
          "method": "PUT",
          "name": "RedmineError",
          "op": "transitionIssue",
        },
        "isError": true,
        "observed": [
          {
            "kind": "refused",
            "tier": "write",
          },
        ],
        "sent": [],
        "text": "issues_transition sends PUT, which the "read-only" access mode refuses. Nothing was sent.",
      }
    `);
  });

  test("issues_transition by name in read-only", async () => {
    expect(await refusal("read-only", "issues_transition", { issue_id: 1, status: "Resolved" }))
      .toMatchInlineSnapshot(`
        {
          "data": {
            "access": "read-only",
            "kind": "access_denied",
            "message": "transitionIssue sends PUT, which a client with access "read-only" refuses; nothing was sent",
            "method": "PUT",
            "name": "RedmineError",
            "op": "transitionIssue",
          },
          "isError": true,
          "observed": [
            {
              "kind": "refused",
              "tier": "write",
            },
          ],
          "sent": [],
          "text": "issues_transition sends PUT, which the "read-only" access mode refuses. Nothing was sent.",
        }
      `);
  });

  test("issues_apply_update in read-only", async () => {
    expect(await refusal("read-only", "issues_apply_update", { issue_id: 1, notes: "Done." }))
      .toMatchInlineSnapshot(`
        {
          "data": {
            "access": "read-only",
            "kind": "access_denied",
            "message": "updateIssue sends PUT, which a client with access "read-only" refuses; nothing was sent",
            "method": "PUT",
            "name": "RedmineError",
            "op": "updateIssue",
          },
          "isError": true,
          "observed": [
            {
              "kind": "refused",
              "tier": "write",
            },
          ],
          "sent": [],
          "text": "issues_apply_update sends PUT, which the "read-only" access mode refuses. Nothing was sent.",
        }
      `);
  });

  test("checklists_update in read-only", async () => {
    expect(
      await refusal("read-only", "checklists_update", { issue_id: 1, add: [{ subject: "Ship" }] }),
    ).toMatchInlineSnapshot(`
      {
        "data": {
          "access": "read-only",
          "kind": "access_denied",
          "message": "This request sends PUT, which a client with access "read-only" refuses; nothing was sent",
          "method": "PUT",
          "name": "RedmineError",
        },
        "isError": true,
        "observed": [
          {
            "kind": "refused",
            "tier": "write",
          },
        ],
        "sent": [],
        "text": "checklists_update sends PUT, which the "read-only" access mode refuses. Nothing was sent.",
      }
    `);
  });

  test("checklists_update with a delete in no-delete", async () => {
    expect(await refusal("no-delete", "checklists_update", { issue_id: 1, delete: [5] }))
      .toMatchInlineSnapshot(`
        {
          "data": {
            "access": "no-delete",
            "deletes": "\`_destroy\` in \`checklists_attributes\` deletes that record",
            "kind": "access_denied",
            "message": "A client with access "no-delete" refused request, because \`_destroy\` in \`checklists_attributes\` deletes that record. Nothing was changed",
            "method": "PUT",
            "name": "RedmineError",
            "op": "request",
          },
          "isError": true,
          "observed": [
            {
              "kind": "exchange",
              "method": "GET",
              "status": 200,
              "url": "http://redmine.test/issues/1/checklists.json",
            },
            {
              "kind": "refused",
              "tier": "delete",
            },
          ],
          "sent": [
            "GET /issues/1/checklists.json",
          ],
          "text": "The "no-delete" access mode refused checklists_update, because \`_destroy\` in \`checklists_attributes\` deletes that record. Nothing was changed.",
        }
      `);
  });

  test("issues_create in read-only", async () => {
    expect(await refusal("read-only", "issues_create", { project_id: 1, subject: "New" }))
      .toMatchInlineSnapshot(`
      {
        "data": {
          "access": "read-only",
          "kind": "access_denied",
          "message": "createIssue sends POST, which a client with access "read-only" refuses; nothing was sent",
          "method": "POST",
          "name": "RedmineError",
          "op": "createIssue",
        },
        "isError": true,
        "observed": [
          {
            "kind": "refused",
            "tier": "write",
          },
        ],
        "sent": [],
        "text": "issues_create sends POST, which the "read-only" access mode refuses. Nothing was sent.",
      }
    `);
  });

  test("text_edit in read-only", async () => {
    expect(
      await refusal("read-only", "text_edit", {
        uri: "redmine://issues/1/description",
        hash: "0",
        edits: [{ old: "a", new: "b" }],
      }),
    ).toMatchInlineSnapshot(`
      {
        "data": {
          "access": "read-only",
          "kind": "access_denied",
          "message": "This request sends PUT, which a client with access "read-only" refuses; nothing was sent",
          "method": "PUT",
          "name": "RedmineError",
        },
        "isError": true,
        "observed": [
          {
            "kind": "refused",
            "tier": "write",
          },
        ],
        "sent": [],
        "text": "text_edit sends PUT, which the "read-only" access mode refuses. Nothing was sent.",
      }
    `);
  });

  test("issues_delete in read-only", async () => {
    expect(await refusal("read-only", "issues_delete", { issue_id: 1 })).toMatchInlineSnapshot(`
      {
        "data": {
          "access": "read-only",
          "kind": "access_denied",
          "message": "deleteIssue sends DELETE, which a client with access "read-only" refuses; nothing was sent",
          "method": "DELETE",
          "name": "RedmineError",
          "op": "deleteIssue",
        },
        "isError": true,
        "observed": [
          {
            "kind": "refused",
            "tier": "delete",
          },
        ],
        "sent": [],
        "text": "issues_delete sends DELETE, which the "read-only" access mode refuses. Nothing was sent.",
      }
    `);
  });

  test("issues_delete in no-delete", async () => {
    expect(await refusal("no-delete", "issues_delete", { issue_id: 1 })).toMatchInlineSnapshot(`
      {
        "data": {
          "access": "no-delete",
          "kind": "access_denied",
          "message": "deleteIssue sends DELETE, which a client with access "no-delete" refuses; nothing was sent",
          "method": "DELETE",
          "name": "RedmineError",
          "op": "deleteIssue",
        },
        "isError": true,
        "observed": [
          {
            "kind": "refused",
            "tier": "delete",
          },
        ],
        "sent": [],
        "text": "issues_delete sends DELETE, which the "no-delete" access mode refuses. Nothing was sent.",
      }
    `);
  });

  test("raw_request with DELETE in read-only", async () => {
    expect(await refusal("read-only", "raw_request", { method: "DELETE", path: "/issues/1.json" }))
      .toMatchInlineSnapshot(`
      {
        "data": {
          "access": "read-only",
          "kind": "access_denied",
          "message": "request sends DELETE, which a client with access "read-only" refuses; nothing was sent",
          "method": "DELETE",
          "name": "RedmineError",
          "op": "request",
        },
        "isError": true,
        "observed": [
          {
            "kind": "refused",
            "tier": "delete",
          },
        ],
        "sent": [],
        "text": "raw_request sends DELETE, which the "read-only" access mode refuses. Nothing was sent.",
      }
    `);
  });

  test("raw_request with DELETE in no-delete", async () => {
    expect(await refusal("no-delete", "raw_request", { method: "DELETE", path: "/issues/1.json" }))
      .toMatchInlineSnapshot(`
      {
        "data": {
          "access": "no-delete",
          "kind": "access_denied",
          "message": "request sends DELETE, which a client with access "no-delete" refuses; nothing was sent",
          "method": "DELETE",
          "name": "RedmineError",
          "op": "request",
        },
        "isError": true,
        "observed": [
          {
            "kind": "refused",
            "tier": "delete",
          },
        ],
        "sent": [],
        "text": "raw_request sends DELETE, which the "no-delete" access mode refuses. Nothing was sent.",
      }
    `);
  });
});
