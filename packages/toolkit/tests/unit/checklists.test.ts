import type { Access } from "@redmine-ts/sdk";
import { describe, expect, test } from "vite-plus/test";
import { z } from "zod";
import { createRedmineTools, noneListed } from "../../src/index.ts";
import type { CallToolResult, RedmineToolsOptions } from "../../src/index.ts";

interface Stored {
  id: number;
  subject: string;
  is_done: boolean;
  is_section: boolean;
  position: number;
}

const Put = z.object({
  issue: z.object({
    checklists_attributes: z.record(
      z.string(),
      z.strictObject({
        id: z.int().optional(),
        subject: z.string().optional(),
        is_done: z.boolean().optional(),
        is_section: z.boolean().optional(),
        position: z.int().optional(),
        _destroy: z.literal(true).optional(),
      }),
    ),
  }),
});

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const ISSUE = { id: 7, subject: "Login fails", description: "", project: { id: 1, name: "Web" } };

/**
 * Issue 7 with the plugin's checklist route. Like Light 4.1.0, PUT drops an entry for an existing item
 * without a subject, stores a position as given, puts a new item without one at the bottom, and
 * answers 404 to an id the issue lacks. `vanishes` deletes that item just before the PUT.
 */
function fakeRedmine({
  checklist = "answers",
  issue = "answers",
  drops = false,
  vanishes,
}: {
  checklist?: "answers" | "forbidden" | "missing";
  issue?: "answers" | "hidden" | "missing";
  drops?: boolean;
  vanishes?: number;
} = {}) {
  const items: Array<Stored> = [
    { id: 1, subject: "Reproduce", is_done: false, is_section: false, position: 1 },
    { id: 2, subject: "Fix", is_done: false, is_section: false, position: 2 },
    { id: 3, subject: "Release", is_done: false, is_section: true, position: 3 },
  ];
  const requests: Array<{ method: string; path: string; body?: unknown }> = [];
  let nextId = 4;
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = init?.method ?? "GET";
    const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    requests.push({ method, path: url.pathname, ...(body === undefined ? {} : { body }) });
    if (url.pathname === "/issues/7/checklists.json") {
      if (checklist === "forbidden") {
        return new Response(null, { status: 403 });
      }
      if (checklist === "missing") {
        return new Response("<html>Page not found</html>", { status: 404 });
      }
      const sorted = items.toSorted((a, b) => a.position - b.position || a.id - b.id);
      return json({ checklists: sorted.map((item) => ({ ...item, issue_id: 7 })) });
    }
    if (url.pathname === "/issues/7.json" && method === "GET") {
      if (issue !== "answers") {
        return new Response(null, { status: issue === "hidden" ? 403 : 404 });
      }
      return json({ issue: { ...ISSUE, journals: [], allowed_statuses: [] } });
    }
    if (url.pathname === "/issues/7.json" && method === "PUT") {
      const attributes = Put.parse(body).issue.checklists_attributes;
      const gone = items.findIndex((item) => item.id === vanishes);
      if (gone !== -1) {
        items.splice(gone, 1);
      }
      const ids = Object.values(attributes).flatMap((entry) => entry.id ?? []);
      if (ids.some((id) => !items.some((item) => item.id === id))) {
        return new Response(null, { status: 404 });
      }
      for (const entry of drops ? [] : Object.values(attributes)) {
        const existing = items.find((item) => item.id === entry.id);
        if (entry._destroy === true) {
          items.splice(items.indexOf(existing!), 1);
        } else if (typeof entry.subject === "string") {
          const { id: _, ...fields } = entry;
          if (existing === undefined) {
            const bottom = Math.max(0, ...items.map((item) => item.position)) + 1;
            items.push({
              id: nextId++,
              is_done: false,
              is_section: false,
              position: bottom,
              ...fields,
              subject: entry.subject,
            });
          } else {
            Object.assign(existing, fields);
          }
        }
      }
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 404 });
  };
  return { items, requests, fetch };
}

function build(
  fetch: typeof globalThis.fetch,
  options: RedmineToolsOptions = { plugins: ["checklists"] },
  access: Access = "full",
) {
  return createRedmineTools(
    { baseUrl: "http://redmine.test", auth: { apiKey: "test-key" }, access, fetch },
    options,
  );
}

const refuse: typeof fetch = () => {
  throw new Error("the tools sent a request");
};

function failure(result: CallToolResult) {
  expect(result.isError).toBe(true);
  const [message, data] = result.content;
  const parsed: unknown = data?.type === "text" ? JSON.parse(data.text) : undefined;
  return { message: message?.type === "text" ? message.text : "", data: parsed };
}

const names = (options: RedmineToolsOptions, access: Access = "full") =>
  build(refuse, options, access).tools.map((tool) => tool.name);

describe("the plugins option", () => {
  test("throws a TypeError for an unknown plugin", () => {
    // @ts-expect-error a value from outside TypeScript
    expect(() => build(refuse, { plugins: ["agile"] })).toThrow(
      new TypeError('plugins names "agile"; the plugins are checklists'),
    );
  });

  test("changes nothing in the listing when it names no plugin", () => {
    const without = build(refuse, {});
    const empty = build(refuse, { plugins: [] });
    expect(empty.tools).toEqual(without.tools);
    expect(empty.instructions).toBe(without.instructions);
    expect(names({})).not.toContain("checklists_update");
    expect(JSON.stringify(without.tools)).not.toContain("checklist");
    expect(without.instructions).not.toContain("checklist");
  });

  test.each([
    { access: "full", listed: true },
    { access: "no-delete", listed: true },
    { access: "read-only", listed: false },
  ] as const)("lists checklists_update in $access access: $listed", ({ access, listed }) => {
    const tools = build(refuse, { plugins: ["checklists"] }, access);
    expect(tools.tools.some((tool) => tool.name === "checklists_update")).toBe(listed);
    expect(tools.instructions.includes("checklists_update")).toBe(listed);
    const context = tools.tools.find((tool) => tool.name === "issue_context");
    expect(Object.keys(context?.outputSchema.properties ?? {})).toEqual(
      expect.arrayContaining(["checklist", "checklist_unavailable"]),
    );
  });

  test("describes delete by access mode", () => {
    const description = (access: Access) =>
      build(refuse, { plugins: ["checklists"] }, access).tools.find(
        (tool) => tool.name === "checklists_update",
      )?.description;
    expect(description("full")).toContain("Redmine has no undo for delete.");
    expect(description("no-delete")).toContain("The no-delete access mode refuses delete.");
  });

  test("filters the checklists group with tools, and never lists it without plugins", () => {
    expect(names({ tools: ["checklists"] })).toEqual([]);
    expect(names({ tools: ["checklists"], plugins: ["checklists"] })).toEqual([
      "checklists_update",
    ]);
    expect(names({ tools: ["workflow"], plugins: ["checklists"] })).not.toContain(
      "checklists_update",
    );
    expect(names({ tools: ["checklists_update", "issue_context"] })).toEqual([
      "issue_context",
      "text_read",
    ]);
  });

  test("names the plugin when a selection lists only plugin tools", () => {
    const tools = new Set(["checklists_update"]);
    expect(noneListed(tools, "full", undefined)).toEqual({
      kind: "plugin",
      plugin: "checklists",
      tool: "checklists_update",
    });
    expect(noneListed(tools, "full", undefined, { plugins: ["checklists"] })).toBeUndefined();
    expect(noneListed(tools, "read-only", undefined, { plugins: ["checklists"] })).toEqual({
      kind: "access",
      access: "read-only",
      version: undefined,
    });
  });

  test("refuses checklists_update without plugins and sends nothing", async () => {
    const { message, data } = failure(
      await build(refuse, {}).call("checklists_update", { issue_id: 7, add: [{ subject: "A" }] }),
    );
    expect(message).toBe(
      "checklists_update needs the checklists plugin, which the plugins option leaves out. Nothing was sent.",
    );
    expect(data).toEqual({ kind: "plugin_off", tool: "checklists_update", plugin: "checklists" });
  });
});

describe("issue_context with checklists", () => {
  test("sends no checklist request without plugins", async () => {
    const redmine = fakeRedmine();
    const result = await build(redmine.fetch, {}).call("issue_context", { issue_id: 7 });
    expect(result.structuredContent).not.toHaveProperty("checklist");
    expect(redmine.requests.map(({ path }) => path)).toEqual(["/issues/7.json"]);
  });

  test("adds the checklist in order with plugins", async () => {
    const redmine = fakeRedmine();
    const result = await build(redmine.fetch).call("issue_context", { issue_id: 7 });
    expect(result.structuredContent?.checklist).toEqual([
      { id: 1, subject: "Reproduce", is_done: false, is_section: false },
      { id: 2, subject: "Fix", is_done: false, is_section: false },
      { id: 3, subject: "Release", is_done: false, is_section: true },
    ]);
    expect(redmine.requests.map(({ path }) => path).toSorted()).toEqual([
      "/issues/7.json",
      "/issues/7/checklists.json",
    ]);
  });

  test.each([
    { checklist: "forbidden", says: "View checklist (view_checklists)" },
    { checklist: "missing", says: "the RedmineUP Checklists plugin is not installed" },
  ] as const)("says why the checklist is $checklist", async ({ checklist, says }) => {
    const result = await build(fakeRedmine({ checklist }).fetch).call("issue_context", {
      issue_id: 7,
    });
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).not.toHaveProperty("checklist");
    expect(result.structuredContent?.checklist_unavailable).toContain(says);
  });

  test("adds a Checklist section to the issue resource only with plugins", async () => {
    const markdown = (await build(fakeRedmine().fetch).readText("redmine://issues/7"))?.text;
    expect(markdown).toContain("## Checklist");
    expect(markdown).toContain("- [ ] Reproduce");
    expect(markdown).toContain("- **Release**");
    const redmine = fakeRedmine();
    expect((await build(redmine.fetch, {}).readText("redmine://issues/7"))?.text).not.toContain(
      "Checklist",
    );
    expect(redmine.requests.map(({ path }) => path)).not.toContain("/issues/7/checklists.json");
  });

  test("leaves the checklist out of a later journals page", async () => {
    const redmine = fakeRedmine();
    const result = await build(redmine.fetch).call("issue_context", {
      issue_id: 7,
      journals_after: 1,
    });
    expect(result.structuredContent).not.toHaveProperty("checklist");
    expect(redmine.requests.map(({ path }) => path)).toEqual(["/issues/7.json"]);
  });
});

describe("checklists_update", () => {
  const sentBody = (requests: ReturnType<typeof fakeRedmine>["requests"]) =>
    requests.find(({ method }) => method === "PUT")?.body;

  test("sends checklists_attributes keyed by index and names each changed item's subject", async () => {
    const redmine = fakeRedmine();
    const result = await build(redmine.fetch).call("checklists_update", {
      issue_id: 7,
      add: [{ subject: "Write a test" }],
      change: [{ id: 1, is_done: true }],
      delete: [3],
    });
    expect(sentBody(redmine.requests)).toEqual({
      issue: {
        checklists_attributes: {
          "0": { id: 1, subject: "Reproduce", is_done: true },
          "1": { id: 3, _destroy: true },
          "2": { subject: "Write a test", is_done: false, is_section: false },
        },
      },
    });
    expect(result.structuredContent).toMatchObject({
      issue_id: 7,
      checklist: [
        { id: 1, subject: "Reproduce", is_done: true, is_section: false },
        { id: 2, subject: "Fix", is_done: false, is_section: false },
        { id: 4, subject: "Write a test", is_done: false, is_section: false },
      ],
    });
  });

  test("rewrites positions when it places an item, since the plugin shifts none", async () => {
    const redmine = fakeRedmine();
    const result = await build(redmine.fetch).call("checklists_update", {
      issue_id: 7,
      add: [{ subject: "Triage", position: 1 }],
      change: [{ id: 3, position: 2 }],
    });
    expect(sentBody(redmine.requests)).toEqual({
      issue: {
        checklists_attributes: {
          "0": { id: 1, subject: "Reproduce", position: 3 },
          "1": { id: 2, subject: "Fix", position: 4 },
          "2": { id: 3, subject: "Release", position: 2 },
          "3": { subject: "Triage", is_done: false, is_section: false, position: 1 },
        },
      },
    });
    const checklist = z
      .array(z.object({ subject: z.string() }))
      .parse(result.structuredContent?.checklist);
    expect(checklist.map(({ subject }) => subject)).toEqual([
      "Triage",
      "Release",
      "Reproduce",
      "Fix",
    ]);
  });

  const subjectsOf = (result: CallToolResult) =>
    z
      .array(z.object({ subject: z.string() }))
      .parse(result.structuredContent?.checklist)
      .map(({ subject }) => subject);

  test("puts an item placed past the end after the new items without a position", async () => {
    const result = await build(fakeRedmine().fetch).call("checklists_update", {
      issue_id: 7,
      add: [{ subject: "Last?", position: 99 }, { subject: "Unplaced" }],
    });
    expect(subjectsOf(result)).toEqual(["Reproduce", "Fix", "Release", "Unplaced", "Last?"]);
  });

  test("keeps the input order of items placed at the same position", async () => {
    const result = await build(fakeRedmine().fetch).call("checklists_update", {
      issue_id: 7,
      add: [
        { subject: "A", position: 1 },
        { subject: "B", position: 1 },
      ],
    });
    expect(subjectsOf(result)).toEqual(["A", "B", "Reproduce", "Fix", "Release"]);
  });

  test("keeps the input order of changed items placed at the same position", async () => {
    const result = await build(fakeRedmine().fetch).call("checklists_update", {
      issue_id: 7,
      change: [
        { id: 3, position: 1 },
        { id: 2, position: 1 },
      ],
    });
    expect(subjectsOf(result)).toEqual(["Release", "Fix", "Reproduce"]);
  });

  test("tells apart new items with the same subject by the order they were added", async () => {
    const result = await build(fakeRedmine().fetch).call("checklists_update", {
      issue_id: 7,
      add: [
        { subject: "X", position: 99 },
        { subject: "X", position: 1 },
      ],
    });
    expect(result.isError, JSON.stringify(result.content)).toBeFalsy();
    expect(subjectsOf(result)).toEqual(["X", "Reproduce", "Fix", "Release", "X"]);
  });

  test("refuses a delete in no-delete before it writes", async () => {
    const redmine = fakeRedmine();
    const seen: Array<unknown> = [];
    const tools = createRedmineTools(
      {
        baseUrl: "http://redmine.test",
        auth: { apiKey: "k" },
        access: "no-delete",
        fetch: redmine.fetch,
      },
      { plugins: ["checklists"], observe: (observation) => seen.push(observation) },
    );
    const { message, data } = failure(
      await tools.call("checklists_update", {
        issue_id: 7,
        change: [{ id: 1, is_done: true }],
        delete: [2],
      }),
    );
    expect(message).toBe(
      'The "no-delete" access mode refused checklists_update, because `_destroy` in `checklists_attributes` deletes that record. Nothing was changed.',
    );
    expect(data).toMatchObject({ kind: "access_denied", access: "no-delete", method: "PUT" });
    expect(redmine.requests).toEqual([{ method: "GET", path: "/issues/7/checklists.json" }]);
    expect(seen.at(-1)).toEqual({ kind: "refused", tier: "delete" });
  });

  test("ticks in no-delete", async () => {
    const redmine = fakeRedmine();
    const result = await build(redmine.fetch, { plugins: ["checklists"] }, "no-delete").call(
      "checklists_update",
      { issue_id: 7, change: [{ id: 2, is_done: true }] },
    );
    expect(result.isError).toBeUndefined();
    expect(redmine.items.find((item) => item.id === 2)?.is_done).toBe(true);
  });

  test("refuses a write in read-only before any request", async () => {
    const redmine = fakeRedmine();
    const { message } = failure(
      await build(redmine.fetch, { plugins: ["checklists"] }, "read-only").call(
        "checklists_update",
        { issue_id: 7, add: [{ subject: "A" }] },
      ),
    );
    expect(message).toBe(
      'checklists_update sends PUT, which the "read-only" access mode refuses. Nothing was sent.',
    );
    expect(redmine.requests).toEqual([]);
  });

  test.each([
    [{}, "give at least one item in add, change or delete"],
    [{ change: [{ id: 1, is_done: true }], delete: [1] }, "item 1 appears more than once"],
  ])("refuses %j before any request", async (args, says) => {
    const redmine = fakeRedmine();
    const { message } = failure(
      await build(redmine.fetch).call("checklists_update", { issue_id: 7, ...args }),
    );
    expect(message).toContain(says);
    expect(redmine.requests).toEqual([]);
  });

  test("refuses a blank or long subject", async () => {
    const tools = build(refuse);
    for (const subject of ["  ", "x".repeat(1001)]) {
      const result = await tools.call("checklists_update", { issue_id: 7, add: [{ subject }] });
      expect(result.isError).toBe(true);
    }
  });

  test("refuses an id the checklist lacks, with the items it has", async () => {
    const redmine = fakeRedmine();
    const { message, data } = failure(
      await build(redmine.fetch).call("checklists_update", {
        issue_id: 7,
        change: [{ id: 9, is_done: true }],
      }),
    );
    expect(message).toBe(
      "Issue 7 has no checklist item 9. Nothing was changed. checklist holds the items it has.",
    );
    expect(data).toMatchObject({ kind: "unknown_item", item_ids: [9] });
    expect(redmine.requests.some(({ method }) => method === "PUT")).toBe(false);
  });

  test("reports changes the plugin drops", async () => {
    const { message, data } = failure(
      await build(fakeRedmine({ drops: true }).fetch).call("checklists_update", {
        issue_id: 7,
        add: [{ subject: "A" }],
        change: [{ id: 1, is_done: true }],
      }),
    );
    expect(message).toContain("changed no checklist item");
    expect(message).toContain("edit_checklists");
    expect(data).toMatchObject({
      kind: "not_applied",
      not_applied: ['add "A"', "change of item 1"],
    });
  });

  test("reports a move the plugin drops", async () => {
    const { message, data } = failure(
      await build(fakeRedmine({ drops: true }).fetch).call("checklists_update", {
        issue_id: 7,
        change: [{ id: 3, position: 1 }],
      }),
    );
    expect(message).toContain("changed no checklist item");
    expect(data).toMatchObject({ kind: "not_applied", not_applied: ["move of item 3"] });
  });

  test("explains an item deleted after the tool read the checklist", async () => {
    const { message, data } = failure(
      await build(fakeRedmine({ vanishes: 2 }).fetch).call("checklists_update", {
        issue_id: 7,
        change: [{ id: 2, is_done: true }],
      }),
    );
    expect(message).toBe(
      "Issue 7 has no checklist item 2 any more: the checklist changed since the tool read it. Nothing was changed. checklist holds the items it has.",
    );
    expect(data).toMatchObject({
      kind: "unknown_item",
      item_ids: [2],
      checklist: [{ id: 1 }, { id: 3 }],
    });
  });

  test.each([
    {
      checklist: "forbidden",
      issue: "hidden",
      says: "The key's user may not see issue 7: Redmine answered 403 for the issue itself. Nothing was changed.",
      kind: "forbidden",
    },
    {
      checklist: "forbidden",
      issue: "missing",
      says: "Issue 7 does not exist. Nothing was changed.",
      kind: "not_found",
    },
    {
      checklist: "missing",
      issue: "missing",
      says: "Issue 7 does not exist. Nothing was changed.",
      kind: "not_found",
    },
  ] as const)(
    "says the issue is $issue when the checklist is $checklist",
    async ({ checklist, issue, says, kind }) => {
      const redmine = fakeRedmine({ checklist, issue });
      const { message, data } = failure(
        await build(redmine.fetch).call("checklists_update", {
          issue_id: 7,
          add: [{ subject: "A" }],
        }),
      );
      expect(message).toBe(says);
      expect(data).toEqual({ kind, issue_id: 7 });
      expect(redmine.requests.some(({ method }) => method === "PUT")).toBe(false);
    },
  );

  test.each([
    { checklist: "forbidden", says: "that takes View checklist (view_checklists)" },
    { checklist: "missing", says: "the RedmineUP Checklists plugin is not installed" },
  ] as const)(
    "explains a $checklist checklist and changes nothing",
    async ({ checklist, says }) => {
      const redmine = fakeRedmine({ checklist });
      const { message } = failure(
        await build(redmine.fetch).call("checklists_update", {
          issue_id: 7,
          add: [{ subject: "A" }],
        }),
      );
      expect(message).toContain(says);
      expect(message).toContain("Nothing was changed.");
      expect(redmine.requests.some(({ method }) => method === "PUT")).toBe(false);
    },
  );
});
