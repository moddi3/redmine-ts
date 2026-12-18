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

interface Window {
  offset: number;
  next_offset: number | null;
  total_length: number;
}

interface WikiPage {
  text: string;
  text_window?: Window;
}

interface Issue {
  description: string;
  description_window?: Window;
}

interface Journals {
  journals: Array<{ details: Array<Record<string, string | null>> }>;
  journals_omitted: number;
}

interface Context {
  journals: Array<{ notes: string; notes_window?: Window }>;
}

function longText(size: number, label: string): string {
  const lines: Array<string> = [];
  for (let n = 0; lines.join("\n").length < size; n += 1) {
    lines.push(`${label} ${n}: ${"Пример текста, example text. ".repeat(n % 9)}`);
  }
  return lines.join("\n");
}

describeServers("long text in windows", (server) => {
  let client: Client;
  let tools: Array<Tool>;
  const ajv = createAjv();
  const sdk = createRedmine({ baseUrl: server.baseUrl, auth: { apiKey: server.adminKey } });
  const cleanup: Array<() => Promise<void>> = [];
  const marker = `windows-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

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
    read: (offset: number) => Promise<{ text: string; window: Window | undefined }>,
  ): Promise<{ text: string; windows: number }> {
    const parts: Array<string> = [];
    let offset: number | null = 0;
    while (offset !== null) {
      const { text, window } = await read(offset);
      expect(window?.offset).toBe(offset);
      parts.push(text);
      offset = window?.next_offset ?? null;
      expect(parts.length).toBeLessThan(100);
    }
    return { text: parts.join(""), windows: parts.length };
  }

  it("reads a 200 KB wiki page to its end through wiki_get, and the link reads it whole", async () => {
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

    let link: unknown;
    const read = await readToEnd(async (offset) => {
      const { result, structured } = await call<WikiPage>("wiki_get", {
        project_id: marker,
        wiki_page_title: title,
        text_offset: offset,
      });
      link ??= result.content.at(-1);
      return { text: structured.text, window: structured.text_window };
    });
    expect(read.text).toBe(text);
    expect(read.windows).toBeGreaterThan(5);
    expect(link).toMatchObject({
      type: "resource_link",
      uri: `redmine://projects/${marker}/wiki/${title}?version=1`,
    });
    const { contents } = await client.readResource({
      uri: `redmine://projects/${marker}/wiki/${title}?version=1`,
    });
    expect(textContents(contents)[0]?.text).toBe(text);

    await sdk.wiki.delete({ project_id: marker, wiki_page_title: title });
    await expect(sdk.wiki.get({ project_id: marker, wiki_page_title: title })).rejects.toThrow();
  });

  it("reads a long description and a long note to their ends", async () => {
    const issue = await sdk.issues.create({
      project_id: server.projectIdentifier,
      subject: `Long text ${marker}`,
      description: longText(120_000, "Step"),
    });
    cleanup.push(async () => {
      await sdk.issues.delete({ issue_id: issue.id });
    });
    await sdk.issues.update({ issue_id: issue.id, notes: longText(80_000, "Reply") });
    // Redmine stores line breaks as \r\n, and the windows show the stored text.
    const stored = await sdk.issues.get({ issue_id: issue.id, include: ["journals"] });
    const description = stored.description ?? "";
    const [journal] = stored.journals ?? [];
    const notes = journal?.notes ?? "";
    expect(description).toContain("\r\n");
    expect(notes.length).toBeGreaterThan(80_000);

    const withJournals = await call<Issue>("issues_get", {
      issue_id: issue.id,
      include: ["journals"],
    });
    expect(withJournals.structured.description_window).toMatchObject({ offset: 0 });
    expect(
      withJournals.result.content
        .slice(-2)
        .map((block) => (block.type === "resource_link" ? block.uri : block.type)),
    ).toEqual([
      `redmine://issues/${issue.id}/description`,
      `redmine://issues/${issue.id}/journals/${journal!.id}/notes`,
    ]);

    const first = await call<unknown>("issue_context", { issue_id: issue.id });
    expect(JSON.stringify(first.structured)).toContain(
      `Call issues_get with issue_id ${issue.id} for all of it.`,
    );

    const readDescription = await readToEnd(async (offset) => {
      const { structured } = await call<Issue>("issues_get", {
        issue_id: issue.id,
        description_offset: offset,
      });
      return { text: structured.description, window: structured.description_window };
    });
    expect(readDescription.text).toBe(description);

    const readNotes = await readToEnd(async (offset) => {
      const { structured } = await call<Context>("issue_context", {
        issue_id: issue.id,
        journals: 0,
        full: [journal!.id],
        notes_offset: offset,
      });
      const [entry] = structured.journals;
      return { text: entry!.notes, window: entry!.notes_window };
    });
    expect(readNotes.text).toBe(notes);

    for (const [uri, whole] of [
      [`redmine://issues/${issue.id}/description`, description],
      [`redmine://issues/${issue.id}/journals/${journal!.id}/notes`, notes],
    ] as const) {
      const { contents } = await client.readResource({ uri });
      expect(textContents(contents)[0]?.text).toBe(whole);
    }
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
