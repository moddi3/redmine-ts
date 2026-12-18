import { createRedmine, RedmineError } from "@redmine-ts/sdk";
import type { Access } from "@redmine-ts/sdk";
import { describe, expect, test } from "vite-plus/test";
import { z } from "zod";
import { createRedmineTools } from "../../src/index.ts";
import type { JsonObject } from "../../src/index.ts";
import { wholeText } from "../../src/text-range.ts";
import { applyIssueUpdate, createLookups } from "../../src/workflows.ts";

const KEY = "a1b2c3d4e5f6a7b8c9d0a1b2c3d4e5f6a7b8c9d0";

const IssuePut = z.object({
  issue: z.object({
    notes: z.string().optional(),
    status_id: z.int().optional(),
    description: z.string().optional(),
  }),
});

const Refusal = z.looseObject({ journals: z.array(z.looseObject({ id: z.int() })) });

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const ME = { id: 1, name: "Redmine Admin" };
const IVAN = { id: 2, name: "Ivan Petrov" };

interface Detail {
  property: string;
  name: string;
  old_value: string | null;
  new_value: string | null;
}

interface FakeJournal {
  id: number;
  user: { id: number; name: string };
  notes: string;
  created_on: string;
  private_notes: boolean;
  details: Array<Detail>;
}

const journal = (
  id: number,
  user: { id: number; name: string },
  notes: string,
  details: Array<Detail> = [],
): FakeJournal => ({
  id,
  user,
  notes,
  created_on: `2026-12-18T10:${String(id).padStart(2, "0")}:00Z`,
  private_notes: false,
  details,
});

interface Fake {
  journals?: Array<FakeJournal>;
  /** Journals another user adds just before the next write lands. */
  landing?: Array<FakeJournal>;
  access?: Access;
  maxResultBytes?: number;
}

function fake({ journals = [], landing = [], access, maxResultBytes }: Fake = {}) {
  const state = { journals: [...journals], description: "one", status: 1 };
  const sent: Array<string> = [];
  let nextId = 100;
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    sent.push(`${request.method} ${url.pathname}${url.search}`);
    if (url.pathname === "/issues/7.json" && request.method === "GET") {
      return json({
        issue: {
          id: 7,
          project: { id: 1, name: "Web" },
          tracker: { id: 1, name: "Bug" },
          status: { id: state.status, name: state.status === 1 ? "New" : "In Progress" },
          priority: { id: 2, name: "Normal" },
          author: ME,
          subject: "Login fails",
          description: state.description,
          custom_fields: [],
          journals: state.journals,
          attachments: [],
          allowed_statuses: [
            { id: 1, name: "New", is_closed: false },
            { id: 2, name: "In Progress", is_closed: false },
          ],
        },
      });
    }
    if (url.pathname === "/issues/7.json" && request.method === "PUT") {
      const { issue } = IssuePut.parse(await request.json());
      state.journals.push(...landing.splice(0));
      const details: Array<Detail> = [];
      if (issue.status_id !== undefined && issue.status_id !== state.status) {
        details.push({
          property: "attr",
          name: "status_id",
          old_value: String(state.status),
          new_value: String(issue.status_id),
        });
        state.status = issue.status_id;
      }
      if (issue.description !== undefined) {
        details.push({
          property: "attr",
          name: "description",
          old_value: state.description,
          new_value: issue.description,
        });
        state.description = issue.description;
      }
      state.journals.push(journal(nextId++, ME, issue.notes ?? "", details));
      return new Response(null, { status: 204 });
    }
    if (url.pathname === "/users/current.json") {
      return json({ user: { id: ME.id, login: "admin", firstname: "Redmine", lastname: "Admin" } });
    }
    if (url.pathname === "/issue_statuses.json") {
      return json({
        issue_statuses: [
          { id: 1, name: "New", is_closed: false },
          { id: 2, name: "In Progress", is_closed: false },
        ],
      });
    }
    if (url.pathname === "/projects/1/memberships.json") {
      return json({ memberships: [], total_count: 0, offset: 0, limit: 100 });
    }
    return json({}, 404);
  };
  const config = { baseUrl: "http://redmine.test", auth: { apiKey: KEY }, fetch, access };
  const { call } = createRedmineTools(
    config,
    maxResultBytes === undefined ? {} : { maxResultBytes },
  );
  const run = async (name: string, args: JsonObject) => {
    const result = await call(name, args);
    const [first, second] = result.content.map((block) =>
      block.type === "text" ? block.text : block.type,
    );
    return {
      isError: result.isError === true,
      text: result.isError ? first : undefined,
      data: result.isError
        ? z.looseObject({}).parse(JSON.parse(second ?? "null"))
        : (result.structuredContent ?? {}),
    };
  };
  const writes = () => sent.filter((line) => !line.startsWith("GET"));
  return { run, sent, writes, state, rm: createRedmine(config) };
}

const STALE = [
  journal(3, ME, "Looking into it"),
  journal(8, IVAN, "Already fixed in 2.4", [
    { property: "attr", name: "status_id", old_value: "1", new_value: "2" },
  ]),
];

describe("a write with a stale seen_journal_id", () => {
  test("issues_update refuses with unseen_journals and sends nothing", async () => {
    const redmine = fake({ journals: STALE });
    const result = await redmine.run("issues_update", {
      issue_id: 7,
      notes: "Closing",
      seen_journal_id: 3,
    });
    expect(redmine.writes()).toEqual([]);
    expect(result).toMatchInlineSnapshot(`
      {
        "data": {
          "issue_id": 7,
          "journals": [
            {
              "changes": [
                {
                  "field": "Status",
                  "from": "New",
                  "to": "In Progress",
                },
              ],
              "created_on": "2026-12-18T10:08:00Z",
              "id": 8,
              "note": 2,
              "notes": "Already fixed in 2.4",
              "private_notes": false,
              "user": "Ivan Petrov",
            },
          ],
          "kind": "unseen_journals",
          "newest_journal_id": 8,
          "reason": "journals_since",
          "seen_journal_id": 3,
        },
        "isError": true,
        "text": "Nothing was written to issue 7. It has 1 journal newer than 3. Read them, decide again, and pass seen_journal_id 8 to write.",
      }
    `);
  });

  test("an id that names no journal counts as stale", async () => {
    const redmine = fake({ journals: STALE });
    const result = await redmine.run("issues_update", {
      issue_id: 7,
      notes: "Closing",
      seen_journal_id: 9,
    });
    expect(redmine.writes()).toEqual([]);
    expect(result.text).toBe(
      "Nothing was written to issue 7. seen_journal_id 9 names no journal of this issue that this key can see, so it counts as stale. Read the journals with issue_context and pass the newest id you read, 8 now, as seen_journal_id.",
    );
    expect(result.data).toMatchObject({
      kind: "unseen_journals",
      reason: "journal_unknown",
      seen_journal_id: 9,
      newest_journal_id: 8,
      journals: [],
    });
  });

  test("marks the key's own journals", async () => {
    const redmine = fake({ journals: STALE });
    const { data } = await redmine.run("issues_update", {
      issue_id: 7,
      notes: "Closing",
      seen_journal_id: 0,
    });
    expect(data.journals).toMatchObject([
      { id: 3, user: "Redmine Admin", own: true },
      { id: 8, user: "Ivan Petrov" },
    ]);
    expect(data.journals).not.toMatchObject([{}, { own: true }]);
  });

  test("hides the key in the notes", async () => {
    const redmine = fake({ journals: [journal(4, IVAN, `Use ${KEY} to log in`)] });
    const result = await redmine.run("issues_update", {
      issue_id: 7,
      notes: "Closing",
      seen_journal_id: 0,
    });
    expect(JSON.stringify(result)).not.toContain(KEY);
    expect(result.data.journals).toMatchObject([
      { notes: "Use [hidden by @redmine-ts/toolkit] to log in" },
    ]);
  });

  test("keeps the journals within the result budget and says where the rest are", async () => {
    const long = Array.from({ length: 6 }, (_, at) => journal(10 + at, IVAN, "x".repeat(300)));
    const redmine = fake({ journals: long, maxResultBytes: 1000 });
    const result = await redmine.run("issues_update", {
      issue_id: 7,
      notes: "Closing",
      seen_journal_id: 0,
    });
    expect(redmine.writes()).toEqual([]);
    const shown = Refusal.parse(result.data).journals.map(({ id }) => id);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.length).toBeLessThan(6);
    expect(shown).toEqual(long.slice(0, shown.length).map(({ id }) => id));
    expect(result.data.journals_omitted).toBe(6 - shown.length);
    expect(result.text).toBe(
      `Nothing was written to issue 7. It has 6 journals newer than 0. journals lists ${shown.length}; issue_context with journals_after ${shown.at(-1)} returns the other ${6 - shown.length}. Read them, decide again, and pass seen_journal_id 15 to write.`,
    );
  });

  test("a note longer than the budget leaves every journal out", async () => {
    const redmine = fake({ journals: [journal(4, IVAN, "y".repeat(2000))], maxResultBytes: 1000 });
    const result = await redmine.run("issues_update", {
      issue_id: 7,
      notes: "Closing",
      seen_journal_id: 0,
    });
    expect(result.data).toMatchObject({ journals: [], journals_omitted: 1 });
    expect(result.text).toContain("issue_context with journals_after 0 returns the other 1.");
  });

  test("issues_apply_update refuses and sends nothing", async () => {
    const redmine = fake({ journals: STALE });
    const result = await redmine.run("issues_apply_update", {
      issue_id: 7,
      status: "In Progress",
      seen_journal_id: 3,
    });
    expect(redmine.writes()).toEqual([]);
    expect(result.data).toMatchObject({
      kind: "unseen_journals",
      reason: "journals_since",
      journals: [{ id: 8 }],
    });
  });

  test("issues_transition refuses and sends nothing", async () => {
    const redmine = fake({ journals: STALE });
    const result = await redmine.run("issues_transition", {
      issue_id: 7,
      status: 2,
      seen_journal_id: 3,
    });
    expect(redmine.writes()).toEqual([]);
    expect(result.data).toMatchObject({ kind: "unseen_journals", journals: [{ id: 8 }] });
  });

  test("text_edit of a description refuses on its own read and sends nothing", async () => {
    const redmine = fake({ journals: STALE });
    const uri = "redmine://issues/7/description";
    const result = await redmine.run("text_edit", {
      uri,
      hash: (await wholeText("one", uri)).hash,
      edits: [{ old: "one", new: "two" }],
      seen_journal_id: 3,
    });
    expect(redmine.writes()).toEqual([]);
    expect(redmine.sent[0]).toBe("GET /issues/7.json?include=journals");
    expect(result.data).toMatchObject({
      kind: "unseen_journals",
      reason: "journals_since",
      journals: [{ id: 8, user: "Ivan Petrov" }],
    });
  });

  test("applyIssueUpdate rejects with the SDK's conflict and sends nothing", async () => {
    const redmine = fake({ journals: STALE });
    const error = await applyIssueUpdate(redmine.rm, createLookups(redmine.rm)(), {
      issue_id: 7,
      status: "In Progress",
      seen_journal_id: 3,
    }).catch((error_: unknown) => error_);
    expect(redmine.writes()).toEqual([]);
    expect(RedmineError.is(error, "conflict") && error.data).toMatchObject({
      reason: "journals_since",
      newest_journal_id: 8,
    });
  });
});

describe("a write with a current seen_journal_id", () => {
  test("issues_update writes, reads no journals before, and gives the newest id", async () => {
    const redmine = fake({ journals: STALE });
    const result = await redmine.run("issues_update", {
      issue_id: 7,
      notes: "Closing",
      seen_journal_id: 8,
    });
    expect(result.data).toEqual({
      ok: true,
      journal: { id: 100, note: 3 },
      seen_journal_id: 100,
    });
    expect(redmine.sent.filter((line) => line.startsWith("/issues/7", 4))).toEqual([
      "GET /issues/7.json?include=journals",
      "PUT /issues/7.json",
      "GET /issues/7.json?include=journals",
    ]);
  });

  test("issues_update lists a journal that landed between the check and the write", async () => {
    const redmine = fake({ journals: STALE, landing: [journal(50, IVAN, "Wait")] });
    const result = await redmine.run("issues_update", {
      issue_id: 7,
      notes: "Closing",
      seen_journal_id: 8,
    });
    expect(result.data).toEqual({
      ok: true,
      journal: { id: 100, note: 4 },
      seen_journal_id: 100,
      unseen_after_write: [50],
    });
  });

  test("issues_update without notes tells its own journal from one that landed", async () => {
    const redmine = fake({ journals: STALE, landing: [journal(50, IVAN, "Wait")] });
    const result = await redmine.run("issues_update", {
      issue_id: 7,
      status_id: 2,
      seen_journal_id: 8,
    });
    expect(result.data).toEqual({ ok: true, seen_journal_id: 100, unseen_after_write: [50] });
  });

  test("issues_apply_update reports the gap", async () => {
    const redmine = fake({ journals: STALE, landing: [journal(50, IVAN, "Wait")] });
    const result = await redmine.run("issues_apply_update", {
      issue_id: 7,
      status: "In Progress",
      notes: "Taking it",
      seen_journal_id: 8,
    });
    expect(result.data).toMatchObject({
      ok: true,
      journal: { id: 100 },
      seen_journal_id: 100,
      unseen_after_write: [50],
    });
  });

  test("issues_transition reports the gap", async () => {
    const redmine = fake({ journals: STALE, landing: [journal(50, IVAN, "Wait")] });
    const result = await redmine.run("issues_transition", {
      issue_id: 7,
      status: 2,
      seen_journal_id: 8,
    });
    expect(result.data).toEqual({
      ok: true,
      status: { id: 2, name: "In Progress" },
      seen_journal_id: 100,
      unseen_after_write: [50],
    });
  });

  test("text_edit of a description writes and reports the gap", async () => {
    const redmine = fake({ journals: STALE, landing: [journal(50, IVAN, "Wait")] });
    const uri = "redmine://issues/7/description";
    const result = await redmine.run("text_edit", {
      uri,
      hash: (await wholeText("one", uri)).hash,
      edits: [{ old: "one", new: "two" }],
      seen_journal_id: 8,
    });
    expect(redmine.writes()).toEqual(["PUT /issues/7.json"]);
    expect(result.data).toMatchObject({
      journal: { id: 100 },
      seen_journal_id: 100,
      unseen_after_write: [50],
    });
  });
});

describe("seen_journal_id", () => {
  test("is refused on a text_edit that is not of a description", async () => {
    const redmine = fake({ journals: STALE });
    const result = await redmine.run("text_edit", {
      uri: "redmine://issues/7/journals/3/notes",
      hash: "abc",
      edits: [{ old: "Looking", new: "Looked" }],
      seen_journal_id: 8,
    });
    expect(redmine.sent).toEqual([]);
    expect(result.text).toBe(
      "Invalid input for text_edit: seen_journal_id is for an issue description. A journal's notes or a wiki page has no journals to check. Nothing was sent.",
    );
  });

  test("leaves issues_update as it was when absent", async () => {
    const redmine = fake({ journals: STALE });
    const result = await redmine.run("issues_update", { issue_id: 7, status_id: 2 });
    expect(result.data).toEqual({ ok: true });
    expect(redmine.sent).toEqual(["PUT /issues/7.json"]);
  });

  test.each([
    ["issues_update", { issue_id: 7, notes: "x", seen_journal_id: 3 }],
    ["issues_apply_update", { issue_id: 7, notes: "x", seen_journal_id: 3 }],
    ["issues_transition", { issue_id: 7, status: 2, seen_journal_id: 3 }],
    [
      "text_edit",
      {
        uri: "redmine://issues/7/description",
        hash: "abc",
        edits: [{ old: "one", new: "two" }],
        seen_journal_id: 3,
      },
    ],
  ])("%s in read-only is refused before any request", async (name, args) => {
    const redmine = fake({ journals: STALE, access: "read-only" });
    const result = await redmine.run(name, args);
    expect(redmine.sent).toEqual([]);
    expect(result.data).toMatchObject({ kind: "access_denied" });
  });
});
