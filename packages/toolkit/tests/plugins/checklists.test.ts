import type { Access } from "@redmine-ts/sdk";
import { createRedmine } from "@redmine-ts/sdk";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";
import { z } from "zod";
import { createRedmineTools } from "../../src/index.ts";
import type { CallToolResult, JsonObject, Observation, Plugin } from "../../src/index.ts";
import { describePluginServers } from "./env.ts";

const Checklist = z.array(
  z.object({ id: z.int(), subject: z.string(), is_done: z.boolean(), is_section: z.boolean() }),
);

function structured(result: CallToolResult): JsonObject {
  expect(result.isError, JSON.stringify(result.content)).toBeUndefined();
  return result.structuredContent ?? {};
}

function failure(result: CallToolResult) {
  expect(result.isError).toBe(true);
  const [message, data] = result.content;
  const parsed: unknown = data?.type === "text" ? JSON.parse(data.text) : undefined;
  return { message: message?.type === "text" ? message.text : "", data: parsed };
}

describePluginServers("RedmineUP Checklists", (server) => {
  const admin = createRedmine({ baseUrl: server.baseUrl, auth: { apiKey: server.adminKey } });
  const sent: Array<Observation> = [];
  const tools = (
    apiKey: string,
    {
      access = "full",
      plugins = ["checklists"],
    }: { access?: Access; plugins?: Array<Plugin> } = {},
  ) =>
    createRedmineTools(
      { baseUrl: server.baseUrl, auth: { apiKey }, access },
      { plugins, observe: (observation) => sent.push(observation) },
    );
  const member = tools(server.memberKey);
  let issueId = 0;

  const checklist = async () => {
    const context = structured(
      await member.call("issue_context", { issue_id: issueId, journals: 0 }),
    );
    return Checklist.parse(context.checklist);
  };
  const subjects = (items: z.output<typeof Checklist>) => items.map((item) => item.subject);

  beforeAll(async () => {
    const issue = await admin.issues.create({
      project_id: server.projectIdentifier,
      subject: `checklists ${new Date().toISOString()}`,
    });
    issueId = issue.id;
  });

  afterAll(async () => {
    if (issueId !== 0) {
      await admin.issues.delete({ issue_id: issueId });
    }
  });

  it("adds items, a section and a placed item in one call, and returns the list", async () => {
    const result = structured(
      await member.call("checklists_update", {
        issue_id: issueId,
        add: [
          { subject: "Write the fix" },
          { subject: "Release", is_section: true },
          { subject: "Tag the version" },
          { subject: "Reproduce", position: 1 },
        ],
      }),
    );
    expect(result.issue_id).toBe(issueId);
    const items = Checklist.parse(result.checklist);
    expect(subjects(items)).toEqual(["Reproduce", "Write the fix", "Release", "Tag the version"]);
    expect(items.map((item) => item.is_section)).toEqual([false, false, true, false]);
    expect(await checklist()).toEqual(items);
  });

  it("ticks and renames by id without the subject, and moves an item", async () => {
    const [reproduce, fix, , tag] = await checklist();
    const items = Checklist.parse(
      structured(
        await member.call("checklists_update", {
          issue_id: issueId,
          change: [
            { id: reproduce!.id, is_done: true },
            { id: fix!.id, subject: "Write the fix and a test" },
            { id: tag!.id, position: 1 },
          ],
        }),
      ).checklist,
    );
    expect(subjects(items)).toEqual([
      "Tag the version",
      "Reproduce",
      "Write the fix and a test",
      "Release",
    ]);
    expect(items.find((item) => item.id === reproduce!.id)?.is_done).toBe(true);
  });

  it("lets a user with Done checklist items but not Edit checklist items tick", async () => {
    const [, , fix] = await checklist();
    const items = Checklist.parse(
      structured(
        await tools(server.doerKey).call("checklists_update", {
          issue_id: issueId,
          change: [{ id: fix!.id, is_done: true }],
        }),
      ).checklist,
    );
    expect(items.find((item) => item.id === fix!.id)?.is_done).toBe(true);
  });

  it("reports a change the plugin drops for a user without either permission", async () => {
    const before = await checklist();
    const { message, data } = failure(
      await tools(server.viewerKey).call("checklists_update", {
        issue_id: issueId,
        add: [{ subject: "Dropped" }],
      }),
    );
    expect(message).toContain("changed no checklist item");
    expect(data).toMatchObject({ kind: "not_applied", not_applied: ['add "Dropped"'] });
    expect(await checklist()).toEqual(before);
  });

  it("reports a move the plugin drops for a user without either permission", async () => {
    const before = await checklist();
    const last = before.at(-1)!;
    const { message, data } = failure(
      await tools(server.viewerKey).call("checklists_update", {
        issue_id: issueId,
        change: [{ id: last.id, position: 1 }],
      }),
    );
    expect(message).toContain("changed no checklist item");
    expect(data).toMatchObject({ kind: "not_applied", not_applied: [`move of item ${last.id}`] });
    expect(await checklist()).toEqual(before);
  });

  it("tells an issue the user may not see from a missing View checklist", async () => {
    const identifier = `hidden-${Date.now()}`;
    const project = await admin.projects.create({ name: identifier, identifier, is_public: false });
    try {
      const hidden = await admin.issues.create({ project_id: project.id, subject: "Hidden" });
      const { message, data } = failure(
        await tools(server.viewerKey).call("checklists_update", {
          issue_id: hidden.id,
          add: [{ subject: "No" }],
        }),
      );
      expect(message).toBe(
        `The key's user may not see issue ${hidden.id}: Redmine answered 403 for the issue itself. Nothing was changed.`,
      );
      expect(data).toEqual({ kind: "forbidden", issue_id: hidden.id });
    } finally {
      await admin.projects.delete({ project_id: project.id });
    }
  });

  it("explains a user without View checklist, in issue_context and in the write", async () => {
    const outsider = tools(server.outsiderKey);
    const context = structured(
      await outsider.call("issue_context", { issue_id: issueId, journals: 0 }),
    );
    expect(context.checklist).toBeUndefined();
    expect(context.checklist_unavailable).toContain("view_checklists");
    const { message } = failure(
      await outsider.call("checklists_update", { issue_id: issueId, add: [{ subject: "No" }] }),
    );
    expect(message).toContain("view_checklists");
    expect(message).toContain("Nothing was changed");
  });

  it("refuses a delete in no-delete before it writes, and deletes in full", async () => {
    const [tag] = await checklist();
    sent.length = 0;
    const { message, data } = failure(
      await tools(server.memberKey, { access: "no-delete" }).call("checklists_update", {
        issue_id: issueId,
        delete: [tag!.id],
      }),
    );
    expect(message).toBe(
      'The "no-delete" access mode refused checklists_update, because `_destroy` in `checklists_attributes` deletes that record. Nothing was changed.',
    );
    expect(data).toMatchObject({ kind: "access_denied" });
    expect(sent.filter((seen) => seen.kind === "refused" || seen.method !== "GET")).toEqual([
      { kind: "refused", tier: "delete" },
    ]);
    const items = Checklist.parse(
      structured(await member.call("checklists_update", { issue_id: issueId, delete: [tag!.id] }))
        .checklist,
    );
    expect(items.map((item) => item.id)).not.toContain(tag!.id);
  });

  it("refuses an id the issue's checklist lacks", async () => {
    const { data } = failure(
      await member.call("checklists_update", {
        issue_id: issueId,
        change: [{ id: 999_999, is_done: true }],
      }),
    );
    expect(data).toMatchObject({ kind: "unknown_item", item_ids: [999_999] });
  });

  it("leaves the checklist and its request out without the plugins setting", async () => {
    sent.length = 0;
    const plain = tools(server.memberKey, { plugins: [] });
    const context = structured(
      await plain.call("issue_context", { issue_id: issueId, journals: 0 }),
    );
    expect(context).not.toHaveProperty("checklist");
    expect(sent.some((seen) => seen.kind === "exchange" && seen.url.includes("checklists"))).toBe(
      false,
    );
    expect(plain.tools.map((tool) => tool.name)).not.toContain("checklists_update");
  });

  it("puts the checklist in the issue resource", async () => {
    const markdown = (await member.readText(`redmine://issues/${issueId}`))?.text;
    expect(markdown).toContain("## Checklist");
    expect(markdown).toContain("- [x] Reproduce");
    expect(markdown).toContain("- **Release**");
  });
});
