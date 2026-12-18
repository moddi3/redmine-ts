import { createHash } from "node:crypto";
import type { Client, Tool } from "@modelcontextprotocol/client";
import { createRedmine } from "@redmine-ts/sdk";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";
import { textContents, texts } from "../connect.ts";
import type { ToolArgs } from "../connect.ts";
import { checkedOutput, createAjv } from "../output.ts";
import { connectTo } from "./servers.ts";
import { describeServers } from "../../../toolkit/tests/contract/env.ts";

const BUDGET = 32_000;

const bytes = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length;

const hashOf = (text: string): string =>
  createHash("sha256").update(text, "utf8").digest("hex").slice(0, 12);

interface Range {
  offset: number;
  next_offset: number | null;
  total_length: number;
  remaining: number;
  uri: string;
  hash: string;
}

interface WikiPage {
  text: string;
  text_range?: Range;
  text_hash?: string;
}

interface Issue {
  description: string;
  description_range?: Range;
  description_hash?: string;
  journals?: Array<{ id: number; notes: string; notes_range?: Range; notes_hash?: string }>;
}

interface Read {
  uri: string;
  text: string;
  range: Range;
}

interface Journals {
  journals: Array<{ details: Array<Record<string, string | null>> }>;
  journals_omitted: number;
}

function longText(size: number, label: string): string {
  const lines: Array<string> = [];
  for (let n = 0; lines.join("\n").length < size; n += 1) {
    lines.push(`${label} ${n}: ${"Пример текста, example text. ".repeat(n % 9)}`);
  }
  return lines.join("\n");
}

describeServers("long text in ranges", (server) => {
  let client: Client;
  let tools: Array<Tool>;
  const ajv = createAjv();
  const sdk = createRedmine({ baseUrl: server.baseUrl, auth: { apiKey: server.adminKey } });
  const cleanup: Array<() => Promise<void>> = [];
  const marker = `ranges-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  beforeAll(async () => {
    client = await connectTo(server);
    tools = (await client.listTools()).tools;
  });

  afterAll(async () => {
    for (const step of cleanup.toReversed()) {
      await step().catch(() => {});
    }
  });

  async function call<T>(name: string, args: ToolArgs) {
    const result = await client.callTool({ name, arguments: args });
    expect(result.isError, `${name}: ${texts(result).join("\n")}`).toBeFalsy();
    const structured = checkedOutput<T>(ajv, tools, name, result.structuredContent);
    expect(bytes(structured)).toBeLessThanOrEqual(BUDGET);
    return { result, structured };
  }

  async function readToEnd(
    uri: string,
    from: { offset: number; hash?: string } = { offset: 0 },
  ): Promise<{ text: string; parts: number; hash: string }> {
    const parts: Array<Read> = [];
    let offset: number | null = from.offset;
    while (offset !== null) {
      const hash = parts[0]?.range.hash ?? from.hash;
      const { structured }: { structured: Read } = await call<Read>("text_read", {
        uri,
        offset,
        ...(hash === undefined ? {} : { hash }),
      });
      expect(structured.range).toMatchObject({
        offset,
        uri,
        remaining:
          structured.range.total_length -
          (structured.range.next_offset ?? structured.range.total_length),
      });
      parts.push(structured);
      offset = structured.range.next_offset;
      expect(parts.length).toBeLessThan(100);
    }
    expect(parts.at(-1)?.range.remaining).toBe(0);
    expect(new Set(parts.map((part) => part.range.hash)).size).toBe(1);
    return {
      text: parts.map((part) => part.text).join(""),
      parts: parts.length,
      hash: parts[0]!.range.hash,
    };
  }

  async function continueRange(text: string, range: Range) {
    expect(range.next_offset).not.toBeNull();
    const rest = await readToEnd(range.uri, { offset: range.next_offset!, hash: range.hash });
    expect(rest.hash).toBe(range.hash);
    return text + rest.text;
  }

  async function wholeResource(uri: string) {
    const { contents } = await client.readResource({ uri });
    return textContents(contents)[0];
  }

  it("reads a 200 KB wiki page to its end through text_read, and the link reads it whole", async () => {
    const project = await sdk.projects.create({
      name: marker,
      identifier: marker,
      enabled_module_names: ["wiki"],
    });
    cleanup.push(async () => {
      await sdk.projects.delete({ project_id: project.id });
    });
    const title = "Long_page";
    const text = longText(200_000, "Line");
    expect(new TextEncoder().encode(text).length).toBeGreaterThan(200_000);
    await sdk.wiki.update({ project_id: marker, wiki_page_title: title, text });
    cleanup.push(async () => {
      await sdk.wiki.delete({ project_id: marker, wiki_page_title: title });
    });

    const uri = `redmine://projects/${marker}/wiki/${title}?version=1`;
    const { result, structured } = await call<WikiPage>("wiki_get", {
      project_id: marker,
      wiki_page_title: title,
    });
    expect(structured.text_range).toMatchObject({ offset: 0, uri });
    expect(result.content.at(-1)).toMatchObject({ type: "resource_link", uri });
    const read = await readToEnd(structured.text_range!.uri);
    expect(read.text).toBe(text);
    expect(read.parts).toBeGreaterThan(5);
    expect(read.hash).toBe(structured.text_range!.hash);
    expect(await continueRange(structured.text, structured.text_range!)).toBe(text);
    expect((await wholeResource(uri))?.text).toBe(text);

    await sdk.wiki.delete({ project_id: marker, wiki_page_title: title });
    await expect(sdk.wiki.get({ project_id: marker, wiki_page_title: title })).rejects.toThrow();
  });

  it("reads a long description, a long note, the journal and a text attachment to their ends", async () => {
    const issue = await sdk.issues.create({
      project_id: server.projectIdentifier,
      subject: `Long text ${marker}`,
      description: longText(120_000, "Step"),
    });
    cleanup.push(async () => {
      await sdk.issues.delete({ issue_id: issue.id });
    });
    const log = longText(60_000, "[build]");
    await sdk.issues.update({
      issue_id: issue.id,
      subject: `Long text ${marker}, with a log`,
      notes: longText(80_000, "Reply"),
      uploads: [
        { file: new TextEncoder().encode(log), filename: "build.log", content_type: "text/plain" },
      ],
    });
    // Redmine stores line breaks in text fields as \r\n, and the ranges show the stored text.
    const stored = await sdk.issues.get({
      issue_id: issue.id,
      include: ["journals", "attachments"],
    });
    const description = stored.description ?? "";
    const [journal] = stored.journals ?? [];
    const notes = journal?.notes ?? "";
    const [file] = stored.attachments ?? [];
    expect(description).toContain("\r\n");
    expect(notes.length).toBeGreaterThan(80_000);
    expect(file?.filename).toBe("build.log");

    const descriptionUri = `redmine://issues/${issue.id}/description`;
    const notesUri = `redmine://issues/${issue.id}/journals/${journal!.id}/notes`;
    const withJournals = await call<Issue>("issues_get", {
      issue_id: issue.id,
      include: ["journals"],
    });
    expect(withJournals.structured.description_range).toMatchObject({
      offset: 0,
      uri: descriptionUri,
    });
    expect(withJournals.structured.journals?.[0]?.notes_range).toMatchObject({
      offset: 0,
      uri: notesUri,
    });
    expect(
      withJournals.result.content
        .slice(-2)
        .map((block) => (block.type === "resource_link" ? block.uri : block.type)),
    ).toEqual([descriptionUri, notesUri]);
    const { description_range, journals } = withJournals.structured;
    expect(await continueRange(withJournals.structured.description, description_range!)).toBe(
      description,
    );
    expect(await continueRange(journals![0]!.notes, journals![0]!.notes_range!)).toBe(notes);

    const context = await call<{ issue: Issue; journals: NonNullable<Issue["journals"]> }>(
      "issue_context",
      { issue_id: issue.id },
    );
    const {
      issue: shown,
      journals: [note],
    } = context.structured;
    for (const [part, whole] of [
      [shown.description, description],
      [note!.notes, notes],
    ] as const) {
      expect(whole.startsWith(part)).toBe(true);
      expect(part.endsWith("\n")).toBe(true);
      expect(bytes(part)).toBeLessThanOrEqual(32_000 / 8);
      expect(bytes(part)).toBeGreaterThan(32_000 / 16);
    }
    expect(shown.description_range).toMatchObject({
      offset: 0,
      next_offset: shown.description.length,
      uri: descriptionUri,
      hash: description_range!.hash,
    });
    expect(note?.notes_range).toMatchObject({
      offset: 0,
      next_offset: note!.notes.length,
      uri: notesUri,
    });
    expect(await continueRange(shown.description, shown.description_range!)).toBe(description);
    expect(await continueRange(note!.notes, note!.notes_range!)).toBe(notes);

    for (const [uri, whole, hash] of [
      [descriptionUri, description, withJournals.structured.description_range!.hash],
      [notesUri, notes, withJournals.structured.journals![0]!.notes_range!.hash],
      [`redmine://attachments/${file!.id}`, log, hashOf(log)],
    ] as const) {
      const read = await readToEnd(uri);
      expect(read.text).toBe(whole);
      expect(read.parts).toBeGreaterThan(1);
      expect(read.hash).toBe(hash);
      expect((await wholeResource(uri))?.text).toBe(whole);
    }

    const journalUri = `redmine://issues/${issue.id}/journals/${journal!.id}`;
    const markdown = await wholeResource(journalUri);
    expect(markdown?.mimeType).toBe("text/markdown");
    expect(markdown?.text).toContain(`#note-1`);
    expect(markdown?.text).toContain(
      `- Subject: Long text ${marker} → Long text ${marker}, with a log`,
    );
    expect(markdown?.text).toContain("- File: none → build.log");
    expect(markdown?.text).toContain("> Reply 0:\n> Reply 1: ");
    expect(markdown?.text).not.toContain("text_read");
    expect((await readToEnd(journalUri)).text).toBe(markdown?.text);
  });

  it("names a whole description, note and wiki page with the hash text_read gives for the stored text", async () => {
    const issue = await sdk.issues.create({
      project_id: server.projectIdentifier,
      subject: `Whole text ${marker}`,
      description: "First line\nSecond line",
    });
    cleanup.push(async () => {
      await sdk.issues.delete({ issue_id: issue.id });
    });
    await sdk.issues.update({ issue_id: issue.id, notes: "A note\non two lines" });
    const [journal] = (await sdk.issues.get({ issue_id: issue.id, include: ["journals"] }))
      .journals;
    const descriptionUri = `redmine://issues/${issue.id}/description`;
    const notesUri = `redmine://issues/${issue.id}/journals/${journal!.id}/notes`;
    const hashAt = async (uri: string) =>
      (await call<Read>("text_read", { uri })).structured.range.hash;
    const [descriptionHash, notesHash] = [await hashAt(descriptionUri), await hashAt(notesUri)];
    expect(descriptionHash).toBe(hashOf("First line\r\nSecond line"));

    const { structured: record } = await call<Issue>("issues_get", {
      issue_id: issue.id,
      include: ["journals"],
    });
    expect(record).not.toHaveProperty("description_range");
    expect(record.description_hash).toBe(descriptionHash);
    expect(record.journals?.[0]?.notes_hash).toBe(notesHash);

    const { structured: context } = await call<{
      issue: Issue;
      journals: NonNullable<Issue["journals"]>;
    }>("issue_context", { issue_id: issue.id });
    expect(context.issue.description_hash).toBe(descriptionHash);
    expect(context.journals[0]?.notes_hash).toBe(notesHash);

    const project = await sdk.projects.create({
      name: `${marker}-whole`,
      identifier: `${marker}-whole`,
      enabled_module_names: ["wiki"],
    });
    cleanup.push(async () => {
      await sdk.projects.delete({ project_id: project.id });
    });
    await sdk.wiki.update({
      project_id: project.identifier,
      wiki_page_title: "Short_page",
      text: "Install\nRun it",
    });
    const { structured: page } = await call<WikiPage>("wiki_get", {
      project_id: project.identifier,
      wiki_page_title: "Short_page",
    });
    expect(page).not.toHaveProperty("text_range");
    expect(page.text_hash).toBe(
      await hashAt(`redmine://projects/${project.identifier}/wiki/Short_page?version=1`),
    );
  });

  it("returns a 400 KB log from attachments_download as a first range that text_read pages to its end, and its end with from_end", async () => {
    const issue = await sdk.issues.create({
      project_id: server.projectIdentifier,
      subject: `Long log ${marker}`,
    });
    cleanup.push(async () => {
      await sdk.issues.delete({ issue_id: issue.id });
    });
    const log = longText(400_000, "[server]");
    await sdk.issues.update({
      issue_id: issue.id,
      uploads: [
        { file: new TextEncoder().encode(log), filename: "server.log", content_type: "text/plain" },
      ],
    });
    const [file] = (await sdk.issues.get({ issue_id: issue.id, include: ["attachments"] }))
      .attachments;
    expect(file!.filesize).toBeGreaterThan(400_000);

    const uri = `redmine://attachments/${file!.id}`;
    const { result, structured } = await call<{ text: string; text_range?: Range }>(
      "attachments_download",
      { attachment_id: file!.id },
    );
    expect(structured.text_range).toMatchObject({
      offset: 0,
      total_length: log.length,
      uri,
      hash: hashOf(log),
    });
    expect(result.content.at(-1)).toMatchObject({ type: "resource_link", uri });
    expect(await continueRange(structured.text, structured.text_range!)).toBe(log);

    const { structured: last } = await call<Read>("text_read", { uri, from_end: true });
    expect(last.range).toMatchObject({
      next_offset: null,
      total_length: log.length,
      remaining: 0,
      uri,
      hash: structured.text_range!.hash,
    });
    expect(last.text).toBe(log.slice(last.range.offset));
    expect(last.range.offset).toBeGreaterThan(0);
    expect(log[last.range.offset - 1]).toBe("\n");
  });

  it("returns description edits in issues_get as line diffs, much smaller than the raw values", async () => {
    const text = longText(6000, "Step").split("\n");
    const issue = await sdk.issues.create({
      project_id: server.projectIdentifier,
      subject: `Edited description ${marker}`,
      description: text.join("\n"),
    });
    cleanup.push(async () => {
      await sdk.issues.delete({ issue_id: issue.id });
    });
    const edits = 8;
    for (let edit = 1; edit <= edits; edit += 1) {
      const at = edit * 4;
      text.splice(at, 1, `Step ${at}: edit ${edit}`);
      await sdk.issues.update({ issue_id: issue.id, description: text.join("\n") });
    }

    const raw = await sdk.issues.get({ issue_id: issue.id, include: ["journals"] });
    const { structured } = await call<Journals>("issues_get", {
      issue_id: issue.id,
      include: ["journals"],
    });
    expect(structured.journals_omitted).toBe(0);
    const details = structured.journals.flatMap((journal) => journal.details);
    expect(details).toHaveLength(edits);
    for (const [n, detail] of details.entries()) {
      expect(detail).toEqual({
        property: "attr",
        name: "description",
        diff: expect.stringContaining(`\n+ Step ${(n + 1) * 4}: edit ${n + 1}\n`),
      });
    }
    expect(bytes(raw.journals)).toBeGreaterThan(100_000);
    expect(bytes(structured.journals)).toBeLessThan(bytes(raw.journals) / 15);
    expect(bytes(structured)).toBeLessThan(bytes(raw) / 5);

    await sdk.issues.delete({ issue_id: issue.id });
    await expect(sdk.issues.get({ issue_id: issue.id })).rejects.toThrow();
  });
});
