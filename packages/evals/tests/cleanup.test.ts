import { describe, expect, it } from "vite-plus/test";
import type { ServerEnv } from "../../../scripts/env-file.ts";
import { admin, clearRun, detailField } from "../src/redmine.ts";
import type { Scaffold } from "../src/redmine.ts";

const env: ServerEnv = {
  baseUrl: "http://redmine.test",
  adminKey: "admin",
  userKey: "user",
  projectIdentifier: "sdk-test",
  customFields: { Severity: 1, Tags: 2 },
};

const scaffold: Scaffold = {
  projectId: 40,
  trackerId: 1,
  areaFieldId: 7,
  statuses: {},
  agentKey: "k",
  people: {
    agent: { id: 10, name: "Sam Rivera" },
    dana: { id: 11, name: "Dana Whitfield" },
    chrisPark: { id: 12, name: "Chris Park" },
    chrisOrtega: { id: 13, name: "Chris Ortega" },
  },
};

describe("clearRun", () => {
  it("deletes moved and authored issues, skips gone ones, and keeps other projects' versions", async () => {
    const deleted: Array<string> = [];
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      });
    const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const url = new URL(String(input instanceof Request ? input.url : input));
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      if (method === "DELETE") {
        // Seeded issue 2 is gone already.
        if (url.pathname === "/issues/2.json") {
          return json({ errors: ["not found"] }, 404);
        }
        deleted.push(url.pathname);
        return new Response(null, { status: 204 });
      }
      switch (url.pathname) {
        case "/issues.json": {
          // The project's issue 1, and issue 3 that the agent wrote in another project.
          const id = url.searchParams.has("author_id") ? 3 : 1;
          return json({ issues: [{ id }], total_count: 1, offset: 0, limit: 100 });
        }
        case "/projects/agent-eval/versions.json":
          return json({
            versions: [
              { id: 5, name: "a", project: { id: 40, name: "Eval" } },
              { id: 6, name: "b", project: { id: 1, name: "Shared" } },
            ],
            total_count: 2,
          });
        case "/projects/agent-eval/issue_categories.json":
          return json({ issue_categories: [{ id: 8, name: "c" }], total_count: 1 });
        default:
          throw new Error(`unexpected ${method} ${url.pathname}`);
      }
    };
    const rm = admin(env, fetch);
    // Seeded issue 4 was moved out of the project.
    await clearRun(rm, scaffold, [2, 4]);
    expect(deleted).toEqual([
      "/issues/1.json",
      "/issues/4.json",
      "/issues/3.json",
      "/versions/5.json",
      "/issue_categories/8.json",
    ]);
  });
});

describe("detailField", () => {
  it("names journal details like the snapshot's fields", () => {
    expect(detailField({ property: "attr", name: "status_id" }, 7)).toBe("status");
    expect(detailField({ property: "cf", name: "7" }, 7)).toBe("area");
    expect(detailField({ property: "relation", name: "relates" }, 7)).toBe("relation:relates");
    expect(detailField({ property: "attr", name: "lock_version" }, 7)).toBe("attr:lock_version");
  });
});
