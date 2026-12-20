import { ProtocolErrorCode } from "@modelcontextprotocol/client";
import type { Client } from "@modelcontextprotocol/client";
import { describe, expect, it } from "vite-plus/test";
import { jsonObject, textContents, texts } from "../connect.ts";
import type { JsonObject, ToolArgs } from "../connect.ts";
import { callError, callOk, hashOf, json, sent, serve } from "./harness.ts";
import type { Routes } from "./harness.ts";

const bytes = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length;
/** The letters an overview holds at the default budget: an eighth of it, less the two quotes of the JSON string. */
const OVERVIEW = 32_000 / 8 - 2;

interface Range {
  offset: number;
  next_offset: number | null;
  total_length: number;
  remaining: number;
  uri: string;
  hash: string;
}

interface Page {
  title: string;
  text: string;
  version: number;
  text_range?: Range;
}

function wiki(text: string): Routes {
  const page = {
    title: "Big",
    text,
    version: 3,
    author: { id: 1, name: "Redmine Admin" },
    comments: null,
    created_on: "2026-10-01T10:00:00Z",
    updated_on: "2026-10-02T10:00:00Z",
  };
  return {
    "GET /projects/web/wiki/Big.json": () => json({ wiki_page: page }),
    "GET /projects/web/wiki/Big/3.json": () => json({ wiki_page: page }),
    "GET /projects/web/wiki.json": () => json({ wiki_page: page }),
  };
}

const PAGE = { project_id: "web", wiki_page_title: "Big" };

interface Part {
  text: string;
  range: Range;
  size: number;
}

interface Read {
  uri: string;
  text: string;
  range: Range;
}

async function readRest(client: Client, first: Range, budget = 32_000) {
  const parts: Array<Part> = [];
  let range = first;
  while (range.next_offset !== null) {
    const read: Read = (
      await callOk<Read>(client, "text_read", {
        uri: range.uri,
        offset: range.next_offset,
        hash: range.hash,
      })
    ).structuredContent;
    expect(bytes(read)).toBeLessThanOrEqual(budget);
    expect(read.range.offset).toBe(range.next_offset);
    expect(read.range.hash).toBe(first.hash);
    parts.push({ text: read.text, range: read.range, size: bytes(read) });
    range = read.range;
    expect(parts.length).toBeLessThan(1000);
  }
  return parts;
}

async function readToEnd(client: Client, name: string, args: ToolArgs, budget: number) {
  const page: Page = (await callOk<Page>(client, name, args)).structuredContent;
  expect(bytes(page)).toBeLessThanOrEqual(budget);
  expect(page.text_range?.offset).toBe(0);
  const first: Part = { text: page.text, range: page.text_range!, size: bytes(page) };
  return [first, ...(await readRest(client, first.range, budget))];
}

describe("a wiki page over the result budget", () => {
  const text = Array.from(
    { length: 4000 },
    (_, n) => `Line ${n} ${"Пример текста ".repeat(n % 7)}`,
  ).join("\n");

  it("comes in ranges that each fit, end on a line break, and join into the whole text", async () => {
    const { client } = await serve(wiki(text));
    const parts = await readToEnd(client, "wiki_get", PAGE, 32_000);
    expect(parts.length).toBeGreaterThan(2);
    expect(parts.map((part) => part.text).join("")).toBe(text);
    for (const part of parts.slice(0, -1)) {
      expect(part.text.endsWith("\n")).toBe(true);
      expect(part.size).toBeGreaterThan(31_000);
      expect(part.range).toMatchObject({
        total_length: text.length,
        remaining: text.length - part.range.next_offset!,
        uri: "redmine://projects/web/wiki/Big?version=3",
        hash: hashOf(text),
      });
    }
    expect(parts.at(-1)?.range).toMatchObject({ next_offset: null, remaining: 0 });
  });

  it("links the whole text beside the range, and the link reads it", async () => {
    const { client, seen } = await serve(wiki(text));
    const result = await callOk<Page>(client, "wiki_get", PAGE);
    expect(result.content.at(-1)).toEqual({
      type: "resource_link",
      uri: "redmine://projects/web/wiki/Big?version=3",
      name: "wiki_page_text",
      title: "Redmine wiki page text",
      mimeType: "text/plain",
    });
    expect(JSON.parse(texts(result).at(-2) ?? "")).toEqual(result.structuredContent);
    seen.length = 0;
    const { contents } = await client.readResource({
      uri: "redmine://projects/web/wiki/Big?version=3",
    });
    expect(textContents(contents)).toEqual([
      { uri: "redmine://projects/web/wiki/Big?version=3", mimeType: "text/plain", text },
    ]);
    expect(sent(seen)).toEqual(["GET /projects/web/wiki/Big/3.json"]);
  });

  it.each([
    ["wiki_get", PAGE],
    ["wiki_get_version", { ...PAGE, version_id: 3 }],
    ["wiki_get_start_page", { project_id: "web" }],
  ])(
    "%s returns a page whole, with its hash and no range or link, while it fits",
    async (tool, args) => {
      const { client } = await serve(wiki("Short page"));
      const result = await callOk<Page>(client, tool, args);
      expect(result.structuredContent.text).toBe("Short page");
      expect(result.structuredContent).not.toHaveProperty("text_range");
      expect(result.structuredContent).toHaveProperty("text_hash", hashOf("Short page"));
      expect(result.content.map((block) => block.type)).toEqual(["text", "text"]);
    },
  );

  it("carries the hash in the range alone when it cuts the text", async () => {
    const { client } = await serve(wiki(text));
    const page = (await callOk<Page>(client, "wiki_get", PAGE)).structuredContent;
    expect(page.text_range?.hash).toBe(hashOf(text));
    expect(page).not.toHaveProperty("text_hash");
  });

  it("cuts wiki_get_version the same way", async () => {
    const { client } = await serve(wiki(text));
    const parts = await readToEnd(client, "wiki_get_version", { ...PAGE, version_id: 3 }, 32_000);
    expect(parts.map((part) => part.text).join("")).toBe(text);
  });
});

describe("range edges", () => {
  async function whole(text: string) {
    const { client } = await serve(wiki(text), {}, { maxResultBytes: 499_000 });
    return (await callOk<Page>(client, "wiki_get", PAGE)).structuredContent;
  }

  it("returns a text whole when the result fits the budget exactly, and in ranges one byte under", async () => {
    const text = "a".repeat(5000);
    const budget = bytes(await whole(text));
    const exact = await serve(wiki(text), {}, { maxResultBytes: budget });
    expect((await callOk<Page>(exact.client, "wiki_get", PAGE)).structuredContent).toEqual(
      await whole(text),
    );
    const under = await serve(wiki(text), {}, { maxResultBytes: budget - 1 });
    const page = (await callOk<Page>(under.client, "wiki_get", PAGE)).structuredContent;
    expect(page.text_range).toEqual({
      offset: 0,
      next_offset: page.text.length,
      total_length: 5000,
      remaining: 5000 - page.text.length,
      uri: "redmine://projects/web/wiki/Big?version=3",
      hash: hashOf(text),
    });
    expect(bytes(page)).toBeLessThanOrEqual(budget - 1);
    expect(page.text.length).toBeGreaterThan(4800);
  });

  it("never splits a surrogate pair, and counts multibyte characters in bytes", async () => {
    const text = "😀ж".repeat(6000);
    const { client } = await serve(wiki(text), {}, { maxResultBytes: 2000 });
    const parts = await readToEnd(client, "wiki_get", PAGE, 2000);
    expect(parts.map((part) => part.text).join("")).toBe(text);
    for (const part of parts) {
      expect(part.text).toMatch(/^(?:😀|ж)+$/u);
    }
  });

  it("cuts a single line longer than the budget between characters", async () => {
    const text = "x".repeat(10_000);
    const { client } = await serve(wiki(text), {}, { maxResultBytes: 2000 });
    const parts = await readToEnd(client, "wiki_get", PAGE, 2000);
    expect(parts.map((part) => part.text).join("")).toBe(text);
  });

  it("refuses an offset inside a surrogate pair and a negative one in text_read", async () => {
    const { client } = await serve(wiki("😀😀"));
    const uri = "redmine://projects/web/wiki/Big?version=3";
    const inside = await callError(client, "text_read", { uri, offset: 1 });
    expect(texts(inside)[0]).toBe(
      "offset 1 falls inside a character. Pass next_offset from an earlier result.",
    );
    expect(JSON.parse(texts(inside)[1] ?? "")).toMatchObject({ kind: "invalid_input" });
    const negative = await callError(client, "text_read", { uri, offset: -1 });
    expect(texts(negative)[0]).toMatch(/^Invalid input for text_read: /);
  });

  it("returns an empty last range at an offset at the end", async () => {
    const { client } = await serve(wiki("😀😀"));
    const read = (
      await callOk<Read>(client, "text_read", {
        uri: "redmine://projects/web/wiki/Big?version=3",
        offset: 4,
      })
    ).structuredContent;
    expect(read).toMatchObject({
      text: "",
      range: { offset: 4, next_offset: null, total_length: 4, remaining: 0 },
    });
  });

  it.each([
    ["wiki_get", PAGE, "text_offset", "project_id, wiki_page_title, include, version"],
    [
      "wiki_get_version",
      { ...PAGE, version_id: 3 },
      "text_offset",
      "project_id, wiki_page_title, version_id, include",
    ],
    ["wiki_get_start_page", { project_id: "web" }, "text_offset", "project_id, include, version"],
    ["issues_get", { issue_id: 7 }, "description_offset", "issue_id, include"],
  ])("refuses the old offset input on %s, without a request", async (name, args, input, takes) => {
    const { client, seen } = await serve(wiki("abc"));
    const result = await callError(client, name, { ...args, [input]: 0 });
    expect(texts(result)[0]).toBe(
      `Invalid input for ${name}: unknown argument "${input}"; ${name} takes ${takes}. Nothing was sent.`,
    );
    expect(seen).toEqual([]);
  });
});

describe("a long description and a long note", () => {
  const description = Array.from({ length: 3000 }, (_, n) => `Step ${n}: ${"d".repeat(40)}`).join(
    "\n",
  );
  const notes = "n".repeat(90_000);
  const note = (id: number, text: string) => ({
    id,
    user: { id: 1, name: "Redmine Admin" },
    notes: text,
    created_on: `2026-10-03T10:${String(id % 60).padStart(2, "0")}:00Z`,
    updated_on: "2026-10-03T10:00:00Z",
    private_notes: false,
    details: [],
  });
  interface IssueFields {
    description?: string | null;
    journals?: Array<ReturnType<typeof note>>;
  }
  const issueWith = (fields: IssueFields) => ({
    id: 7,
    project: { id: 1, name: "Web" },
    tracker: { id: 1, name: "Bug" },
    status: { id: 1, name: "New", is_closed: false },
    priority: { id: 2, name: "Normal" },
    author: { id: 1, name: "Redmine Admin" },
    subject: "Long text",
    description,
    start_date: null,
    due_date: null,
    done_ratio: 0,
    is_private: false,
    estimated_hours: null,
    total_estimated_hours: null,
    created_on: "2026-10-01T10:00:00Z",
    updated_on: "2026-10-02T10:00:00Z",
    closed_on: null,
    journals: [note(81, notes)],
    ...fields,
  });
  const routesOf = (issue: { journals: Array<unknown> }): Routes => ({
    "GET /issues/7.json": ({ url }) =>
      json({
        issue: url.searchParams.get("include")?.includes("journals")
          ? issue
          : { ...issue, journals: undefined },
      }),
  });
  const routes = routesOf(issueWith({}));
  const links = (result: { content: Array<{ type: string; uri?: string }> }) =>
    result.content.flatMap((block) => (block.type === "resource_link" ? [block.uri] : []));

  interface Context {
    journals: NonNullable<Issue["journals"]>;
  }

  interface Issue {
    description: string;
    description_range?: Range;
    journals?: Array<{ id: number; notes: string; notes_range?: Range }>;
  }

  it("reads a description to its end from issues_get, then text_read with its range", async () => {
    const { client } = await serve(routes);
    const result = await callOk<Issue>(client, "issues_get", { issue_id: 7 });
    const record = result.structuredContent;
    expect(bytes(record)).toBeLessThanOrEqual(32_000);
    expect(result.content.at(-1)).toMatchObject({
      type: "resource_link",
      uri: "redmine://issues/7/description",
    });
    expect(record.description_range).toMatchObject({
      offset: 0,
      uri: "redmine://issues/7/description",
      hash: hashOf(description),
    });
    const rest = await readRest(client, record.description_range!);
    expect([record.description, ...rest.map((part) => part.text)].join("")).toBe(description);
    const { contents } = await client.readResource({ uri: "redmine://issues/7/description" });
    expect(textContents(contents)[0]?.text).toBe(description);
  });

  it("cuts the description, then the newest note, so issues_get with journals fits", async () => {
    const { client } = await serve(routes);
    const result = await callOk<Issue>(client, "issues_get", {
      issue_id: 7,
      include: ["journals"],
    });
    const record = result.structuredContent;
    expect(bytes(record)).toBeLessThanOrEqual(32_000);
    expect(record.description_range).toMatchObject({
      offset: 0,
      total_length: description.length,
      remaining: description.length - record.description.length,
      uri: "redmine://issues/7/description",
      hash: hashOf(description),
    });
    expect(record.journals?.[0]?.notes_range).toMatchObject({
      offset: 0,
      total_length: 90_000,
      remaining: 90_000 - record.journals![0]!.notes.length,
      uri: "redmine://issues/7/journals/81/notes",
      hash: hashOf(notes),
    });
    expect(
      result.content.slice(-2).map((block) => block.type === "resource_link" && block.uri),
    ).toEqual(["redmine://issues/7/description", "redmine://issues/7/journals/81/notes"]);
  });

  it("reads a long note to its end from issue_context's range 0, then text_read", async () => {
    const { client } = await serve(routes);
    const result = await callOk<Context>(client, "issue_context", { issue_id: 7, journals: 1 });
    expect(bytes(result.structuredContent)).toBeLessThanOrEqual(32_000);
    const [entry] = result.structuredContent.journals;
    expect(entry!.notes).toBe(notes.slice(0, OVERVIEW));
    expect(entry!.notes_range).toEqual({
      offset: 0,
      next_offset: OVERVIEW,
      total_length: 90_000,
      remaining: 90_000 - OVERVIEW,
      uri: "redmine://issues/7/journals/81/notes",
      hash: hashOf(notes),
    });
    const rest = await readRest(client, entry!.notes_range!);
    expect([entry!.notes, ...rest.map((part) => part.text)].join("")).toBe(notes);
    const { contents } = await client.readResource({ uri: "redmine://issues/7/journals/81/notes" });
    expect(textContents(contents)[0]?.text).toBe(notes);
  });

  it("fills the budget with the newest note's range when the description is short", async () => {
    const { client } = await serve(routesOf(issueWith({ description: "Short" })));
    const result = await callOk<Issue>(client, "issues_get", {
      issue_id: 7,
      include: ["journals"],
    });
    const size = bytes(result.structuredContent);
    expect(size).toBeLessThanOrEqual(32_000);
    expect(size).toBeGreaterThan(31_000);
  });

  it("reads a long description and a long note to their ends from issue_context's ranges, with the default journals", async () => {
    const { client } = await serve(routes);
    const result = await callOk<Context & { issue: Issue }>(client, "issue_context", {
      issue_id: 7,
    });
    const { issue, journals } = result.structuredContent;
    expect(issue.description_range).toMatchObject({
      offset: 0,
      next_offset: issue.description.length,
      uri: "redmine://issues/7/description",
      hash: hashOf(description),
    });
    expect(links(result)).toEqual([
      "redmine://issues/7/description",
      "redmine://issues/7/journals/81/notes",
    ]);
    const descriptionRest = await readRest(client, issue.description_range!);
    expect([issue.description, ...descriptionRest.map((part) => part.text)].join("")).toBe(
      description,
    );
    const [entry] = journals;
    const notesRest = await readRest(client, entry!.notes_range!);
    expect([entry!.notes, ...notesRest.map((part) => part.text)].join("")).toBe(notes);
  });

  it("gives the description a quarter of the budget beside a long newest note, and text_read pages the rest", async () => {
    const { client } = await serve(routes);
    const record = (
      await callOk<Issue>(client, "issues_get", { issue_id: 7, include: ["journals"] })
    ).structuredContent;
    expect(bytes(record)).toBeLessThanOrEqual(32_000);
    expect(record.journals?.[0]?.notes_range).toMatchObject({ total_length: 90_000 });
    expect(bytes(record.description)).toBeGreaterThan(7000);
    const rest = await readRest(client, record.description_range!);
    expect([record.description, ...rest.map((part) => part.text)].join("")).toBe(description);
    const note = record.journals![0]!;
    const notesRest = await readRest(client, note.notes_range!);
    expect([note.notes, ...notesRest.map((part) => part.text)].join("")).toBe(notes);
  });

  it("returns an empty first range when the rest fills the budget, and text_read reads it by uri", async () => {
    const issue = {
      ...issueWith({}),
      custom_fields: [{ id: 4, name: "Steps", value: "s".repeat(2600) }],
    };
    const { client } = await serve(routesOf(issue), {}, { maxResultBytes: 3000 });
    const result = await callOk<Issue>(client, "issues_get", {
      issue_id: 7,
      include: ["journals"],
    });
    const note = result.structuredContent.journals![0]!;
    expect(note.notes).toBe("");
    expect(note.notes_range).toEqual({
      offset: 0,
      next_offset: 0,
      total_length: 90_000,
      remaining: 90_000,
      uri: "redmine://issues/7/journals/81/notes",
      hash: hashOf(notes),
    });
    expect(links(result)).toContain("redmine://issues/7/journals/81/notes");
    const parts = await readRest(client, note.notes_range!, 3000);
    expect(parts[0]?.range.offset).toBe(0);
    expect(parts.map((part) => part.text).join("")).toBe(notes);
  });

  it("returns a short description and a null one whole, with no range and no link", async () => {
    for (const short of ["Short", null]) {
      const { client } = await serve(routesOf(issueWith({ description: short })));
      const result = await callOk<Issue>(client, "issues_get", {
        issue_id: 7,
        include: ["journals"],
      });
      const record = result.structuredContent;
      expect(record.description).toBe(short);
      expect(record).not.toHaveProperty("description_range");
      expect(record.journals?.[0]?.notes_range).toMatchObject({ offset: 0, total_length: 90_000 });
      expect(links(result)).toEqual(["redmine://issues/7/journals/81/notes"]);
    }
  });

  it("returns empty notes in issue_context with no range and no link", async () => {
    const { client } = await serve(
      routesOf(issueWith({ description: "Short", journals: [note(81, notes), note(82, "")] })),
    );
    const result = await callOk<Context>(client, "issue_context", { issue_id: 7, journals: 2 });
    const [long, empty] = result.structuredContent.journals;
    expect(empty).toMatchObject({ id: 82, notes: "" });
    expect(empty).not.toHaveProperty("notes_range");
    expect(long?.notes_range).toMatchObject({ offset: 0, total_length: 90_000 });
    expect(links(result)).toEqual(["redmine://issues/7/journals/81/notes"]);
  });

  it("cuts several long notes in issue_context to range 0, and text_read continues each to its end", async () => {
    const ids = [81, 82, 83, 84, 85];
    const long = (id: number) => `${id} ${"p".repeat(21_000)}`;
    const { client } = await serve(
      routesOf(issueWith({ description: "Short", journals: ids.map((id) => note(id, long(id))) })),
    );
    const result = await callOk<Context>(client, "issue_context", { issue_id: 7, journals: 5 });
    const page = result.structuredContent;
    expect(bytes(page)).toBeLessThanOrEqual(32_000);
    expect(page.journals.map((entry) => entry.id)).toEqual(ids);
    expect(links(result)).toEqual(ids.map((id) => `redmine://issues/7/journals/${id}/notes`));
    for (const entry of page.journals) {
      expect(entry.notes_range).toMatchObject({ offset: 0, next_offset: OVERVIEW });
      const rest = await readRest(client, entry.notes_range!);
      expect([entry.notes, ...rest.map((part) => part.text)].join("")).toBe(long(entry.id));
    }
  });

  it("answers a malformed wiki URI as an unknown resource, without a request", async () => {
    const { client, seen } = await serve(routes);
    await expect(
      client.readResource({ uri: "redmine://projects/web/wiki/%E0%A4%A" }),
    ).rejects.toThrow(/Unknown resource redmine:\/\/projects\/web\/wiki\/%E0%A4%A/);
    expect(seen).toEqual([]);
  });

  it("answers a journal the issue does not have with an MCP error", async () => {
    const { client } = await serve(routes);
    await expect(
      client.readResource({ uri: "redmine://issues/7/journals/99/notes" }),
    ).rejects.toThrow(/redmine:\/\/issues\/7\/journals\/99\/notes does not exist/);
  });
});

describe("text_read", () => {
  const text = Array.from({ length: 3000 }, (_, n) => `Line ${n} ${"Пример ".repeat(n % 5)}`).join(
    "\n",
  );
  const WIKI = "redmine://projects/web/wiki/Big?version=3";

  async function readAll(client: Client, uri: string, budget = 32_000) {
    const parts: Array<Read> = [];
    let offset: number | null = 0;
    while (offset !== null) {
      const hash = parts[0]?.range.hash;
      const read: Read = (
        await callOk<Read>(client, "text_read", { uri, offset, ...(hash && { hash }) })
      ).structuredContent;
      expect(bytes(read)).toBeLessThanOrEqual(budget);
      expect(read.range.offset).toBe(offset);
      parts.push(read);
      offset = read.range.next_offset;
      expect(parts.length).toBeLessThan(1000);
    }
    return parts;
  }

  it("pages a wiki page to its end from the uri of a range, remaining falling to 0", async () => {
    const { client } = await serve(wiki(text));
    const page = (await callOk<Page>(client, "wiki_get", PAGE)).structuredContent;
    const parts = await readAll(client, page.text_range!.uri);
    expect(parts.length).toBeGreaterThan(2);
    expect(parts.map((part) => part.text).join("")).toBe(text);
    for (const part of parts) {
      expect(part.uri).toBe(WIKI);
      expect(part.range).toMatchObject({
        total_length: text.length,
        remaining: text.length - (part.range.next_offset ?? text.length),
        uri: WIKI,
        hash: page.text_range!.hash,
      });
    }
    expect(parts.at(-1)!.range).toMatchObject({ next_offset: null, remaining: 0 });
    expect(page.text_range!.hash).toBe(hashOf(text));
  });

  it("returns a short text whole, with a range at its end", async () => {
    const { client } = await serve(wiki("Short page"));
    const read = (await callOk<Read>(client, "text_read", { uri: WIKI })).structuredContent;
    expect(read).toMatchObject({
      uri: WIKI,
      text: "Short page",
      range: {
        offset: 0,
        next_offset: null,
        total_length: 10,
        remaining: 0,
        uri: WIKI,
        hash: hashOf("Short page"),
      },
    });
  });

  it("names the version it read in range.uri for a wiki URI without one", async () => {
    const { client } = await serve(wiki("Short page"));
    const uri = "redmine://projects/web/wiki/Big";
    const read = (await callOk<Read>(client, "text_read", { uri })).structuredContent;
    expect(read).toMatchObject({ uri, text: "Short page", range: { uri: WIKI } });
  });

  it("refuses with text_changed when the text no longer has the hash", async () => {
    let current = text;
    const routes: Routes = {
      "GET /projects/web/wiki/Big.json": () =>
        json({ wiki_page: { title: "Big", text: current, version: 4 } }),
    };
    const { client } = await serve(routes);
    const uri = "redmine://projects/web/wiki/Big";
    const first = (await callOk<Read>(client, "text_read", { uri })).structuredContent;
    current = `${text}\nOne more line`;
    const changed = await callError(client, "text_read", {
      uri,
      offset: first.range.next_offset,
      hash: first.range.hash,
    });
    expect(texts(changed)[0]).toBe(
      `The text at ${uri} changed since the read with hash ${first.range.hash}. Read it again from offset 0 without hash.`,
    );
    expect(JSON.parse(texts(changed)[1] ?? "")).toMatchObject({
      kind: "text_changed",
      uri,
      hash: hashOf(current),
    });
  });

  it("refuses an offset past the end as invalid input", async () => {
    const { client } = await serve(wiki("abcd"));
    const past = await callError(client, "text_read", { uri: WIKI, offset: 5 });
    expect(texts(past)[0]).toBe(
      "offset 5 is past the end of the text, which has 4 characters. Pass next_offset from an earlier result.",
    );
    expect(JSON.parse(texts(past)[1] ?? "")).toMatchObject({ kind: "invalid_input" });
  });

  it("refuses a URI that names no text, without a request", async () => {
    const { client, seen } = await serve(wiki(text));
    const result = await callError(client, "text_read", { uri: "redmine://issues/7" });
    expect(texts(result)[0]).toMatch(
      /^Invalid input for text_read: uri redmine:\/\/issues\/7 names no text that text_read reads\. It reads redmine:\/\/projects\/\{project_id\}\/wiki\/\{title\}\{\?version\}, /,
    );
    expect(seen).toEqual([]);
  });

  const description = "d".repeat(70_000);
  const notes = Array.from({ length: 4000 }, (_, n) => `Note line ${n}`).join("\n");
  const issue = {
    id: 7,
    project: { id: 1, name: "Web" },
    tracker: { id: 1, name: "Bug" },
    status: { id: 2, name: "In Progress", is_closed: false },
    subject: "Long text",
    description,
    custom_fields: [{ id: 4, name: "Steps", value: "a" }],
    attachments: [
      {
        id: 30,
        filename: "build.log",
        filesize: 0,
        content_type: "application/octet-stream",
        description: null,
        content_url: "http://redmine.test/attachments/download/30/build.log",
        author: { id: 1, name: "Redmine Admin" },
        created_on: "2026-10-01T10:00:00Z",
      },
    ],
    journals: [
      {
        id: 41,
        user: { id: 1, name: "Redmine Admin" },
        notes,
        created_on: "2026-10-03T10:00:00Z",
        private_notes: false,
        details: [
          { property: "attr", name: "status_id", old_value: "1", new_value: "2" },
          {
            property: "attr",
            name: "description",
            old_value: `${"x".repeat(500)}\nold line`,
            new_value: `${"x".repeat(500)}\nnew line`,
          },
          { property: "attachment", name: "30", old_value: null, new_value: "build.log" },
        ],
      },
    ],
  };
  const log = Array.from({ length: 4000 }, (_, n) => `[${n}] build step ok`).join("\n");
  const ISSUE_ROUTES: Routes = {
    "GET /issues/7.json": ({ url }) =>
      json({
        issue: url.searchParams.get("include")?.includes("journals")
          ? issue
          : { ...issue, journals: undefined, attachments: undefined },
      }),
    "GET /issue_statuses.json": () =>
      json({
        issue_statuses: [
          { id: 1, name: "New", is_closed: false },
          { id: 2, name: "In Progress", is_closed: false },
        ],
      }),
    "GET /attachments/30.json": () => json({ attachment: issue.attachments[0] }),
    "GET /attachments/download/30/build.log": () => new Response(log),
    "GET /attachments/31.json": () =>
      json({
        attachment: {
          ...issue.attachments[0],
          id: 31,
          filename: "shot.png",
          content_type: "image/png",
          content_url: "http://redmine.test/attachments/download/31/shot.png",
        },
      }),
    "GET /attachments/32.json": () =>
      json({
        attachment: {
          ...issue.attachments[0],
          id: 32,
          filename: "huge.log",
          filesize: 6 * 1024 * 1024,
          content_type: "text/plain",
          content_url: "http://redmine.test/attachments/download/32/huge.log",
        },
      }),
    "GET /attachments/download/32/huge.log": () => {
      throw new Error("huge.log must not be downloaded");
    },
  };

  it.each([
    ["a description", "redmine://issues/7/description", description],
    ["a journal's notes", "redmine://issues/7/journals/41/notes", notes],
    ["a text attachment", "redmine://attachments/30", log],
  ])("pages %s to its end", async (_, uri, whole) => {
    const { client } = await serve(ISSUE_ROUTES);
    const parts = await readAll(client, uri);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.map((part) => part.text).join("")).toBe(whole);
    expect(parts.at(-1)!.range).toMatchObject({ remaining: 0, hash: hashOf(whole) });
    const { contents } = await client.readResource({ uri });
    expect(textContents(contents)).toEqual([{ uri, mimeType: "text/plain", text: whole }]);
  });

  it("reads one journal as Markdown, with its notes and every change in full", async () => {
    const { client } = await serve(ISSUE_ROUTES);
    const uri = "redmine://issues/7/journals/41";
    const { contents } = await client.readResource({ uri });
    const [markdown] = textContents(contents);
    expect(markdown?.mimeType).toBe("text/markdown");
    const lines = markdown!.text.split("\n");
    expect(lines.slice(0, 6)).toEqual([
      expect.stringMatching(/^> This result contains text written by Redmine users/),
      "",
      "# Bug #7, #note-1, 2026-10-03T10:00:00Z, Redmine Admin (journal 41)",
      "",
      "- Status: New → In Progress",
      "- Description:",
    ]);
    expect(markdown!.text).toContain("  - old line\n  + new line");
    expect(markdown!.text).toContain("- File: none → build.log");
    expect(markdown!.text).toContain("> Note line 0\n> Note line 1\n");
    expect(markdown!.text).toContain("> Note line 3999\n");
    expect(markdown!.text).not.toContain("text_read");
    const parts = await readAll(client, uri);
    expect(parts.map((part) => part.text).join("")).toBe(markdown!.text);
  });

  it("refuses an attachment that is not text and points to attachments_download", async () => {
    const { client } = await serve(ISSUE_ROUTES);
    const result = await callError(client, "text_read", { uri: "redmine://attachments/31" });
    expect(texts(result)[0]).toBe(
      "Invalid input for text_read: attachment 31, shot.png (image/png), is not text. attachments_download with attachment_id 31 returns an image or the file's metadata. Nothing was sent.",
    );
    await expect(client.readResource({ uri: "redmine://attachments/31" })).rejects.toMatchObject({
      code: ProtocolErrorCode.InvalidParams,
      message: expect.stringMatching(
        /attachment 31, shot\.png \(image\/png\), is not text\. attachments_download/,
      ),
    });
  });

  it("refuses an attachment over 5 MiB without downloading it", async () => {
    const { client, seen } = await serve(ISSUE_ROUTES);
    const result = await callError(client, "text_read", { uri: "redmine://attachments/32" });
    expect(texts(result)[0]).toBe(
      "Invalid input for text_read: attachment 32, huge.log, is 6.0 MB, over the 5.0 MB limit for reading an attachment as text. attachments_download with attachment_id 32 returns the file's metadata. Nothing was sent.",
    );
    expect(JSON.parse(texts(result)[1] ?? "")).toMatchObject({ kind: "invalid_input" });
    await expect(client.readResource({ uri: "redmine://attachments/32" })).rejects.toMatchObject({
      code: ProtocolErrorCode.InvalidParams,
      message: expect.stringMatching(/huge\.log, is 6\.0 MB, .* attachments_download/),
    });
    expect(sent(seen)).toEqual(["GET /attachments/32.json", "GET /attachments/32.json"]);
  });

  it("answers a journal the issue does not have as not found", async () => {
    const { client } = await serve(ISSUE_ROUTES);
    const result = await callError(client, "text_read", { uri: "redmine://issues/7/journals/99" });
    expect(texts(result)[0]).toMatch(/issue 7 has no journal 99 that this key can read/);
  });
});

describe("text_read with from_end", () => {
  const text = Array.from({ length: 3000 }, (_, n) => `Line ${n} ${"Пример ".repeat(n % 5)}`).join(
    "\n",
  );
  const WIKI = "redmine://projects/web/wiki/Big?version=3";

  const tail = async (client: Client, args: ToolArgs = {}) =>
    (await callOk<Read>(client, "text_read", { uri: WIKI, from_end: true, ...args }))
      .structuredContent;

  it("returns a short text whole, from offset 0", async () => {
    const { client } = await serve(wiki("Short page"));
    expect(await tail(client)).toMatchObject({
      uri: WIKI,
      text: "Short page",
      range: {
        offset: 0,
        next_offset: null,
        total_length: 10,
        remaining: 0,
        uri: WIKI,
        hash: hashOf("Short page"),
      },
    });
  });

  it("returns the last part that fits, from a line start to the end", async () => {
    const { client } = await serve(wiki(text));
    const read = await tail(client);
    expect(bytes(read)).toBeLessThanOrEqual(32_000);
    expect(bytes(read)).toBeGreaterThan(31_000);
    expect(read.range).toMatchObject({
      next_offset: null,
      total_length: text.length,
      remaining: 0,
      hash: hashOf(text),
    });
    expect(read.range.offset).toBeGreaterThan(0);
    expect(text[read.range.offset - 1]).toBe("\n");
    expect(read.text).toBe(text.slice(read.range.offset));
  });

  it("joins with the parts before it, paged from 0, into the whole text", async () => {
    const { client } = await serve(wiki(text));
    const last = await tail(client);
    const parts: Array<string> = [];
    let offset = 0;
    while (offset < last.range.offset) {
      const read = (
        await callOk<Read>(client, "text_read", { uri: WIKI, offset, hash: last.range.hash })
      ).structuredContent;
      const end = Math.min(read.range.next_offset ?? text.length, last.range.offset);
      parts.push(read.text.slice(0, end - offset));
      offset = end;
      expect(parts.length).toBeLessThan(100);
    }
    expect(parts.join("") + last.text).toBe(text);
  });

  it("never starts inside a surrogate pair", async () => {
    for (const pad of ["", "a"]) {
      const emoji = pad + "😀".repeat(5000);
      const { client } = await serve(wiki(emoji), {}, { maxResultBytes: 2000 });
      const read = await tail(client);
      expect(bytes(read)).toBeLessThanOrEqual(2000);
      expect(read.text).toMatch(/^(?:😀)+$/u);
      expect(read.range.offset + read.text.length).toBe(emoji.length);
    }
  });

  it("refuses offset with from_end, without a request", async () => {
    const { client, seen } = await serve(wiki(text));
    const result = await callError(client, "text_read", { uri: WIKI, from_end: true, offset: 0 });
    expect(texts(result)[0]).toBe(
      "Invalid input for text_read: from_end takes no offset. Pass one or the other. Nothing was sent.",
    );
    expect(JSON.parse(texts(result)[1] ?? "")).toMatchObject({ kind: "invalid_input" });
    expect(seen).toEqual([]);
  });
});

describe("a text attachment through attachments_download", () => {
  const log = Array.from(
    { length: 12_000 },
    (_, n) => `[${n}] step ${n % 3 === 0 ? "ok 🙂" : "done ✓"}`,
  ).join("\n");
  const size = new TextEncoder().encode(log).length;
  const meta = (id: number, filename: string, filesize: number) => ({
    id,
    filename,
    filesize,
    content_type: "text/plain",
    description: null,
    content_url: `http://redmine.test/attachments/download/${id}/${filename}`,
    author: { id: 1, name: "Redmine Admin" },
    created_on: "2026-10-01T10:00:00Z",
  });
  const ROUTES: Routes = {
    "GET /attachments/40.json": () => json({ attachment: meta(40, "server.log", size) }),
    "GET /attachments/download/40/server.log": () => new Response(log),
    "GET /attachments/41.json": () =>
      json({ attachment: meta(41, "huge.log", 5 * 1024 * 1024 + 1) }),
    "GET /attachments/download/41/huge.log": () => {
      throw new Error("huge.log must not be downloaded");
    },
    "GET /attachments/42.json": () => json({ attachment: meta(42, "short.log", 100) }),
    "GET /attachments/download/42/short.log": () =>
      new Response(new Uint8Array(6 * 1024 * 1024).fill(0x61)),
  };

  interface Downloaded {
    content: string;
    text: string;
    text_range?: Range;
  }

  it("returns a text over the budget as a first range that text_read pages to its end", async () => {
    const { client } = await serve(ROUTES);
    const result = await callOk<Downloaded>(client, "attachments_download", { attachment_id: 40 });
    const first = result.structuredContent;
    expect(bytes(first)).toBeLessThanOrEqual(32_000);
    expect(first).toMatchObject({ content: "text" });
    expect(first.text_range).toMatchObject({
      offset: 0,
      next_offset: first.text.length,
      total_length: log.length,
      remaining: log.length - first.text.length,
      uri: "redmine://attachments/40",
      hash: hashOf(log),
    });
    expect(result.content.at(-1)).toMatchObject({
      type: "resource_link",
      uri: "redmine://attachments/40",
    });
    const rest = await readRest(client, first.text_range!);
    expect(rest.length).toBeGreaterThan(1);
    expect([first.text, ...rest.map((part) => part.text)].join("")).toBe(log);
    expect(rest.at(-1)!.range).toMatchObject({ next_offset: null, remaining: 0 });
  });

  it("names the same text, by uri and hash, as text_read from offset 0", async () => {
    const { client } = await serve(ROUTES);
    const downloaded = (
      await callOk<Downloaded>(client, "attachments_download", { attachment_id: 40 })
    ).structuredContent;
    const read = (await callOk<Read>(client, "text_read", { uri: "redmine://attachments/40" }))
      .structuredContent;
    expect(read.text.startsWith(downloaded.text)).toBe(true);
    const { uri, hash, total_length } = read.range;
    expect(downloaded.text_range).toMatchObject({ uri, hash, total_length });
  });

  it("returns only metadata for a text over 5 MiB, without downloading it", async () => {
    const { client, seen } = await serve(ROUTES);
    const result = await callOk(client, "attachments_download", { attachment_id: 41 });
    expect(result.structuredContent).toMatchObject({
      content: "none",
      note: "huge.log is 5.1 MB, over the 5.0 MB limit for reading an attachment as text.",
    });
    expect(sent(seen)).toEqual(["GET /attachments/41.json"]);
  });

  it("refuses a download over 5 MiB that Redmine listed as smaller", async () => {
    const { client } = await serve(ROUTES);
    for (const [name, args] of [
      ["attachments_download", { attachment_id: 42 }],
      ["text_read", { uri: "redmine://attachments/42" }],
    ] as const) {
      const result = await callError(client, name, args);
      expect(texts(result)[0], name).toMatch(
        /attachment 42, short\.log, is 6\.0 MB, over the 5\.0 MB limit for reading an attachment as text/,
      );
    }
  });
});

describe("the hash beside a whole text", () => {
  const journal = (id: number, notes: string) => ({
    id,
    user: { id: 1, name: "Redmine Admin" },
    notes,
    created_on: "2026-10-03T10:00:00Z",
    updated_on: "2026-10-03T10:00:00Z",
    private_notes: false,
    details: [],
  });
  const issue = (description: string, notes: ReadonlyArray<string>) => ({
    id: 7,
    project: { id: 1, name: "Web" },
    tracker: { id: 1, name: "Bug" },
    status: { id: 1, name: "New", is_closed: false },
    priority: { id: 2, name: "Normal" },
    author: { id: 1, name: "Redmine Admin" },
    subject: "Hashes",
    description,
    start_date: null,
    due_date: null,
    done_ratio: 0,
    is_private: false,
    estimated_hours: null,
    total_estimated_hours: null,
    closed_on: null,
    created_on: "2026-10-01T10:00:00Z",
    updated_on: "2026-10-02T10:00:00Z",
    journals: notes.map((text, at) => journal(at + 1, text)),
  });
  const routes = (description: string, notes: ReadonlyArray<string>): Routes => ({
    "GET /issues/7.json": () => json({ issue: issue(description, notes) }),
  });
  interface Hashed {
    description?: string;
    description_hash?: string;
    description_range?: Range;
    journals?: Array<{ id: number; notes: string; notes_hash?: string; notes_range?: Range }>;
  }

  it.each<{
    tool: string;
    page?: { journals_before?: number; journals_after?: number };
    description: string;
    notes: Array<string>;
    cut: Array<string>;
  }>([
    { tool: "issues_get", description: "Fix the login.", notes: ["First note", ""], cut: [] },
    { tool: "issues_get", description: "", notes: [], cut: [] },
    { tool: "issues_get", description: "Short", notes: ["n".repeat(50_000)], cut: ["notes 0"] },
    {
      tool: "issue_context",
      description: "Fix the login.",
      notes: ["Short note", "l".repeat(40_000)],
      cut: ["notes 1"],
    },
    { tool: "issue_context", description: "d".repeat(33_000), notes: [], cut: ["description"] },
    {
      tool: "issue_context",
      page: { journals_before: 3 },
      description: "Fix the login.",
      notes: ["First", "l".repeat(40_000), "Third"],
      cut: ["notes 1"],
    },
    {
      tool: "issue_context",
      page: { journals_after: 1 },
      description: "Fix the login.",
      notes: ["First", "Second", "l".repeat(40_000)],
      cut: ["notes 2"],
    },
  ])(
    "$tool $page names a whole, non-empty text by <field>_hash, and a cut one ($cut) by its range alone",
    async ({ tool, page, description, notes, cut }) => {
      const { client } = await serve(routes(description, notes));
      const input =
        tool === "issues_get" ? { issue_id: 7, include: ["journals"] } : { issue_id: 7, ...page };
      const result = (
        await callOk<Hashed & { issue?: Hashed; journals?: Array<{ id: number }> }>(
          client,
          tool,
          input,
        )
      ).structuredContent;
      const record = result.issue ?? result;
      const journals = result.journals ?? [];
      const hashes = (text: string, isCut: boolean) =>
        isCut ? [undefined, hashOf(text)] : [text === "" ? undefined : hashOf(text), undefined];
      expect([record.description_hash, record.description_range?.hash]).toEqual(
        page === undefined
          ? hashes(description, cut.includes("description"))
          : [undefined, undefined],
      );
      const shown = notes.flatMap((text, at) =>
        (page?.journals_before ?? Infinity) > at + 1 && (page?.journals_after ?? 0) < at + 1
          ? [{ id: at + 1, text, at }]
          : [],
      );
      expect(journals.map((entry) => entry.id)).toEqual(shown.map(({ id }) => id));
      expect(journals.map((entry) => [entry.notes_hash, entry.notes_range?.hash])).toEqual(
        shown.map(({ text, at }) => hashes(text, cut.includes(`notes ${at}`))),
      );
    },
  );

  it("counts the hashes when issues_get fits its journals, so no note comes back empty", async () => {
    const notes = Array.from({ length: 60 }, (_, at) => `${at}`.padEnd(360, "n"));
    const { client } = await serve(routes("Fix the login.", notes));
    const result = (
      await callOk<Hashed & { journals_omitted: number }>(client, "issues_get", {
        issue_id: 7,
        include: ["journals"],
      })
    ).structuredContent;
    expect(bytes(result)).toBeLessThanOrEqual(32_000);
    const journals = result.journals ?? [];
    const kept = notes.slice(notes.length - journals.length);
    expect(result.journals_omitted).toBe(notes.length - journals.length);
    expect(journals.map(({ notes, notes_hash }) => ({ notes, notes_hash }))).toEqual(
      kept.map((text) => ({ notes: text, notes_hash: hashOf(text) })),
    );
    expect(result.description_hash).toBe(hashOf("Fix the login."));
  });

  it.each(["issues_get", "issue_context"])(
    "%s drops a description_range that came with a whole description",
    async (tool) => {
      const { client } = await serve({
        "GET /issues/7.json": () =>
          json({ issue: { ...issue("Fix the login.", []), description_range: "stale" } }),
      });
      const result = (await callOk<Hashed & { issue?: Hashed }>(client, tool, { issue_id: 7 }))
        .structuredContent;
      const record = result.issue ?? result;
      expect(record).not.toHaveProperty("description_range");
      expect(record.description_hash).toBe(hashOf("Fix the login."));
    },
  );
});

describe("the key order of a text field", () => {
  const journal = (id: number, notes: string) => ({
    id,
    user: { id: 1, name: "Redmine Admin" },
    notes,
    created_on: "2026-10-03T10:00:00Z",
    updated_on: "2026-10-03T10:00:00Z",
    private_notes: false,
    details: [],
  });
  const issue = (description: string, notes: ReadonlyArray<string>): Routes => ({
    "GET /issues/7.json": () =>
      json({
        issue: {
          id: 7,
          project: { id: 1, name: "Web" },
          tracker: { id: 1, name: "Bug" },
          status: { id: 1, name: "New", is_closed: false },
          priority: { id: 2, name: "Normal" },
          author: { id: 1, name: "Redmine Admin" },
          subject: "Order",
          description,
          start_date: null,
          due_date: null,
          done_ratio: 0,
          is_private: false,
          estimated_hours: null,
          total_estimated_hours: null,
          created_on: "2026-10-01T10:00:00Z",
          updated_on: "2026-10-02T10:00:00Z",
          closed_on: null,
          journals: notes.map((text, at) => journal(at + 1, text)),
        },
      }),
  });
  const attachment = (text: string): Routes => ({
    "GET /attachments/40.json": () =>
      json({
        attachment: {
          id: 40,
          filename: "server.log",
          filesize: new TextEncoder().encode(text).length,
          content_type: "text/plain",
          description: null,
          content_url: "http://redmine.test/attachments/download/40/server.log",
          author: { id: 1, name: "Redmine Admin" },
          created_on: "2026-10-01T10:00:00Z",
        },
      }),
    "GET /attachments/download/40/server.log": () => new Response(text),
  });
  const long = "l".repeat(40_000);
  const WIKI = [
    "warning",
    "title",
    "text",
    "version",
    "author",
    "comments",
    "created_on",
    "updated_on",
  ];
  const ISSUE = [
    "id",
    "project",
    "tracker",
    "status",
    "priority",
    "author",
    "subject",
    "description",
    "start_date",
    "due_date",
    "done_ratio",
    "is_private",
    "estimated_hours",
    "total_estimated_hours",
    "created_on",
    "updated_on",
    "closed_on",
  ];
  const JOURNAL = ["id", "user", "notes", "created_on", "updated_on", "private_notes", "details"];
  const ENTRY = ["id", "note", "user", "created_on", "notes", "private_notes", "changes"];
  const RANGE = ["offset", "next_offset", "total_length", "remaining", "uri", "hash"];

  it.each<[string, Routes, string, ToolArgs, Array<string>, Array<Array<string>>]>([
    ["wiki_get whole", wiki("Short page"), "wiki_get", PAGE, [...WIKI, "text_hash"], []],
    ["wiki_get cut", wiki(long), "wiki_get", PAGE, [...WIKI, "text_range"], []],
    [
      "attachments_download whole",
      attachment("Short log"),
      "attachments_download",
      { attachment_id: 40 },
      ["warning", "attachment", "content", "text"],
      [],
    ],
    [
      "attachments_download cut",
      attachment(long),
      "attachments_download",
      { attachment_id: 40 },
      ["warning", "attachment", "content", "text", "text_range"],
      [],
    ],
    [
      "issues_get whole",
      issue("Fix", ["Note", ""]),
      "issues_get",
      { issue_id: 7, include: ["journals"] },
      ["warning", ...ISSUE, "journals", "description_hash", "journals_omitted", "journals_before"],
      [[...JOURNAL, "notes_hash"], JOURNAL],
    ],
    [
      "issues_get cut",
      issue(long, ["Note", long]),
      "issues_get",
      { issue_id: 7, include: ["journals"] },
      ["warning", ...ISSUE, "journals", "journals_omitted", "journals_before", "description_range"],
      [[...JOURNAL, "notes_range"]],
    ],
    [
      "issue_context whole",
      issue("Fix", ["Note", ""]),
      "issue_context",
      { issue_id: 7 },
      [...ISSUE, "description_hash"],
      [[...ENTRY, "notes_hash"], ENTRY],
    ],
    [
      "issue_context cut",
      issue(long, ["Note", long]),
      "issue_context",
      { issue_id: 7 },
      [...ISSUE, "description_range"],
      [
        [...ENTRY, "notes_hash"],
        [...ENTRY, "notes_range"],
      ],
    ],
  ])("%s keeps its keys in order", async (_name, routes, tool, args, record, journals) => {
    const { client } = await serve(routes);
    const result = (await callOk<JsonObject>(client, tool, args)).structuredContent;
    const shown = result.issue === undefined ? result : jsonObject(result.issue);
    const entries = Array.isArray(result.journals) ? result.journals.map(jsonObject) : [];
    expect(Object.keys(shown)).toEqual(record);
    expect(entries.map((entry) => Object.keys(entry))).toEqual(journals);
    const ranges = [shown, ...entries].flatMap((value) =>
      Object.entries(value).flatMap(([key, range]) =>
        key.endsWith("_range") ? [Object.keys(jsonObject(range))] : [],
      ),
    );
    expect(ranges).toEqual(ranges.map(() => RANGE));
    expect(ranges.length).toBe(
      record.concat(...journals).filter((key) => key.endsWith("_range")).length,
    );
  });
});
