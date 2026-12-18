import { createRedmine, RedmineError } from "@redmine-ts/sdk";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";
import { z } from "zod";
import { createRedmineTools } from "../../src/index.ts";
import type { CallToolResult, JsonObject } from "../../src/index.ts";
import { describeServers } from "./env.ts";

const Refusal = z.looseObject({
  kind: z.literal("unseen_journals"),
  reason: z.string(),
  newest_journal_id: z.int().nullable(),
  journals: z.array(
    z.looseObject({
      id: z.int(),
      user: z.string(),
      notes: z.string(),
      own: z.boolean().optional(),
    }),
  ),
});

function refusal(result: CallToolResult) {
  expect(result.isError).toBe(true);
  const last = result.content.at(-1);
  return Refusal.parse(JSON.parse(last?.type === "text" ? last.text : "null"));
}

describeServers("seen_journal_id", (server) => {
  const marker = `sj${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const admin = createRedmine({ baseUrl: server.baseUrl, auth: { apiKey: server.adminKey } });
  const member = createRedmine({ baseUrl: server.baseUrl, auth: { apiKey: server.jsmithKey } });
  const { call } = createRedmineTools({
    baseUrl: server.baseUrl,
    auth: { apiKey: server.adminKey },
    version: server.version,
    access: "no-delete",
  });
  const issues: Array<number> = [];
  let memberName = "";

  beforeAll(async () => {
    const me = await member.users.current();
    memberName = `${me.firstname} ${me.lastname}`;
  });

  afterAll(async () => {
    for (const issue_id of issues) {
      await admin.issues.delete({ issue_id }).catch((error: unknown) => {
        if (!RedmineError.is(error, "not_found")) {
          throw error;
        }
      });
    }
  });

  async function discussed(): Promise<{ issue_id: number; own: number }> {
    const { id: issue_id } = await admin.issues.create({
      project_id: server.projectIdentifier,
      subject: `Seen journal ${marker}`,
    });
    issues.push(issue_id);
    await admin.issues.update({ issue_id, notes: `Looking into it ${marker}` });
    const own = await newest(issue_id);
    await member.issues.update({ issue_id, notes: `Already fixed ${marker}` });
    return { issue_id, own };
  }

  async function newest(issue_id: number): Promise<number> {
    const { journals } = await admin.issues.get({ issue_id, include: ["journals"] });
    return Math.max(0, ...journals.map(({ id }) => id));
  }

  const write = (name: string, args: JsonObject) => call(name, args);

  it("issues_update refuses after another user's note, lists it, and writes nothing", async () => {
    const { issue_id, own } = await discussed();
    const before = await admin.issues.get({ issue_id, include: ["journals"] });
    const refused = refusal(
      await write("issues_update", { issue_id, notes: "Closing.", seen_journal_id: 0 }),
    );
    expect(refused).toMatchObject({
      reason: "journals_since",
      newest_journal_id: Math.max(...before.journals.map(({ id }) => id)),
    });
    expect(refused.journals.map(({ id }) => id)).toEqual(before.journals.map(({ id }) => id));
    expect(refused.journals).toMatchObject([
      { id: own, own: true },
      { user: memberName, notes: `Already fixed ${marker}` },
    ]);
    expect(refused.journals[1]).not.toHaveProperty("own");
    const after = await admin.issues.get({ issue_id, include: ["journals"] });
    expect(after.journals).toHaveLength(before.journals.length);
    expect(after.updated_on).toBe(before.updated_on);
  });

  it("issues_apply_update refuses a stale id and leaves the status", async () => {
    const { issue_id, own } = await discussed();
    const before = await admin.issues.get({ issue_id });
    const refused = refusal(
      await write("issues_apply_update", {
        issue_id,
        status: "In Progress",
        seen_journal_id: own,
      }),
    );
    expect(refused.journals).toMatchObject([{ user: memberName }]);
    expect((await admin.issues.get({ issue_id })).status.id).toBe(before.status.id);
  });

  it("issues_transition refuses a stale id, then writes with the newest one", async () => {
    const { issue_id, own } = await discussed();
    const refused = refusal(
      await write("issues_transition", { issue_id, status: "In Progress", seen_journal_id: own }),
    );
    expect(refused.reason).toBe("journals_since");
    const result = await write("issues_transition", {
      issue_id,
      status: "In Progress",
      notes: "Taking it.",
      seen_journal_id: refused.newest_journal_id,
    });
    expect(result.isError).toBeUndefined();
    const latest = await newest(issue_id);
    expect(result.structuredContent).toMatchObject({
      status: { name: "In Progress" },
      journal: { id: latest },
      seen_journal_id: latest,
    });
    expect(result.structuredContent).not.toHaveProperty("unseen_after_write");
  });

  it("issues_update with the newest id writes and gives the next id", async () => {
    const { issue_id } = await discussed();
    const seen = await newest(issue_id);
    const result = await write("issues_update", {
      issue_id,
      notes: "Thanks.",
      seen_journal_id: seen,
    });
    const latest = await newest(issue_id);
    expect(latest).toBeGreaterThan(seen);
    expect(result.structuredContent).toEqual({
      ok: true,
      journal: { id: latest, note: 3 },
      seen_journal_id: latest,
    });
  });

  it("issues_update with private notes and a change counts both of its journals as its own", async () => {
    const { issue_id } = await discussed();
    const seen = await newest(issue_id);
    const statuses = await admin.issueStatuses.list().all();
    const inProgress = statuses.find(({ name }) => name === "In Progress")!;
    const result = await write("issues_update", {
      issue_id,
      notes: `Private ${marker}`,
      private_notes: true,
      status_id: inProgress.id,
      seen_journal_id: seen,
    });
    const { journals } = await admin.issues.get({ issue_id, include: ["journals"] });
    const added = journals.filter(({ id }) => id > seen);
    expect(added).toMatchObject([
      { notes: null, private_notes: false, details: [{ name: "status_id" }] },
      { notes: `Private ${marker}`, private_notes: true, details: [] },
    ]);
    const latest = Math.max(...added.map(({ id }) => id));
    expect(result.structuredContent).toEqual({
      ok: true,
      journal: { id: latest, note: 4 },
      seen_journal_id: latest,
    });
  });

  it("an id of another issue's journal counts as stale", async () => {
    const first = await discussed();
    const { issue_id } = await discussed();
    const refused = refusal(
      await write("issues_update", { issue_id, notes: "x", seen_journal_id: first.own }),
    );
    expect(refused.reason).toBe("journals_since");
    const quiet = await admin.issues.create({
      project_id: server.projectIdentifier,
      subject: `Seen journal quiet ${marker}`,
    });
    issues.push(quiet.id);
    const unknown = refusal(
      await write("issues_update", { issue_id: quiet.id, notes: "x", seen_journal_id: first.own }),
    );
    expect(unknown).toMatchObject({
      reason: "journal_unknown",
      newest_journal_id: null,
      journals: [],
    });
  });
});
