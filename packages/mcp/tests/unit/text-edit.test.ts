import type { Client } from "@modelcontextprotocol/client";
import type { Access } from "@redmine-ts/sdk";
import { describe, expect, it } from "vite-plus/test";
import { z } from "zod";
import { texts } from "../connect.ts";
import type { ToolArgs } from "../connect.ts";
import { callError, callOk, hashOf, json, serve, writes } from "./harness.ts";
import type { Routes, Seen } from "./harness.ts";

const IssuePut = z.object({
  issue: z.object({ description: z.string(), notes: z.string().optional() }),
});
const JournalPut = z.object({ journal: z.object({ notes: z.string() }) });
const WikiPut = z.object({ wiki_page: z.object({ text: z.string(), version: z.int() }) });
const Refusal = z.looseObject({});

const KEY = "a3f9c2e1b7d4058f6e2a9c1b3d5f7e9a0c2e4f61";
const HIDDEN = "[hidden by @redmine-ts/toolkit]";

/** The lines Redmine's Textile formatter reads: `gsub("\r\n", "\n")`, then `tr("\r", "\n")`. */
const textileLines = (text: string): Array<string> =>
  text.replaceAll("\r\n", "\n").replaceAll("\r", "\n").split("\n");

/** Redmine stores a description with CRLF line breaks. */
const crlf = (text: string): string => text.replaceAll(/\r\n|\n|\r/g, "\r\n");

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
  updated_on: string;
  private_notes: boolean;
  details: Array<Detail>;
}

interface State {
  description: string;
  journals: Array<FakeJournal>;
  wiki: { text: string; version: number };
  /** Runs when a description PUT arrives, before it is applied, as another save would. */
  beforePut?: (state: State) => void;
}

function journal(id: number, notes: string, details: Array<Detail> = []): FakeJournal {
  return {
    id,
    user: { id: 1, name: "Redmine Admin" },
    notes,
    created_on: "2026-12-18T10:00:00Z",
    updated_on: "2026-12-18T10:00:00Z",
    private_notes: false,
    details,
  };
}

function fake(state: State): Routes {
  const issue = () => ({
    id: 7,
    project: { id: 1, name: "Web" },
    tracker: { id: 1, name: "Bug" },
    status: { id: 1, name: "New", is_closed: false },
    priority: { id: 2, name: "Normal" },
    author: { id: 1, name: "Redmine Admin" },
    subject: "Edit me",
    description: state.description,
    start_date: null,
    due_date: null,
    done_ratio: 0,
    is_private: false,
    estimated_hours: null,
    total_estimated_hours: null,
    created_on: "2026-12-18T09:00:00Z",
    updated_on: "2026-12-18T09:00:00Z",
    closed_on: null,
    journals: state.journals,
  });
  const page = (version: number) => ({
    title: "Install",
    text: state.wiki.text,
    version,
    author: { id: 1, name: "Redmine Admin" },
    comments: null,
    created_on: "2026-12-18T09:00:00Z",
    updated_on: "2026-12-18T09:00:00Z",
  });
  return {
    "GET /issues/7.json": () => json({ issue: issue() }),
    "PUT /issues/7.json": ({ body }: Seen) => {
      state.beforePut?.(state);
      const sent = IssuePut.parse(body).issue;
      const description = crlf(sent.description);
      const id = Math.max(0, ...state.journals.map((entry) => entry.id)) + 1;
      state.journals.push(
        journal(id, sent.notes ?? "", [
          {
            property: "attr",
            name: "description",
            old_value: state.description,
            new_value: description,
          },
        ]),
      );
      state.description = description;
      return new Response(null, { status: 204 });
    },
    "PUT /journals/81.json": ({ body }: Seen) => {
      const entry = state.journals.find((candidate) => candidate.id === 81);
      entry!.notes = JournalPut.parse(body).journal.notes;
      return new Response(null, { status: 204 });
    },
    "GET /users/current.json": () =>
      json({ user: { id: 1, login: "admin", firstname: "Redmine", lastname: "Admin" } }),
    "GET /projects/web/wiki/Install.json": () => json({ wiki_page: page(state.wiki.version) }),
    "GET /projects/web/wiki/Install/2.json": () => json({ wiki_page: page(2) }),
    "GET /projects/web/wiki/Install/3.json": () => json({ wiki_page: page(3) }),
    "PUT /projects/web/wiki/Install.json": ({ body }: Seen) => {
      const sent = WikiPut.parse(body).wiki_page;
      if (sent.version !== state.wiki.version) {
        return new Response(null, { status: 409 });
      }
      state.wiki = { text: sent.text, version: state.wiki.version + 1 };
      return new Response(null, { status: 204 });
    },
  };
}

const STEPS = "Steps:\n1. Open the page\n2. Click Save\n3. See the error";

function stateWith(fields: Partial<State> = {}): State {
  return {
    description: STEPS,
    journals: [journal(81, "First reply\nwith two lines")],
    wiki: { text: "Install\nRun the installer", version: 3 },
    ...fields,
  };
}

const DESCRIPTION = "redmine://issues/7/description";
const NOTES = "redmine://issues/7/journals/81/notes";
const WIKI = "redmine://projects/web/wiki/Install";

interface Edited {
  uri: string;
  hash: string;
  total_length: number;
  diff: string;
  journal?: { id: number; note: number };
  journal_uri?: string;
  version?: number;
  overwrote?: { diff: string };
}

async function setUp(
  state: State,
  access: Access = "full",
): Promise<{ client: Client; seen: Array<Seen>; state: State }> {
  const { client, seen } = await serve(fake(state), { auth: { apiKey: KEY }, access });
  return { client, seen, state };
}

async function refusal(client: Client, args: ToolArgs) {
  const result = await callError(client, "text_edit", args);
  const [message, data] = texts(result);
  return { message, data: Refusal.parse(JSON.parse(data ?? "{}")) };
}

describe("text_edit on a description", () => {
  it("replaces old with new, writes the whole text once, and returns the diff, the new hash and the journal", async () => {
    const state = stateWith();
    const { client, seen } = await setUp(state);
    const before = state.description;
    const { structuredContent: result } = await callOk<Edited>(client, "text_edit", {
      uri: DESCRIPTION,
      hash: hashOf(before),
      edits: [{ old: "2. Click Save", new: "2. Click Save twice" }],
    });
    const after = crlf(before.replace("2. Click Save", "2. Click Save twice"));
    expect(state.description).toBe(after);
    expect(result).toEqual({
      uri: DESCRIPTION,
      hash: hashOf(after),
      total_length: after.length,
      diff: "@@ line 2 @@\n  1. Open the page\n- 2. Click Save\n+ 2. Click Save twice\n  3. See the error",
      journal: { id: 82, note: 2 },
    });
    expect(writes(seen)).toEqual(["PUT /issues/7.json"]);
    expect(seen.find((entry) => entry.method === "PUT")?.body).toEqual({
      issue: { description: after },
    });
  });

  it("sends comment as the notes of the journal in the same write", async () => {
    const state = stateWith();
    const { client, seen } = await setUp(state);
    const { structuredContent: result } = await callOk<Edited>(client, "text_edit", {
      uri: DESCRIPTION,
      hash: hashOf(state.description),
      edits: [{ old: "error", new: "warning" }],
      comment: "Renamed the symptom",
    });
    expect(seen.find((entry) => entry.method === "PUT")?.body).toMatchObject({
      issue: { notes: "Renamed the symptom" },
    });
    expect(result.journal).toEqual({ id: 82, note: 2 });
    expect(state.journals.at(-1)?.notes).toBe("Renamed the symptom");
  });

  it.each([
    {
      name: "matches LF against a CRLF text and writes CRLF back",
      description: "one\r\ntwo\r\nthree",
      edits: [{ old: "two\nthree", new: "2\n3\n4" }],
      written: "one\r\n2\r\n3\r\n4",
    },
    {
      name: "applies the edits in order, each to the text the one before it left",
      description: "alpha beta",
      edits: [
        { old: "alpha", new: "gamma" },
        { old: "gamma beta", new: "delta" },
      ],
      written: "delta",
    },
    {
      name: "replaces every occurrence when count matches, such as to rename a term",
      description: "foo\nbar foo\nfoo baz",
      edits: [{ old: "foo", new: "qux", count: 3 }],
      written: "qux\r\nbar qux\r\nqux baz",
    },
  ])("$name", async ({ description, edits, written }) => {
    const state = stateWith({ description });
    const { client } = await setUp(state);
    const { structuredContent: result } = await callOk<Edited>(client, "text_edit", {
      uri: DESCRIPTION,
      hash: hashOf(description),
      edits,
    });
    expect(state.description).toBe(written);
    expect(result.hash).toBe(hashOf(written));
  });

  it("returns the next hash, so a second edit needs no read", async () => {
    const state = stateWith();
    const { client } = await setUp(state);
    const first = await callOk<Edited>(client, "text_edit", {
      uri: DESCRIPTION,
      hash: hashOf(state.description),
      edits: [{ old: "Open", new: "Load" }],
    });
    const second = await callOk<Edited>(client, "text_edit", {
      uri: DESCRIPTION,
      hash: first.structuredContent.hash,
      edits: [{ old: "Load", new: "Reload" }],
    });
    expect(second.structuredContent.hash).toBe(hashOf(state.description));
    expect(state.description).toContain("1. Reload the page");
  });

  it("reports the change another save made between its read and its write, and keeps its own", async () => {
    const state = stateWith({ description: "a\nb\nc" });
    state.beforePut = (current) => {
      current.description = "a\nb\nc\nd from someone else";
      current.beforePut = undefined;
    };
    const { client } = await setUp(state);
    const { structuredContent: result } = await callOk<Edited>(client, "text_edit", {
      uri: DESCRIPTION,
      hash: hashOf("a\nb\nc"),
      edits: [{ old: "b", new: "B" }],
    });
    expect(state.description).toBe("a\r\nB\r\nc");
    expect(result.overwrote).toEqual({ diff: "@@ line 3 @@\n  c\n+ d from someone else" });
    expect(result.journal).toEqual({ id: 82, note: 2 });
  });

  it("returns the hash of the description as Redmine stores it when reading the journal back fails", async () => {
    const state = stateWith({ description: "one" });
    const { client } = await serve(
      {
        ...fake(state),
        "GET /users/current.json": () => json({ errors: ["Internal error"] }, 500),
      },
      { auth: { apiKey: KEY } },
    );
    const { structuredContent: result } = await callOk<Edited>(client, "text_edit", {
      uri: DESCRIPTION,
      hash: hashOf("one"),
      edits: [{ old: "one", new: "one\ntwo" }],
    });
    expect(state.description).toBe("one\r\ntwo");
    expect(result.journal).toBeUndefined();
    expect(result.hash).toBe(hashOf(state.description));
  });

  it("adds journal_uri when the diff leaves anything out", async () => {
    const lines = Array.from({ length: 60 }, (_, n) => `Line ${n}: ${"x".repeat(40)}`);
    const state = stateWith({ description: lines.join("\n") });
    const { client } = await setUp(state);
    const { structuredContent: result } = await callOk<Edited>(client, "text_edit", {
      uri: DESCRIPTION,
      hash: hashOf(state.description),
      edits: [{ old: "x", new: "y", count: 60 * 40 }],
    });
    expect(result.journal_uri).toBe("redmine://issues/7/journals/82");
    expect(result.diff.length).toBeLessThanOrEqual(1000);
  });
});

describe("text_edit refusals", () => {
  it("refuses an edit whose old is missing, names it, shows the closest lines, and writes nothing", async () => {
    const state = stateWith();
    const { client, seen } = await setUp(state);
    const { message, data } = await refusal(client, {
      uri: DESCRIPTION,
      hash: hashOf(state.description),
      edits: [
        { old: "1. Open the page", new: "1. Open the form" },
        { old: "2. Click Sav", new: "x" },
        { old: "3. See the eror", new: "3. See no error" },
      ],
    });
    expect(data).toEqual({
      kind: "edit_not_found",
      edit: 2,
      detail: message,
      closest: "@@ line 4 @@\n  3. See the error",
    });
    expect(message).toBe(
      "edits[2].old does not occur in the text that the edits before it left. closest shows the lines most like it. Nothing was changed.",
    );
    expect(writes(seen)).toEqual([]);
  });

  const counted = ["a", "x", "x", "b", "x", "x", "x"].join("\n");

  it.each([
    {
      name: "an old that occurs twice, with the line of each match",
      description: "save\nthen\nsave",
      edit: { old: "save", new: "store" },
      expected: {
        kind: "edit_ambiguous",
        edit: 0,
        detail:
          "edits[0].old occurs 2 times, at lines 1, 3. Add surrounding text so that it occurs once, or pass count: 2 to replace each. Nothing was changed.",
        lines: [1, 3],
      },
    },
    {
      name: "a count below the matches, with the line of every match",
      description: counted,
      edit: { old: "x", new: "y", count: 3 },
      expected: {
        kind: "edit_count_mismatch",
        edit: 0,
        detail:
          "edits[0].old occurs 5 times, at lines 2, 3, 5, 6, 7; count is 3. Nothing was changed.",
        lines: [2, 3, 5, 6, 7],
      },
    },
    {
      name: "a count above the matches",
      description: counted,
      edit: { old: "a", new: "z", count: 2 },
      expected: { kind: "edit_count_mismatch", edit: 0, lines: [1] },
    },
    {
      name: "a missing old with edit_not_found for any count",
      description: STEPS,
      edit: { old: "nowhere", new: "z", count: 4 },
      expected: { kind: "edit_not_found", edit: 0 },
    },
    {
      name: "edits that leave the text as it was",
      description: STEPS,
      edit: { old: "Open", new: "Open" },
      expected: { kind: "invalid_input" },
    },
  ])("refuses $name, and writes nothing", async ({ description, edit, expected }) => {
    const { client, seen } = await setUp(stateWith({ description }));
    const { data } = await refusal(client, {
      uri: DESCRIPTION,
      hash: hashOf(description),
      edits: [edit],
    });
    expect(data).toMatchObject(expected);
    expect(writes(seen)).toEqual([]);
  });

  it("refuses a stale hash with text_changed and the current hash, and writes nothing", async () => {
    const state = stateWith();
    const { client, seen } = await setUp(state);
    const { message, data } = await refusal(client, {
      uri: DESCRIPTION,
      hash: "000000000000",
      edits: [{ old: "Open", new: "Load" }],
    });
    expect(data).toEqual({
      kind: "text_changed",
      uri: DESCRIPTION,
      hash: hashOf(state.description),
    });
    expect(message).toContain("Nothing was written.");
    expect(writes(seen)).toEqual([]);
  });

  it.each([
    { name: "an empty old", uri: DESCRIPTION, edit: { old: "", new: "x" }, says: "edits/0/old" },
    ...["redmine://issues/7/journals/81", "redmine://attachments/5", "redmine://issues/7"].map(
      (uri) => ({
        name: uri,
        uri,
        edit: { old: "a", new: "b" },
        says: `uri ${uri} is not editable`,
      }),
    ),
    {
      name: "comment on a journal's notes",
      uri: NOTES,
      edit: { old: "First", new: "Second" },
      comment: "why",
      says: "comment is for a description or a wiki page",
    },
    {
      name: "the placeholder in old",
      uri: DESCRIPTION,
      edit: { old: `api_key: ${HIDDEN}`, new: "api_key: none" },
      says: `edits[0] holds ${HIDDEN}`,
    },
    {
      name: "the placeholder in new",
      uri: DESCRIPTION,
      edit: { old: "port: 80", new: `port: ${HIDDEN}` },
      says: `edits[0] holds ${HIDDEN}`,
    },
  ])("refuses $name before it reads anything", async ({ uri, edit, comment, says }) => {
    const { client, seen } = await setUp(stateWith());
    const { message, data } = await refusal(client, {
      uri,
      hash: "000000000000",
      edits: [edit],
      ...(comment === undefined ? {} : { comment }),
    });
    expect(data).toMatchObject({ kind: "invalid_input" });
    expect(message).toContain(says);
    expect(seen).toEqual([]);
  });

  it("is not listed in read-only mode", async () => {
    const { client } = await setUp(stateWith(), "read-only");
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name)).not.toContain("text_edit");
    expect(tools.map((tool) => tool.name)).toContain("text_read");
  });
});

describe("text_edit on a journal's notes", () => {
  it("writes the notes and returns no journal", async () => {
    const state = stateWith();
    const { client, seen } = await setUp(state);
    const { structuredContent: result } = await callOk<Edited>(client, "text_edit", {
      uri: NOTES,
      hash: hashOf("First reply\nwith two lines"),
      edits: [{ old: "two lines", new: "three lines\nnow" }],
    });
    expect(state.journals[0]?.notes).toBe("First reply\nwith three lines\nnow");
    expect(result).toEqual({
      uri: NOTES,
      hash: hashOf("First reply\nwith three lines\nnow"),
      total_length: 32,
      diff: "@@ line 1 @@\n  First reply\n- with two lines\n+ with three lines\n+ now",
    });
    expect(writes(seen)).toEqual(["PUT /journals/81.json"]);
  });

  it("refuses an edit that leaves the notes blank in no-delete mode, and makes it in full mode", async () => {
    const notes = "First reply\nwith two lines";
    const blank = { uri: NOTES, hash: hashOf(notes), edits: [{ old: notes, new: " " }] };
    const guarded = await setUp(stateWith(), "no-delete");
    const { message, data } = await refusal(guarded.client, blank);
    expect(data).toMatchObject({ kind: "access_denied", access: "no-delete" });
    expect(message).toContain('The "no-delete" access mode refused text_edit');
    expect(writes(guarded.seen)).toEqual([]);

    const open = await setUp(stateWith(), "full");
    await callOk(open.client, "text_edit", blank);
    expect(open.state.journals[0]?.notes).toBe(" ");
  });
});

describe("text_edit on a wiki page", () => {
  it("sends the version it read and comment, and names the new version", async () => {
    const state = stateWith();
    const { client, seen } = await setUp(state);
    const { structuredContent: result } = await callOk<Edited>(client, "text_edit", {
      uri: WIKI,
      hash: hashOf("Install\nRun the installer"),
      edits: [{ old: "Run the installer", new: "Run the installer as admin" }],
      comment: "Admin rights",
    });
    expect(seen.find((entry) => entry.method === "PUT")?.body).toEqual({
      wiki_page: {
        text: "Install\nRun the installer as admin",
        version: 3,
        comments: "Admin rights",
      },
    });
    expect(result).toEqual({
      uri: `${WIKI}?version=4`,
      hash: hashOf("Install\nRun the installer as admin"),
      total_length: 34,
      diff: "@@ line 1 @@\n  Install\n- Run the installer\n+ Run the installer as admin",
      version: 4,
    });
  });

  it.each([
    {
      name: "keeps a carriage return before a CRLF as its own line break",
      text: "Intro\r\r\nDetails\r\nmore",
      written: "Intro\r\n\r\nDetails\r\nless",
    },
    {
      name: "writes lone carriage returns as CRLF when the text has CRLF too",
      text: "Intro\rDetails\r\n\rmore",
      written: "Intro\r\nDetails\r\n\r\nless",
    },
    {
      name: "writes lone carriage returns as LF when the text has no CRLF",
      text: "Intro\r\rDetails\nmore",
      written: "Intro\n\nDetails\nless",
    },
  ])("$name, so the lines it leaves alone read as before", async ({ text, written }) => {
    const state = stateWith({ wiki: { text, version: 3 } });
    const { client } = await setUp(state);
    await callOk<Edited>(client, "text_edit", {
      uri: WIKI,
      hash: hashOf(text),
      edits: [{ old: "more", new: "less" }],
    });
    expect(state.wiki.text).toBe(written);
    expect(textileLines(written)).toEqual(textileLines(text.replace("more", "less")));
  });

  it("writes each line break of new as CRLF when the text uses CRLF", async () => {
    const state = stateWith({ wiki: { text: "Intro\r\nmore", version: 3 } });
    const { client } = await setUp(state);
    await callOk<Edited>(client, "text_edit", {
      uri: WIKI,
      hash: hashOf("Intro\r\nmore"),
      edits: [{ old: "Intro\nmore", new: "Intro\rless\nthen\r\nend" }],
    });
    expect(state.wiki.text).toBe("Intro\r\nless\r\nthen\r\nend");
  });

  it("refuses with text_changed when Redmine answers 409 for an older version, and writes nothing", async () => {
    const state = stateWith();
    const { client } = await setUp(state);
    const { data } = await refusal(client, {
      uri: `${WIKI}?version=2`,
      hash: hashOf("Install\nRun the installer"),
      edits: [{ old: "Install", new: "Setup" }],
    });
    expect(data).toEqual({
      kind: "text_changed",
      uri: `${WIKI}?version=2`,
      hash: hashOf("Install\nRun the installer"),
    });
    expect(state.wiki).toEqual({ text: "Install\nRun the installer", version: 3 });
  });
});

describe("text_edit and the hidden key", () => {
  const description = `Config:\napi_key: ${KEY}\nport: 80`;

  it("matches the hash the read tools give, writes the key back, and hides it in the diff", async () => {
    const state = stateWith({ description });
    const { client, seen } = await setUp(state);
    const read = await callOk<{ description: string; description_hash: string }>(
      client,
      "issues_get",
      { issue_id: 7 },
    );
    expect(read.structuredContent.description).toBe(`Config:\napi_key: ${HIDDEN}\nport: 80`);
    const { structuredContent: result } = await callOk<Edited>(client, "text_edit", {
      uri: DESCRIPTION,
      hash: read.structuredContent.description_hash,
      edits: [{ old: "port: 80", new: "port: 8080" }],
    });
    expect(state.description).toBe(`Config:\r\napi_key: ${KEY}\r\nport: 8080`);
    expect(JSON.stringify(seen.find((entry) => entry.method === "PUT")?.body)).toContain(KEY);
    expect(result.diff).toBe(`@@ line 2 @@\n  api_key: ${HIDDEN}\n- port: 80\n+ port: 8080`);
    expect(result.hash).toBe(hashOf(`Config:\r\napi_key: ${HIDDEN}\r\nport: 8080`));
    expect(JSON.stringify(result)).not.toContain(KEY);
  });

  const keyLine = `key: ${KEY}`;
  const guesses = "0123456789abcdef".split("");

  it("answers each guess at the key's next character the same whatever the key is, and writes nothing", async () => {
    const other = "0123456789abcdef0123456789abcdef01234567";
    const servers = await Promise.all(
      [KEY, other].map(async (apiKey) => {
        const state = stateWith({ description: `Config:\nkey: ${apiKey}\nport: 80` });
        const { client, seen } = await serve(fake(state), { auth: { apiKey } });
        return { client, seen, state, apiKey };
      }),
    );
    for (const guess of guesses) {
      const answers = await Promise.all(
        servers.map(({ client }) =>
          refusal(client, {
            uri: DESCRIPTION,
            hash: hashOf(`Config:\nkey: ${HIDDEN}\nport: 80`),
            edits: [{ old: `key: ${guess}`, new: `key: ${guess}` }],
          }),
        ),
      );
      expect(answers[0]?.data).toMatchObject({ kind: "edit_not_found", edit: 0 });
      expect(answers[0]).toEqual(answers[1]);
    }
    for (const { seen, state, apiKey } of servers) {
      expect(writes(seen)).toEqual([]);
      expect(state.description).toBe(`Config:\nkey: ${apiKey}\nport: 80`);
    }
  });

  it("shows closest from the hidden text, so a long line ending in the key shows none of it", async () => {
    const state = stateWith({ description: `${"x".repeat(330)}${KEY}` });
    const { client } = await setUp(state);
    const { data } = await refusal(client, {
      uri: DESCRIPTION,
      hash: hashOf(`${"x".repeat(330)}${HIDDEN}`),
      edits: [{ old: "xxxxxxxxxy", new: "z" }],
    });
    expect(data).toMatchObject({ kind: "edit_not_found" });
    expect(data.closest).toBe(`@@ line 1 @@\n  ${"x".repeat(330)}${HIDDEN.slice(0, 19)}…`);
    expect(JSON.stringify(data)).not.toContain(KEY.slice(0, 4));
  });

  it.each([
    { name: "part of the key", old: `key: ${KEY.slice(0, 4)}`, kind: "edit_not_found" },
    { name: "part of the placeholder", old: "key: [hidden", kind: "invalid_input" },
  ])("refuses an edit whose old matches $name, and writes nothing", async ({ old, kind }) => {
    const state = stateWith({ description: `Config:\n${keyLine}\nport: 80` });
    const { client, seen } = await setUp(state);
    const { message, data } = await refusal(client, {
      uri: DESCRIPTION,
      hash: hashOf(`Config:\nkey: ${HIDDEN}\nport: 80`),
      edits: [{ old, new: "key: ZZZZ" }],
    });
    expect(data).toMatchObject({ kind });
    expect(message).not.toContain(KEY.slice(4, 8));
    expect(writes(seen)).toEqual([]);
  });

  it("refuses an edit whose new forms the placeholder with the text beside it, and writes nothing", async () => {
    const description = `${keyLine}\nnote: toolkit]`;
    const state = stateWith({ description });
    const { client, seen } = await setUp(state);
    const { message, data } = await refusal(client, {
      uri: DESCRIPTION,
      hash: hashOf(`key: ${HIDDEN}\nnote: toolkit]`),
      edits: [{ old: "note: ", new: "note: [hidden by @redmine-ts/" }],
    });
    expect(data).toMatchObject({ kind: "invalid_input" });
    expect(message).toContain("would form");
    expect(writes(seen)).toEqual([]);
  });

  it("counts and numbers matches in the hidden text, so none falls inside the key", async () => {
    const state = stateWith({ description: `a\n${keyLine}\nf` });
    const { client } = await setUp(state);
    await callOk<Edited>(client, "text_edit", {
      uri: DESCRIPTION,
      hash: hashOf(`a\nkey: ${HIDDEN}\nf`),
      edits: [{ old: "a", new: "b" }],
    });
    expect(state.description).toBe(`b\r\n${keyLine}\r\nf`);
    const { data } = await refusal(client, {
      uri: DESCRIPTION,
      hash: hashOf(`b\r\nkey: ${HIDDEN}\r\nf`),
      edits: [{ old: "f", new: "g", count: 2 }],
    });
    expect(data).toMatchObject({ kind: "edit_count_mismatch", lines: [3] });
  });

  it("writes the real key back unchanged and shows the placeholder, with the key on several lines", async () => {
    const description = `${keyLine}\nport: 80\nagain: ${KEY}`;
    const state = stateWith({ description });
    const { client } = await setUp(state);
    const { structuredContent: result } = await callOk<Edited>(client, "text_edit", {
      uri: DESCRIPTION,
      hash: hashOf(`key: ${HIDDEN}\nport: 80\nagain: ${HIDDEN}`),
      edits: [{ old: "port: 80", new: "port: 8080" }],
    });
    expect(state.description).toBe(`${keyLine}\r\nport: 8080\r\nagain: ${KEY}`);
    expect(result.diff).toBe(
      `@@ line 1 @@\n  key: ${HIDDEN}\n- port: 80\n+ port: 8080\n  again: ${HIDDEN}`,
    );
    expect(JSON.stringify(result)).not.toContain(KEY.slice(0, 4));
  });

  it("hides the key in an error body that the SDK cuts", async () => {
    const state = stateWith();
    const { client } = await serve(
      {
        ...fake(state),
        "GET /issues/7.json": () =>
          new Response(`${"x".repeat(2030)}${KEY}`, {
            status: 500,
            headers: { "content-type": "text/plain" },
          }),
      },
      { auth: { apiKey: KEY } },
    );
    const result = await callError(client, "text_edit", {
      uri: DESCRIPTION,
      hash: hashOf(STEPS),
      edits: [{ old: "Open", new: "Load" }],
    });
    expect(JSON.stringify(result)).not.toContain(KEY.slice(0, 8));
  });
});
