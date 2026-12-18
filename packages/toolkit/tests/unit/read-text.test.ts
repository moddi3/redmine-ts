import { RedmineError } from "@redmine-ts/sdk";
import { describe, expect, test, vi } from "vite-plus/test";
import { createRedmineTools, TEXT_TEMPLATES } from "../../src/index.ts";

const KEY = "k3y-0123456789abcdef-0123456789";
const HIDDEN = "[hidden by @redmine-ts/toolkit]";

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const ISSUE = {
  id: 7,
  project: { id: 1, name: "Web" },
  tracker: { id: 1, name: "Bug" },
  status: { id: 2, name: "In Progress", is_closed: false },
  priority: { id: 2, name: "Normal" },
  author: { id: 1, name: "Redmine Admin" },
  subject: "Login fails",
  description: "Steps to reproduce",
  done_ratio: 0,
  is_private: false,
  created_on: "2026-10-01T10:00:00Z",
  updated_on: "2026-10-02T10:00:00Z",
  journals: [],
  allowed_statuses: [{ id: 2, name: "In Progress", is_closed: false }],
};

const LISTS = new Map<string, object>([
  ["/issues.json", { issues: [], total_count: 0, offset: 0, limit: 100 }],
  ["/issue_statuses.json", { issue_statuses: [{ id: 2, name: "In Progress", is_closed: false }] }],
  ["/trackers.json", { trackers: [{ id: 1, name: "Bug" }] }],
  ["/enumerations/issue_priorities.json", { issue_priorities: [{ id: 2, name: "Normal" }] }],
]);

function redmine(issue: () => Response, reveal = false) {
  return createRedmineTools(
    {
      baseUrl: "http://redmine.test",
      auth: { apiKey: KEY },
      fetch: (input) => {
        const { pathname } = new URL(String(input));
        if (pathname === "/issues/7.json") {
          return Promise.resolve(issue());
        }
        const list = LISTS.get(pathname);
        return Promise.resolve(list === undefined ? json({}, 404) : json(list));
      },
    },
    { dangerouslyRevealApiKeys: reveal },
  );
}

async function rejection(promise: Promise<unknown>): Promise<RedmineError> {
  const error: unknown = await promise.then(
    () => undefined,
    (error_: unknown) => error_,
  );
  if (!(error instanceof RedmineError)) {
    throw new Error(`expected a RedmineError, got ${String(error)}`);
  }
  return error;
}

describe("readText of an issue", () => {
  test("returns the issue as Markdown", async () => {
    const read = await redmine(() => json({ issue: ISSUE })).readText("redmine://issues/7");
    expect(read?.mimeType).toBe("text/markdown");
    const lines = (read?.text ?? "").split("\n");
    expect(lines).toContain("# Bug #7: Login fails");
    expect(lines).toContain("- Status: In Progress");
    expect(lines.some((line) => line.endsWith("Steps to reproduce"))).toBe(true);
  });

  test("lists the issue template first and returns undefined, without a request, for another URI", async () => {
    expect(TEXT_TEMPLATES[0]).toMatchObject({
      uriTemplate: "redmine://issues/{id}",
      name: "issue",
    });
    const issue = vi.fn(() => json({ issue: ISSUE }));
    for (const uri of ["redmine://issues/0", "redmine://issues/abc", "redmine://issues/7/"]) {
      expect(await redmine(issue).readText(uri)).toBeUndefined();
    }
    expect(issue).not.toHaveBeenCalled();
  });

  test.each([
    [404, "not_found"],
    [403, "forbidden"],
  ])("rejects a %i with kind %s", async (status, kind) => {
    const error = await rejection(redmine(() => json({}, status)).readText("redmine://issues/7"));
    expect(error.kind).toBe(kind);
    expect(error.op).toBe("getIssue");
  });

  test("hides the API key in the message, the data and the JSON of the error", async () => {
    const body = JSON.stringify({ error: `boom ${KEY}`, api_key: KEY });
    const error = await rejection(
      redmine(() => new Response(body, { status: 500 })).readText("redmine://issues/7"),
    );
    expect(error.data).toEqual({
      kind: "http",
      status: 500,
      body: `{"error":"boom ${HIDDEN}","api_key":"${HIDDEN}"}`,
    });
    expect(error.message).toBe("Redmine answered 500 on getIssue");
    expect(JSON.stringify(error.toJSON())).not.toContain(KEY);
  });

  test("hides the API key in a network failure, and keeps the kind's own message", async () => {
    const error = await rejection(
      createRedmineTools({
        baseUrl: "http://redmine.test",
        auth: { apiKey: KEY },
        fetch: () => Promise.reject(new TypeError(`fetch failed ${KEY}`)),
      }).readText("redmine://issues/7"),
    );
    expect(error.data).toEqual({ kind: "network", message: `fetch failed ${HIDDEN}` });
    expect(error.message).toBe(`Network error on getIssue: fetch failed ${HIDDEN}`);
    expect(error.toJSON()).toEqual({
      name: "RedmineError",
      message: `fetch failed ${HIDDEN}`,
      op: "getIssue",
      request_id: undefined,
      kind: "network",
    });
    expect(error.cause).toBeUndefined();
  });

  test("keeps the message and op of a RedmineError that the fetch throws, with the key hidden", async () => {
    const thrown = new RedmineError(
      { kind: "unauthorized", status: 401 },
      { op: `syncIssue ${KEY}`, request_id: `sync-${KEY}` },
    );
    thrown.message = `upstream failed during issue sync for ${KEY}`;
    const error = await rejection(
      createRedmineTools({
        baseUrl: "http://redmine.test",
        auth: { apiKey: KEY },
        fetch: () => Promise.reject(thrown),
      }).readText("redmine://issues/7"),
    );
    expect(error.message).toBe(`upstream failed during issue sync for ${HIDDEN}`);
    expect(error.op).toBe(`syncIssue ${HIDDEN}`);
    expect(error.toJSON()).toEqual({
      name: "RedmineError",
      message: `upstream failed during issue sync for ${HIDDEN}`,
      op: `syncIssue ${HIDDEN}`,
      request_id: `sync-${HIDDEN}`,
      kind: "unauthorized",
      status: 401,
    });
    expect(error.stack?.split("\n")[0]).toBe(
      `RedmineError: upstream failed during issue sync for ${HIDDEN}`,
    );
    expect(error.stack).not.toContain(KEY);
    expect(error.cause).toBeUndefined();
  });

  test.each([
    [false, `trace-${HIDDEN}`],
    [true, `trace-${KEY}`],
  ])("with dangerouslyRevealApiKeys %s, sends the request id as %s", async (reveal, shown) => {
    const error = await rejection(
      redmine(
        () => new Response("boom", { status: 500, headers: { "x-request-id": `trace-${KEY}` } }),
        reveal,
      ).readText("redmine://issues/7"),
    );
    expect(error.request_id).toBe(shown);
    expect(error.toJSON().request_id).toBe(shown);
  });

  test("hides the API key in a RedmineError of another SDK copy that the fetch throws", async () => {
    vi.resetModules();
    const { RedmineError: Other } = await import("@redmine-ts/sdk");
    expect(Other).not.toBe(RedmineError);
    const thrown = new Other(
      { kind: "unauthorized", status: 401 },
      { op: `syncIssue ${KEY}`, request_id: `sync-${KEY}` },
    );
    thrown.message = `upstream failed during issue sync for ${KEY}`;
    const error = await rejection(
      createRedmineTools({
        baseUrl: "http://redmine.test",
        auth: { apiKey: KEY },
        fetch: () => Promise.reject(thrown),
      }).readText("redmine://issues/7"),
    );
    expect(error.message).toBe(`upstream failed during issue sync for ${HIDDEN}`);
    expect(error.op).toBe(`syncIssue ${HIDDEN}`);
    expect(error.toJSON()).toEqual({
      name: "RedmineError",
      message: `upstream failed during issue sync for ${HIDDEN}`,
      op: `syncIssue ${HIDDEN}`,
      request_id: `sync-${HIDDEN}`,
      kind: "unauthorized",
      status: 401,
    });
  });

  test("keeps the API key with dangerouslyRevealApiKeys", async () => {
    const body = JSON.stringify({ api_key: KEY });
    const error = await rejection(
      redmine(() => new Response(body, { status: 500 }), true).readText("redmine://issues/7"),
    );
    expect(error.data).toEqual({ kind: "http", status: 500, body });
  });
});
