import type { Client } from "@modelcontextprotocol/client";
import { describe, expect, it } from "vite-plus/test";
import { textContents, texts } from "../connect.ts";
import type { ToolArgs } from "../connect.ts";
import { callError, callOk, json, sent, serve } from "./harness.ts";
import type { Routes } from "./harness.ts";

const bytes = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length;

interface Window {
  offset: number;
  next_offset: number | null;
  total_length: number;
}

interface Page {
  title: string;
  text: string;
  version: number;
  text_window?: Window;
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
  };
}

const PAGE = { project_id: "web", wiki_page_title: "Big" };

type Called<T> = Awaited<ReturnType<typeof callOk<T>>>;

async function readToEnd(client: Client, name: string, args: ToolArgs, budget: number) {
  const windows: Array<Page> = [];
  let offset: number | null = 0;
  while (offset !== null) {
    const result = await callOk<Page>(client, name, { ...args, text_offset: offset });
    const page: Page = result.structuredContent;
    expect(bytes(page)).toBeLessThanOrEqual(budget);
    expect(page.text_window?.offset).toBe(offset);
    windows.push(page);
    offset = page.text_window?.next_offset ?? null;
    expect(windows.length).toBeLessThan(1000);
  }
  return windows;
}

describe("a wiki page over the result budget", () => {
  const text = Array.from(
    { length: 4000 },
    (_, n) => `Line ${n} ${"Пример текста ".repeat(n % 7)}`,
  ).join("\n");

  it("comes in windows that each fit, end on a line break, and join into the whole text", async () => {
    const { client } = await serve(wiki(text));
    const windows = await readToEnd(client, "wiki_get", PAGE, 32_000);
    expect(windows.length).toBeGreaterThan(2);
    expect(windows.map((page) => page.text).join("")).toBe(text);
    for (const page of windows.slice(0, -1)) {
      expect(page.text.endsWith("\n")).toBe(true);
      expect(bytes(page)).toBeGreaterThan(31_000);
      expect(page.text_window?.total_length).toBe(text.length);
    }
  });

  it("links the whole text beside the window, and the link reads it", async () => {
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

  it("comes whole, with no window and no link, while it fits", async () => {
    const { client } = await serve(wiki("Short page"));
    const result = await callOk<Page>(client, "wiki_get", PAGE);
    expect(result.structuredContent.text).toBe("Short page");
    expect(result.structuredContent).not.toHaveProperty("text_window");
    expect(result.content.map((block) => block.type)).toEqual(["text", "text"]);
  });

  it("windows wiki_get_version the same way", async () => {
    const { client } = await serve(wiki(text));
    const windows = await readToEnd(client, "wiki_get_version", { ...PAGE, version_id: 3 }, 32_000);
    expect(windows.map((page) => page.text).join("")).toBe(text);
  });
});

describe("window edges", () => {
  async function whole(text: string) {
    const { client } = await serve(wiki(text), {}, { maxResultBytes: 499_000 });
    return (await callOk<Page>(client, "wiki_get", PAGE)).structuredContent;
  }

  it("returns a text whole when the result fits the budget exactly, and in windows one byte under", async () => {
    const text = "a".repeat(5000);
    const budget = bytes(await whole(text));
    const exact = await serve(wiki(text), {}, { maxResultBytes: budget });
    expect((await callOk<Page>(exact.client, "wiki_get", PAGE)).structuredContent).toEqual(
      await whole(text),
    );
    const under = await serve(wiki(text), {}, { maxResultBytes: budget - 1 });
    const page = (await callOk<Page>(under.client, "wiki_get", PAGE)).structuredContent;
    expect(page.text_window).toEqual({
      offset: 0,
      next_offset: page.text.length,
      total_length: 5000,
    });
    expect(bytes(page)).toBeLessThanOrEqual(budget - 1);
    expect(page.text.length).toBeGreaterThan(4900);
  });

  it("never splits a surrogate pair, and counts multibyte characters in bytes", async () => {
    const text = "😀ж".repeat(6000);
    const { client } = await serve(wiki(text), {}, { maxResultBytes: 2000 });
    const windows = await readToEnd(client, "wiki_get", PAGE, 2000);
    expect(windows.map((page) => page.text).join("")).toBe(text);
    for (const page of windows) {
      expect(page.text).toMatch(/^(?:😀|ж)+$/u);
    }
  });

  it("cuts a single line longer than the window between characters", async () => {
    const text = "x".repeat(10_000);
    const { client } = await serve(wiki(text), {}, { maxResultBytes: 2000 });
    const windows = await readToEnd(client, "wiki_get", PAGE, 2000);
    expect(windows.map((page) => page.text).join("")).toBe(text);
  });

  it("refuses an offset inside a surrogate pair and an offset past the end, without cutting", async () => {
    const { client } = await serve(wiki("😀😀"));
    const inside = await callError(client, "wiki_get", { ...PAGE, text_offset: 1 });
    expect(texts(inside)[0]).toBe(
      "text_offset 1 falls inside a character. Pass next_offset from an earlier result.",
    );
    const past = await callError(client, "wiki_get", { ...PAGE, text_offset: 5 });
    expect(texts(past)[0]).toBe(
      "text_offset 5 is past the end of the text, which has 4 characters. Pass next_offset from an earlier result.",
    );
    expect(JSON.parse(texts(past)[1] ?? "")).toMatchObject({ kind: "invalid_input" });
    const negative = await callError(client, "wiki_get", { ...PAGE, text_offset: -1 });
    expect(texts(negative)[0]).toMatch(/^Invalid input for wiki_get: /);
  });

  it("returns an empty last window at an offset at the end", async () => {
    const { client } = await serve(wiki("😀😀"));
    const page = (await callOk<Page>(client, "wiki_get", { ...PAGE, text_offset: 4 }))
      .structuredContent;
    expect(page).toMatchObject({
      text: "",
      text_window: { offset: 4, next_offset: null, total_length: 4 },
    });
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
    description_window?: Window;
    journals?: Array<{ id: number; notes: string; notes_window?: Window }>;
  }

  it("reads a description to its end through issues_get with description_offset", async () => {
    const { client } = await serve(routes);
    const parts: Array<string> = [];
    let offset: number | null = 0;
    while (offset !== null) {
      const result: Called<Issue> = await callOk<Issue>(client, "issues_get", {
        issue_id: 7,
        description_offset: offset,
      });
      const record: Issue = result.structuredContent;
      expect(bytes(record)).toBeLessThanOrEqual(32_000);
      expect(result.content.at(-1)).toMatchObject({
        type: "resource_link",
        uri: "redmine://issues/7/description",
      });
      parts.push(record.description);
      offset = record.description_window!.next_offset;
    }
    expect(parts.join("")).toBe(description);
    const { contents } = await client.readResource({ uri: "redmine://issues/7/description" });
    expect(textContents(contents)[0]?.text).toBe(description);
  });

  it("windows the description, then the newest note, so issues_get with journals fits", async () => {
    const { client } = await serve(routes);
    const result = await callOk<Issue>(client, "issues_get", {
      issue_id: 7,
      include: ["journals"],
    });
    const record = result.structuredContent;
    expect(bytes(record)).toBeLessThanOrEqual(32_000);
    expect(record.description_window).toMatchObject({
      offset: 0,
      total_length: description.length,
    });
    expect(record.journals?.[0]?.notes_window).toMatchObject({ offset: 0, total_length: 90_000 });
    expect(
      result.content.slice(-2).map((block) => block.type === "resource_link" && block.uri),
    ).toEqual(["redmine://issues/7/description", "redmine://issues/7/journals/81/notes"]);
  });

  it("reads a note in full to its end through issue_context with notes_offset", async () => {
    const { client } = await serve(routes);
    const parts: Array<string> = [];
    let offset: number | null = 0;
    while (offset !== null) {
      const result: Called<Context> = await callOk<Context>(client, "issue_context", {
        issue_id: 7,
        journals: 0,
        full: [81],
        notes_offset: offset,
      });
      expect(bytes(result.structuredContent)).toBeLessThanOrEqual(32_000);
      const [entry]: Context["journals"] = result.structuredContent.journals;
      parts.push(entry!.notes);
      offset = entry!.notes_window!.next_offset;
    }
    expect(parts.join("")).toBe(notes);
    const { contents } = await client.readResource({ uri: "redmine://issues/7/journals/81/notes" });
    expect(textContents(contents)[0]?.text).toBe(notes);
  });

  it("refuses notes_offset without exactly one journal in full", async () => {
    const { client } = await serve(routes);
    const result = await callError(client, "issue_context", { issue_id: 7, notes_offset: 10 });
    expect(texts(result)[0]).toBe(
      "Invalid input for issue_context: notes_offset needs exactly one journal id in full, and full has 0. Nothing was sent.",
    );
  });

  it("fills the budget with the newest note's window when the description is short", async () => {
    const { client } = await serve(routesOf(issueWith({ description: "Short" })));
    const result = await callOk<Issue>(client, "issues_get", {
      issue_id: 7,
      include: ["journals"],
    });
    const size = bytes(result.structuredContent);
    expect(size).toBeLessThanOrEqual(32_000);
    expect(size).toBeGreaterThan(31_000);
  });

  it("reads a note in full to its end beside a long description, with the default journals", async () => {
    const { client } = await serve(routes);
    const parts: Array<string> = [];
    let offset: number | null = 0;
    while (offset !== null) {
      const result: Called<Context> = await callOk<Context>(client, "issue_context", {
        issue_id: 7,
        full: [81],
        notes_offset: offset,
      });
      expect(bytes(result.structuredContent)).toBeLessThanOrEqual(32_000);
      const entry = result.structuredContent.journals.find((journal) => journal.id === 81);
      parts.push(entry!.notes);
      offset = entry!.notes_window!.next_offset;
      expect(parts.length).toBeLessThan(1000);
    }
    expect(parts.join("")).toBe(notes);
  });

  it("pages a description to its end beside a long newest note, each window moving on", async () => {
    const { client } = await serve(routes);
    const parts: Array<string> = [];
    let offset: number | null = 0;
    while (offset !== null) {
      const result: Called<Issue> = await callOk<Issue>(client, "issues_get", {
        issue_id: 7,
        include: ["journals"],
        description_offset: offset,
      });
      const record: Issue = result.structuredContent;
      expect(bytes(record)).toBeLessThanOrEqual(32_000);
      expect(record.journals?.[0]?.notes_window).toMatchObject({ total_length: 90_000 });
      const next: number | null = record.description_window!.next_offset;
      expect(next === null || next > offset).toBe(true);
      parts.push(record.description);
      offset = next;
      expect(parts.length).toBeLessThan(1000);
    }
    expect(parts.join("")).toBe(description);
  });

  it("returns a short description and a null one whole, with no window and no link", async () => {
    for (const short of ["Short", null]) {
      const { client } = await serve(routesOf(issueWith({ description: short })));
      const result = await callOk<Issue>(client, "issues_get", {
        issue_id: 7,
        include: ["journals"],
      });
      const record = result.structuredContent;
      expect(record.description).toBe(short);
      expect(record).not.toHaveProperty("description_window");
      expect(record.journals?.[0]?.notes_window).toMatchObject({ offset: 0, total_length: 90_000 });
      expect(links(result)).toEqual(["redmine://issues/7/journals/81/notes"]);
    }
  });

  it("returns empty notes of a journal in full with no window and no link", async () => {
    const { client } = await serve(
      routesOf(issueWith({ journals: [note(81, notes), note(82, "")] })),
    );
    const result = await callOk<Context>(client, "issue_context", {
      issue_id: 7,
      journals: 0,
      full: [81, 82],
    });
    const [long, empty] = result.structuredContent.journals;
    expect(empty).toMatchObject({ id: 82, notes: "" });
    expect(empty).not.toHaveProperty("notes_window");
    expect(long?.notes_window).toMatchObject({ offset: 0, total_length: 90_000 });
    expect(links(result)).toEqual(["redmine://issues/7/journals/81/notes"]);
  });

  it("fits several long journals in full, newest first, and pages any of them on its own", async () => {
    const ids = [81, 82, 83, 84, 85];
    const long = (id: number) => `${id} ${"p".repeat(21_000)}`;
    const { client } = await serve(
      routesOf(issueWith({ journals: ids.map((id) => note(id, long(id))) })),
    );
    const result = await callOk<Context>(client, "issue_context", {
      issue_id: 7,
      journals: 0,
      full: ids,
    });
    const page = result.structuredContent;
    expect(bytes(page)).toBeLessThanOrEqual(32_000);
    const windowed = page.journals.filter((entry) => entry.notes_window !== undefined);
    expect(windowed.map((entry) => entry.id)).toEqual(expect.arrayContaining([85]));
    expect(links(result)).toEqual(
      windowed.map((entry) => `redmine://issues/7/journals/${entry.id}/notes`).toReversed(),
    );
    for (const entry of page.journals) {
      expect(long(entry.id).startsWith(entry.notes)).toBe(true);
    }
    for (const id of ids) {
      const parts: Array<string> = [];
      let offset: number | null = 0;
      while (offset !== null) {
        const read: Called<Context> = await callOk<Context>(client, "issue_context", {
          issue_id: 7,
          journals: 0,
          full: [id],
          notes_offset: offset,
        });
        const [entry] = read.structuredContent.journals;
        parts.push(entry!.notes);
        offset = entry!.notes_window?.next_offset ?? null;
        expect(parts.length).toBeLessThan(1000);
      }
      expect(parts.join("")).toBe(long(id));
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
