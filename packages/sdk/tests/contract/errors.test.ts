import type { JSONSchemaType } from "ajv/dist/2020.js";
import { assert, expect, it } from "vite-plus/test";
import { createRedmine, RedmineError } from "../../src/index.ts";
import { parsed } from "../schema-checker.ts";
import { clientFor, describeServers, recorder } from "./helpers.ts";

const STATUSES: JSONSchemaType<{
  issue_statuses: Array<{ id: number; name: string; is_closed: boolean }>;
}> = {
  type: "object",
  properties: {
    issue_statuses: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "integer" },
          name: { type: "string" },
          is_closed: { type: "boolean" },
        },
        required: ["id", "name", "is_closed"],
      },
    },
  },
  required: ["issue_statuses"],
};

const ID: JSONSchemaType<{ id: number }> = {
  type: "object",
  properties: { id: { type: "integer" } },
  required: ["id"],
};

const CREATED: JSONSchemaType<{ issue: { id: number } }> = {
  type: "object",
  properties: { issue: ID },
  required: ["issue"],
};

const PAGE: JSONSchemaType<{ issues: Array<{ id: number }>; total_count: number }> = {
  type: "object",
  properties: { issues: { type: "array", items: ID }, total_count: { type: "integer" } },
  required: ["issues", "total_count"],
};

const READ: JSONSchemaType<{
  issue: { subject: string; journals: Array<{ id: number }>; watchers: Array<{ name: string }> };
}> = {
  type: "object",
  properties: {
    issue: {
      type: "object",
      properties: {
        subject: { type: "string" },
        journals: { type: "array", items: ID },
        watchers: {
          type: "array",
          items: { type: "object", properties: { name: { type: "string" } }, required: ["name"] },
        },
      },
      required: ["subject", "journals", "watchers"],
    },
  },
  required: ["issue"],
};

const ISSUE: JSONSchemaType<{ issue: object }> = {
  type: "object",
  properties: { issue: { type: "object" } },
  required: ["issue"],
};

describeServers("errors and the raw escape hatch", (server) => {
  const admin = clientFor(server);

  it("a wrong API key is unauthorized", async () => {
    const bad = createRedmine({
      baseUrl: server.baseUrl,
      version: server.version,
      auth: { apiKey: "0".repeat(40) },
      retry: false,
    });

    const error = await bad.users
      .current()
      .catch((unauthorizedError: unknown) => unauthorizedError);

    assert(RedmineError.is(error, "unauthorized"));
    expect(error.data).toMatchObject({ status: 401 });
  });

  it("a missing key on an authenticated endpoint is unauthorized", async () => {
    const error = await clientFor(server, "anonymous")
      .users.current()
      .catch((unauthorizedError: unknown) => unauthorizedError);

    expect(RedmineError.is(error, "unauthorized")).toBe(true);
  });

  it("HTTP Basic credentials authenticate, and a wrong password is unauthorized", async () => {
    const basic = (password: string) =>
      createRedmine({
        baseUrl: server.baseUrl,
        version: server.version,
        auth: { basic: { login: "jsmith", password } },
        retry: false,
      });

    expect((await basic("sdk-user-pass-1").users.current()).login).toBe("jsmith");
    const error = await basic("wrong")
      .users.current()
      .catch((unauthorizedError: unknown) => unauthorizedError);
    expect(RedmineError.is(error, "unauthorized")).toBe(true);
  });

  it("a 1 ms timeout is kind timeout and a pre-aborted signal is kind aborted, both before any answer", async () => {
    const slow = clientFor(server, "admin", { timeoutMs: 1, retry: false });
    const controller = new AbortController();
    controller.abort();

    const timedOut = await slow.users.current().catch((error: unknown) => error);
    const aborted = await admin.users
      .current({}, { signal: controller.signal })
      .catch((error: unknown) => error);

    expect(RedmineError.is(timedOut, "timeout")).toBe(true);
    expect(RedmineError.is(aborted, "aborted")).toBe(true);
  });

  it("a refused connection is kind network", async () => {
    const dead = createRedmine({ baseUrl: "http://127.0.0.1:1", retry: false });

    const error = await dead.users.current().catch((networkError: unknown) => networkError);

    expect(RedmineError.is(error, "network")).toBe(true);
  });

  it("a rejected create is validation with non-empty localized messages", async () => {
    const error = await admin.issues
      .create({ project_id: server.projectIdentifier, subject: "" })
      .catch((validationError: unknown) => validationError);

    assert(RedmineError.is(error, "validation"));
    const { data } = error;
    expect(data.status).toBe(422);
    expect(data.messages.length).toBeGreaterThan(0);
    expect(data.messages.every((m) => typeof m === "string" && m.length > 0)).toBe(true);
  });

  it("an update that violates validation leaves the issue unchanged", async () => {
    const issue = await admin.issues.create({
      project_id: server.projectIdentifier,
      subject: "keep me",
    });
    try {
      const error = await admin.issues
        .update({ issue_id: issue.id, subject: "" })
        .catch((validationError: unknown) => validationError);

      expect(RedmineError.is(error, "validation")).toBe(true);
      expect((await admin.issues.get({ issue_id: issue.id })).subject).toBe("keep me");
    } finally {
      await admin.issues.delete({ issue_id: issue.id });
    }
  });

  it("a missing issue is not_found", async () => {
    const error = await admin.issues
      .get({ issue_id: 2_000_000_000 })
      .catch((notFoundError: unknown) => notFoundError);

    assert(RedmineError.is(error, "not_found"));
    expect(error.data).toMatchObject({ status: 404 });
  });

  it("a non-admin key creating a user is forbidden", async () => {
    const error = await clientFor(server, "user")
      .users.create({ login: "x", firstname: "x", lastname: "x", mail: "x@example.net" })
      .catch((forbiddenError: unknown) => forbiddenError);

    expect(RedmineError.is(error, "forbidden")).toBe(true);
  });

  it("an error event carries no API key", async () => {
    const seen = recorder();
    const client = clientFor(server, "admin", { onEvent: seen.onEvent });

    await client.issues.get({ issue_id: 2_000_000_000 }).catch(() => undefined);

    expect(seen.events.map((e) => e.type)).toEqual(["request", "response", "error"]);
    expect(JSON.stringify(seen.events)).not.toContain(server.adminKey);
  });

  it("rm.request GET of issue_statuses.json returns the parsed body", async () => {
    const body = parsed(
      STATUSES,
      await admin.request({ method: "GET", path: "issue_statuses.json" }),
    );

    expect(body.issue_statuses.length).toBeGreaterThanOrEqual(6);
    expect(body.issue_statuses[0]).toMatchObject({
      id: expect.any(Number),
      name: expect.any(String),
    });
    expect(body.issue_statuses.some((s) => s.is_closed)).toBe(true);
    const typed = await admin.issueStatuses.list().all();
    expect(typed.map((s) => s.id)).toEqual(body.issue_statuses.map((s) => s.id));
  });

  it("rm.request sends a query and a JSON body like a typed call", async () => {
    const created = parsed(
      CREATED,
      await admin.request({
        method: "POST",
        path: "issues.json",
        body: { issue: { project_id: server.projectIdentifier, subject: "raw create" } },
      }),
    );
    try {
      const page = parsed(
        PAGE,
        await admin.request({
          method: "GET",
          path: "issues.json",
          query: { issue_id: created.issue.id, limit: 1 },
        }),
      );

      expect(page.issues.map((i) => i.id)).toEqual([created.issue.id]);
      expect(page.total_count).toBe(1);
    } finally {
      await admin.request({ method: "DELETE", path: `issues/${created.issue.id}.json` });
    }
  });

  it("an issue update carrying a stale lock_version is a conflict and changes nothing", async () => {
    const issue = await admin.issues.create({
      project_id: server.projectIdentifier,
      subject: "locked",
    });
    try {
      const error = await admin
        .request({
          method: "PUT",
          path: `issues/${issue.id}.json`,
          body: { issue: { subject: "stale write", lock_version: 9999 } },
        })
        .catch((conflictError: unknown) => conflictError);

      assert(RedmineError.is(error, "conflict"));
      expect(error.data).toEqual({ kind: "conflict", status: 422 });
      expect((await admin.issues.get({ issue_id: issue.id })).subject).toBe("locked");

      await admin.issues.update({ issue_id: issue.id, subject: "no lock sent" });
      expect((await admin.issues.get({ issue_id: issue.id })).subject).toBe("no lock sent");
    } finally {
      await admin.issues.delete({ issue_id: issue.id });
    }
  });

  it("rm.request PUT with an object body updates, and GET with arrayFormat comma includes both keys", async () => {
    const issue = await admin.issues.create({
      project_id: server.projectIdentifier,
      subject: "raw put",
    });
    try {
      const updated = await admin.request({
        method: "PUT",
        path: `issues/${issue.id}.json`,
        body: { issue: { subject: "raw put done", notes: "via request" } },
      });
      const read = parsed(
        READ,
        await admin.request({
          method: "GET",
          path: `issues/${issue.id}.json`,
          query: { include: ["journals", "watchers"] },
          arrayFormat: "comma",
        }),
      );

      expect(updated).toBeUndefined();
      expect(read.issue.subject).toBe("raw put done");
      expect(read.issue.journals).toHaveLength(1);
      expect(read.issue.watchers).toMatchObject([{ name: "Redmine Admin" }]);
    } finally {
      await admin.issues.delete({ issue_id: issue.id });
    }
  });

  it("rm.request array formats reach the server: Redmine reads comma and brackets, and keeps only the last repeated key", async () => {
    const issue = await admin.issues.create({
      project_id: server.projectIdentifier,
      subject: "formats",
    });
    try {
      const keys = async (arrayFormat: "brackets" | "comma" | "repeat") => {
        const { issue: read } = parsed(
          ISSUE,
          await admin.request({
            method: "GET",
            path: `issues/${issue.id}.json`,
            query: { include: ["journals", "watchers"] },
            arrayFormat,
          }),
        );
        return ["journals", "watchers"].filter((key) => key in read);
      };

      expect(await keys("comma")).toEqual(["journals", "watchers"]);
      expect(await keys("brackets")).toEqual(["journals", "watchers"]);
      expect(await keys("repeat")).toEqual(["watchers"]);
    } finally {
      await admin.issues.delete({ issue_id: issue.id });
    }
  });
});
