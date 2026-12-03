// The server's own key, written by someone into a record, must not reach the agent in part where a
// tool cuts the text.

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { lastJson } from "../connect.ts";
import { callError, callOk, json, serve } from "./harness.ts";
import type { Route } from "./harness.ts";

/** Letters that no padding, date or name below contains four of in a row. */
const KEY = "QvKwZjXpYmRbHgTfLdCsWuGoPaEhJkNq";
const auth = { apiKey: KEY };
const HIDDEN = "[hidden by @redmine-ts/mcp]";

/** Each part of the key of four or more characters that `text` contains. */
function keyParts(text: string): string[] {
  const parts: string[] = [];
  for (let start = 0; start + 4 <= KEY.length; start++) {
    const part = KEY.slice(start, start + 4);
    if (text.includes(part)) parts.push(part);
  }
  return parts;
}

/** `length` characters of `fill`, with the key starting at `at`. */
const keyAt = (at: number, length: number, fill = "z") =>
  `${fill.repeat(at)}${KEY}${fill.repeat(Math.max(0, length - at - KEY.length))}`;

/** Every start that puts the key across `cut`. */
const across = (cut: number) =>
  Array.from({ length: KEY.length - 1 }, (_, n) => cut - KEY.length + 1 + n);

function journal(id: number, notes: string, details: unknown[] = []) {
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

function issue(fields: Record<string, unknown> = {}) {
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

function routes(fields: Record<string, unknown>): Record<string, Route> {
  return {
    "GET /issues/7.json": () => json({ issue: issue(fields) }),
    "GET /issues.json": () => json({ issues: [], total_count: 0, offset: 0, limit: 100 }),
  };
}

async function issueContext(fields: Record<string, unknown>, args: Record<string, unknown>) {
  // Room for a text cut at 4000 characters, but not for 6000.
  const { client } = await serve(routes(fields), { auth }, { maxResultBytes: 5_000 });
  return JSON.stringify(await callOk(client, "issue_context", { issue_id: 7, ...args }));
}

const descriptionEdit = (from: string, to: string) =>
  journal(1, "", [{ property: "attr", name: "description", old_value: from, new_value: to }]);

describe("the server's own key across a cut", () => {
  it.each(across(4_000))(
    "is hidden whole in a description clipped at 4000, key at %i",
    async (at) => {
      const sent = await issueContext({ description: keyAt(at, 6_000) }, { journals: 0 });
      expect(sent).toContain("[clipped:");
      expect(keyParts(sent)).toEqual([]);
    },
  );

  it.each(across(4_000))("is hidden whole in a note clipped at 4000, key at %i", async (at) => {
    const sent = await issueContext({ journals: [journal(1, keyAt(at, 6_000))] }, { journals: 1 });
    expect(sent).toContain("[clipped:");
    expect(keyParts(sent)).toEqual([]);
  });

  it.each(across(57))(
    "is hidden whole in a journal's diff stopped at 1000 characters, key at %i of the line it cuts",
    async (at) => {
      // Forty removed lines of 100 characters: the diff stops after 57 characters of line 09.
      const lines = Array.from(
        { length: 40 },
        (_, n) => `${String(n).padStart(2, "0")}${"z".repeat(98)}`,
      );
      lines[9] = `09${keyAt(at - 2, 98)}`;
      const sent = await issueContext(
        { journals: [descriptionEdit(lines.join("\n"), "")] },
        { journals: 1 },
      );
      expect(sent).toContain("[clipped:");
      expect(keyParts(sent)).toEqual([]);
    },
  );

  it.each(across(57))(
    "is hidden whole in a custom field's diff stopped at 1000 characters, key at %i of the line it cuts",
    async (at) => {
      const lines = Array.from(
        { length: 40 },
        (_, n) => `${String(n).padStart(2, "0")}${"z".repeat(98)}`,
      );
      lines[9] = `09${keyAt(at - 2, 98)}`;
      const sent = await issueContext(
        {
          custom_fields: [{ id: 5, name: "Steps", value: "" }],
          journals: [
            journal(1, "", [
              { property: "cf", name: "5", old_value: lines.join("\n"), new_value: "" },
            ]),
          ],
        },
        { journals: 1 },
      );
      expect(sent).toContain('"field":"Steps"');
      expect(sent).toContain("[clipped:");
      expect(keyParts(sent)).toEqual([]);
    },
  );

  it.each(across(300))(
    "is hidden whole in the excerpt of a long line, cut 40 characters before its change, key at %i",
    async (at) => {
      // The change is at 340, so the excerpt starts at 300.
      const old = keyAt(at, 700, "y");
      const edited = `${old.slice(0, 340)}CHANGED${old.slice(340)}`;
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

  it.each(across(4_000))("is hidden whole in the issue resource, key at %i", async (at) => {
    const { client } = await serve(routes({ description: keyAt(at, 6_000) }), { auth });
    const read = await client.readResource({ uri: "redmine://issues/7" });
    const text = JSON.stringify(read);
    expect(text).toContain("[clipped:");
    expect(keyParts(text)).toEqual([]);
  });

  it.each(across(4_000))(
    "is hidden whole in a note in the issue resource, key at %i",
    async (at) => {
      const { client } = await serve(routes({ journals: [journal(1, keyAt(at, 6_000))] }), {
        auth,
      });
      const text = JSON.stringify(await client.readResource({ uri: "redmine://issues/7" }));
      expect(text).toContain("[clipped:");
      expect(keyParts(text)).toEqual([]);
    },
  );

  // At a budget of 1000 bytes, response_text holds the first 562 characters of the JSON, which are
  // {"text": and the first 553 of the text.
  it.each(across(553))(
    "is hidden whole in the start of a raw_request response over the budget, key at %i",
    async (at) => {
      const { client } = await serve(
        { "GET /custom.json": () => json({ text: keyAt(at, 4_000) }) },
        { auth },
        { maxResultBytes: 1_000 },
      );
      const result = await callOk(client, "raw_request", { method: "GET", path: "custom.json" });
      expect(result.structuredContent).toMatchObject({ truncated: true });
      expect(keyParts(JSON.stringify(result))).toEqual([]);
    },
  );

  it.each(across(2_048 - '{"error":"'.length))(
    "is hidden whole in an error body that the client cuts at 2 KiB, key at %i",
    async (at) => {
      const { client } = await serve(
        { "GET /custom.json": () => json({ error: keyAt(at, 3_000) }, 400) },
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
const attachmentRoutes: Record<string, Route> = {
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
      const saved = await callOk(client, "attachments_save", { attachment_id: 30 });
      const { path } = saved.structuredContent as { path: string };
      expect(new Uint8Array(readFileSync(path))).toEqual(file);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it("returns the text with the key hidden from attachments_download", async () => {
    const { client } = await serve(attachmentRoutes, { auth });
    const result = await callOk(client, "attachments_download", { attachment_id: 30 });
    expect(result.structuredContent).toMatchObject({ content: "text" });
    expect((result.structuredContent as { text: string }).text).toContain(`key ${HIDDEN}`);
    expect(keyParts(JSON.stringify(result))).toEqual([]);
  });
});

describe("the server's own key across the 2 KiB the client keeps of a failure", () => {
  it.each(across(2_048))("is hidden whole in an HTML error page, key at %i", async (at) => {
    const { client } = await serve(
      {
        "GET /custom.json": () =>
          new Response(keyAt(at, 3_000), { status: 500, headers: { "content-type": "text/html" } }),
      },
      { auth },
    );
    const result = await callError(client, "raw_request", { method: "GET", path: "custom.json" });
    expect(lastJson(result)).toMatchObject({ kind: "http", status: 500 });
    expect(keyParts(JSON.stringify(result))).toEqual([]);
  });

  it.each(
    across(2_048).flatMap((at) => [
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
            new Response(keyAt(at, 3_000), {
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
