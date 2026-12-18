import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { lastJson } from "../connect.ts";
import type { JsonObject, ToolArgs } from "../connect.ts";
import { callError, callOk, json, serve } from "./harness.ts";
import type { Routes } from "./harness.ts";

const KEY = "QvKwZjXpYmRbHgTfLdCsWuGoPaEhJkNq";
const auth = { apiKey: KEY };
const HIDDEN = "[hidden by @redmine-ts/toolkit]";

function keyParts(text: string): Array<string> {
  const parts: Array<string> = [];
  for (let start = 0; start + 4 <= KEY.length; start++) {
    const part = KEY.slice(start, start + 4);
    if (text.includes(part)) {
      parts.push(part);
    }
  }
  return parts;
}

const keyAt = (at: number, length: number, fill = "z") =>
  `${fill.repeat(at)}${KEY}${fill.repeat(Math.max(0, length - at - KEY.length))}`;

const across = (cut: number) =>
  Array.from({ length: KEY.length - 1 }, (_, n) => cut - KEY.length + 1 + n);

function journal(id: number, notes: string, details: Array<JsonObject> = []) {
  return {
    id,
    user: { id: 1, name: "Redmine Admin" },
    notes,
    created_on: "2026-10-01T10:00:00Z",
    updated_on: "2026-10-01T10:00:00Z",
    private_notes: false,
    details,
  };
}

function issue(fields: JsonObject = {}) {
  return {
    id: 7,
    project: { id: 1, name: "Web" },
    tracker: { id: 1, name: "Bug" },
    status: { id: 2, name: "Open", is_closed: false },
    priority: { id: 2, name: "Normal" },
    author: { id: 1, name: "Redmine Admin" },
    subject: "Login fails",
    description: "",
    created_on: "2026-10-01T10:00:00Z",
    updated_on: "2026-10-02T10:00:00Z",
    journals: [],
    allowed_statuses: [],
    ...fields,
  };
}

function routes(fields: JsonObject): Routes {
  return {
    "GET /issues/7.json": () => json({ issue: issue(fields) }),
    "GET /issues.json": () => json({ issues: [], total_count: 0, offset: 0, limit: 100 }),
  };
}

const BUDGET = 5000;
const DEFAULT_BUDGET = 32_000;
/** The characters of an overview: an eighth of the budget as JSON, its two quotes included. */
const overviewAt = (budget: number) => budget / 8 - 2;
const OVERVIEW = overviewAt(BUDGET);
const RESOURCE_OVERVIEW = overviewAt(DEFAULT_BUDGET);
const PAST_OVERVIEW = RESOURCE_OVERVIEW + 2000;

async function issueContext(fields: JsonObject, args: ToolArgs) {
  const { client } = await serve(routes(fields), { auth }, { maxResultBytes: BUDGET });
  return JSON.stringify(await callOk(client, "issue_context", { issue_id: 7, ...args }));
}

const descriptionEdit = (from: string, to: string) =>
  journal(1, "", [{ property: "attr", name: "description", old_value: from, new_value: to }]);

const REMOVED_LINES = 40;
const LINE_LENGTH = 100;
const NUMBER_WIDTH = 2;
const LINE_CUT_BY_CHANGE_CAP = 9;
const CHANGE_CAP_CUTS_THAT_LINE_AT = 57;

function removedLinesWithKey(at: number): string {
  const numbered = (n: number, rest: string) => `${String(n).padStart(NUMBER_WIDTH, "0")}${rest}`;
  const lines = Array.from({ length: REMOVED_LINES }, (_, n) =>
    numbered(n, "z".repeat(LINE_LENGTH - NUMBER_WIDTH)),
  );
  lines[LINE_CUT_BY_CHANGE_CAP] = numbered(
    LINE_CUT_BY_CHANGE_CAP,
    keyAt(at - NUMBER_WIDTH, LINE_LENGTH - NUMBER_WIDTH),
  );
  return lines.join("\n");
}

const CHANGE_AT = 340;
const EXCERPT_LEAD = 40;
const RAW_RESPONSE_KEPT = 302;

describe("the server's own key across a cut", () => {
  it.each(across(OVERVIEW))(
    "is hidden whole in a description cut to its overview, key at %i",
    async (at) => {
      const sent = await issueContext({ description: keyAt(at, PAST_OVERVIEW) }, { journals: 0 });
      expect(sent).toContain('"description_range"');
      expect(keyParts(sent)).toEqual([]);
    },
  );

  it.each(across(OVERVIEW))(
    "is hidden whole in a note cut to its overview, key at %i",
    async (at) => {
      const sent = await issueContext(
        { journals: [journal(1, keyAt(at, PAST_OVERVIEW))] },
        { journals: 1 },
      );
      expect(sent).toContain('"notes_range"');
      expect(keyParts(sent)).toEqual([]);
    },
  );

  it.each(across(CHANGE_CAP_CUTS_THAT_LINE_AT))(
    "is hidden whole in a journal's diff stopped at 1000 characters, key at %i of the line it cuts",
    async (at) => {
      const sent = await issueContext(
        { journals: [descriptionEdit(removedLinesWithKey(at), "")] },
        { journals: 1 },
      );
      expect(sent).toContain('"journal_uri"');
      expect(keyParts(sent)).toEqual([]);
    },
  );

  it.each(across(CHANGE_CAP_CUTS_THAT_LINE_AT))(
    "is hidden whole in a custom field's diff stopped at 1000 characters, key at %i of the line it cuts",
    async (at) => {
      const sent = await issueContext(
        {
          custom_fields: [{ id: 5, name: "Steps", value: "" }],
          journals: [
            journal(1, "", [
              { property: "cf", name: "5", old_value: removedLinesWithKey(at), new_value: "" },
            ]),
          ],
        },
        { journals: 1 },
      );
      expect(sent).toContain('"field":"Steps"');
      expect(sent).toContain('"journal_uri"');
      expect(keyParts(sent)).toEqual([]);
    },
  );

  it.each(across(CHANGE_AT - EXCERPT_LEAD))(
    "is hidden whole in the excerpt of a long line, cut 40 characters before its change, key at %i",
    async (at) => {
      const old = keyAt(at, 700, "y");
      const edited = `${old.slice(0, CHANGE_AT)}CHANGED${old.slice(CHANGE_AT)}`;
      const sent = await issueContext(
        { journals: [descriptionEdit(old, edited)] },
        { journals: 1 },
      );
      expect(sent).toContain("…");
      expect(keyParts(sent)).toEqual([]);
    },
  );

  it.each(across(350))(
    "is hidden whole in a description on one line past 350 characters, which shows as a diff, key at %i",
    async (at) => {
      const sent = await issueContext(
        { journals: [descriptionEdit("Login fails", keyAt(at, 360, "y"))] },
        { journals: 1 },
      );
      expect(sent).toContain('"diff"');
      expect(keyParts(sent)).toEqual([]);
    },
  );

  it.each(across(RESOURCE_OVERVIEW))(
    "is hidden whole in the issue resource, key at %i",
    async (at) => {
      const { client } = await serve(routes({ description: keyAt(at, PAST_OVERVIEW) }), { auth });
      const read = await client.readResource({ uri: "redmine://issues/7" });
      const text = JSON.stringify(read);
      expect(text).toContain(`[shown ${RESOURCE_OVERVIEW} of`);
      expect(keyParts(text)).toEqual([]);
    },
  );

  it.each(across(RESOURCE_OVERVIEW))(
    "is hidden whole in a note in the issue resource, key at %i",
    async (at) => {
      const { client } = await serve(routes({ journals: [journal(1, keyAt(at, PAST_OVERVIEW))] }), {
        auth,
      });
      const text = JSON.stringify(await client.readResource({ uri: "redmine://issues/7" }));
      expect(text).toContain(`[shown ${RESOURCE_OVERVIEW} of`);
      expect(keyParts(text)).toEqual([]);
    },
  );

  it.each(across(RAW_RESPONSE_KEPT - '{"text":"'.length))(
    "is hidden whole in the start of a raw_request response over the budget, key at %i",
    async (at) => {
      const { client } = await serve(
        { "GET /custom.json": () => json({ text: keyAt(at, 4000) }) },
        { auth },
        { maxResultBytes: 1000 },
      );
      const result = await callOk(client, "raw_request", { method: "GET", path: "custom.json" });
      expect(result.structuredContent).toMatchObject({
        response_range: { offset: 0, next_offset: RAW_RESPONSE_KEPT },
      });
      expect(keyParts(JSON.stringify(result))).toEqual([]);
    },
  );

  it.each(across(2048 - '{"error":"'.length))(
    "is hidden whole in an error body that the client cuts at 2 KiB, key at %i",
    async (at) => {
      const { client } = await serve(
        { "GET /custom.json": () => json({ error: keyAt(at, 3000) }, 400) },
        { auth },
      );
      const result = await callError(client, "raw_request", { method: "GET", path: "custom.json" });
      expect(lastJson(result)).toMatchObject({ kind: "http", status: 400 });
      expect(keyParts(JSON.stringify(result))).toEqual([]);
    },
  );

  it("leaves the placeholder where the key was in the whole text", async () => {
    const sent = await issueContext({ description: `Pasted ${KEY} by mistake` }, { journals: 0 });
    expect(sent).toContain(`Pasted ${HIDDEN} by mistake`);
  });
});

const file = new TextEncoder().encode(
  JSON.stringify({ api_key: KEY, note: `key ${KEY}` }, null, 2),
);
const attachmentRoutes: Routes = {
  "GET /attachments/30.json": () =>
    json({
      attachment: {
        id: 30,
        filename: "settings.json",
        filesize: file.length,
        content_type: "application/json",
        description: null,
        content_url: "http://redmine.test/attachments/download/30/settings.json",
        author: { id: 1, name: "Redmine Admin" },
        created_on: "2026-10-01T10:00:00Z",
      },
    }),
  "GET /attachments/download/30/settings.json": () =>
    new Response(file, { headers: { "content-type": "application/json" } }),
};

describe("an attachment that holds the server's own key", () => {
  it("is saved byte for byte by attachments_save", async () => {
    const dir = mkdtempSync(join(tmpdir(), "redmine-mcp-key-"));
    try {
      const { client } = await serve(attachmentRoutes, { auth }, { filesDir: dir });
      const saved = await callOk<{ path: string }>(client, "attachments_save", {
        attachment_id: 30,
      });
      const { path } = saved.structuredContent;
      expect(new Uint8Array(readFileSync(path))).toEqual(file);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it("returns the text with the key hidden from attachments_download", async () => {
    const { client } = await serve(attachmentRoutes, { auth });
    const result = await callOk<{ text: string }>(client, "attachments_download", {
      attachment_id: 30,
    });
    expect(result.structuredContent).toMatchObject({ content: "text" });
    expect(result.structuredContent.text).toContain(`key ${HIDDEN}`);
    expect(keyParts(JSON.stringify(result))).toEqual([]);
  });
});

const LONG_LOG = 60_000;

function logRoutes(text: string): Routes {
  const bytes = new TextEncoder().encode(text);
  return {
    "GET /attachments/40.json": () =>
      json({
        attachment: {
          id: 40,
          filename: "server.log",
          filesize: bytes.length,
          content_type: "text/plain",
          description: null,
          content_url: "http://redmine.test/attachments/download/40/server.log",
          author: { id: 1, name: "Redmine Admin" },
          created_on: "2026-10-01T10:00:00Z",
        },
      }),
    "GET /attachments/download/40/server.log": () => new Response(bytes),
  };
}

interface Ranged {
  text: string;
  text_range?: { next_offset: number | null; uri: string; hash: string };
  range?: { next_offset: number | null; uri: string; hash: string };
}

async function firstCut(): Promise<number> {
  const { client } = await serve(logRoutes("z".repeat(LONG_LOG)), { auth });
  const first = await callOk<Ranged>(client, "attachments_download", { attachment_id: 40 });
  return first.structuredContent.text_range!.next_offset!;
}

describe("the server's own key across the ranges of a text attachment", () => {
  it("is hidden whole in every range from attachments_download and text_read, key at each place across the first cut", async () => {
    const cut = await firstCut();
    for (const at of across(cut)) {
      const { client } = await serve(logRoutes(keyAt(at, LONG_LOG)), { auth });
      const first = await callOk<Ranged>(client, "attachments_download", { attachment_id: 40 });
      expect(keyParts(JSON.stringify(first)), `key at ${at}`).toEqual([]);
      let range = first.structuredContent.text_range!;
      const parts = [first.structuredContent.text];
      while (range.next_offset !== null) {
        const read = await callOk<Ranged>(client, "text_read", {
          uri: range.uri,
          offset: range.next_offset,
          hash: range.hash,
        });
        expect(keyParts(JSON.stringify(read)), `key at ${at}`).toEqual([]);
        parts.push(read.structuredContent.text);
        range = read.structuredContent.range!;
      }
      expect(parts.join("")).toBe(keyAt(at, LONG_LOG).replace(KEY, HIDDEN));
    }
  });

  it("is hidden in a resource read of the attachment", async () => {
    const { client } = await serve(logRoutes(keyAt(10, 100)), { auth });
    const { contents } = await client.readResource({ uri: "redmine://attachments/40" });
    expect(keyParts(JSON.stringify(contents))).toEqual([]);
    expect(JSON.stringify(contents)).toContain(HIDDEN);
  });
});

describe("the server's own key across the 2 KiB the client keeps of a failure", () => {
  it.each(across(2048))("is hidden whole in an HTML error page, key at %i", async (at) => {
    const { client } = await serve(
      {
        "GET /custom.json": () =>
          new Response(keyAt(at, 3000), { status: 500, headers: { "content-type": "text/html" } }),
      },
      { auth },
    );
    const result = await callError(client, "raw_request", { method: "GET", path: "custom.json" });
    expect(lastJson(result)).toMatchObject({ kind: "http", status: 500 });
    expect(keyParts(JSON.stringify(result))).toEqual([]);
  });

  it.each(
    across(2048).flatMap((at) => [
      ["attachments_download", at],
      ["attachments_save", at],
    ]),
  )("is hidden whole when %s fails, key at %i", async (tool, at) => {
    const dir = mkdtempSync(join(tmpdir(), "redmine-mcp-key-"));
    try {
      const { client } = await serve(
        {
          ...attachmentRoutes,
          "GET /attachments/download/30/settings.json": () =>
            new Response(keyAt(at, 3000), {
              status: 500,
              headers: { "content-type": "text/plain" },
            }),
        },
        { auth },
        { filesDir: dir },
      );
      const result = await callError(client, tool, { attachment_id: 30 });
      expect(lastJson(result)).toMatchObject({ kind: "http", status: 500 });
      expect(keyParts(JSON.stringify(result))).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});
