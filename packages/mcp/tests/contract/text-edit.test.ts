import { createHash } from "node:crypto";
import type { Client, Tool } from "@modelcontextprotocol/client";
import { createRedmine } from "@redmine-ts/sdk";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";
import { z } from "zod";
import { connect, texts } from "../connect.ts";
import type { ToolArgs } from "../connect.ts";
import { checkedOutput, createAjv } from "../output.ts";
import { connectTo } from "./servers.ts";
import { describeServers } from "../../../toolkit/tests/contract/env.ts";

const hashOf = (text: string): string =>
  createHash("sha256").update(text, "utf8").digest("hex").slice(0, 12);

interface Edited {
  uri: string;
  hash: string;
  total_length: number;
  diff: string;
  journal?: { id: number; note: number };
  version?: number;
  overwrote?: { diff: string };
}

const Refusal = z.looseObject({ kind: z.string() });

describeServers("text_edit", (server) => {
  let client: Client;
  let tools: Array<Tool>;
  const ajv = createAjv();
  const sdk = createRedmine({ baseUrl: server.baseUrl, auth: { apiKey: server.adminKey } });
  const cleanup: Array<() => Promise<void>> = [];
  const marker = `edit-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  beforeAll(async () => {
    client = await connectTo(server);
    tools = (await client.listTools()).tools;
  });

  afterAll(async () => {
    for (const step of cleanup.toReversed()) {
      await step().catch(() => {});
    }
  });

  async function call<T>(name: string, args: ToolArgs, on: Client = client): Promise<T> {
    const result = await on.callTool({ name, arguments: args });
    expect(result.isError, `${name}: ${texts(result).join("\n")}`).toBeFalsy();
    return checkedOutput<T>(ajv, tools, name, result.structuredContent);
  }

  async function refused(args: ToolArgs) {
    const result = await client.callTool({ name: "text_edit", arguments: args });
    expect(result.isError).toBe(true);
    return Refusal.parse(JSON.parse(texts(result)[1] ?? "{}"));
  }

  const readHash = async (uri: string) =>
    (await call<{ range: { hash: string } }>("text_read", { uri })).range.hash;

  async function issueWith(description: string) {
    const issue = await sdk.issues.create({
      project_id: server.projectIdentifier,
      subject: `Text edit ${marker}`,
      description,
    });
    cleanup.push(async () => {
      await sdk.issues.delete({ issue_id: issue.id });
    });
    return issue.id;
  }

  async function wikiWith(text: string) {
    const identifier = `${marker}-${Math.random().toString(36).slice(2, 6)}`;
    const project = await sdk.projects.create({
      name: identifier,
      identifier,
      enabled_module_names: ["wiki"],
    });
    cleanup.push(async () => {
      await sdk.projects.delete({ project_id: project.id });
    });
    await sdk.wiki.update({ project_id: identifier, wiki_page_title: "Install", text });
    return { identifier, uri: `redmine://projects/${identifier}/wiki/Install` };
  }

  it("edits a CRLF description by LF old text, adds the comment, and returns the hash text_read gives", async () => {
    const id = await issueWith("Steps:\n1. Open the page\n2. Click Save\n3. See the error");
    const uri = `redmine://issues/${id}/description`;
    const { issue } = await call<{ issue: { description_hash: string } }>("issue_context", {
      issue_id: id,
    });
    const result = await call<Edited>("text_edit", {
      uri,
      hash: issue.description_hash,
      edits: [
        { old: "1. Open the page\n2. Click Save", new: "1. Open the form\n2. Click Save twice" },
      ],
      comment: "Clearer steps",
    });
    const stored = await sdk.issues.get({ issue_id: id, include: ["journals"] });
    expect(stored.description).toBe(
      "Steps:\r\n1. Open the form\r\n2. Click Save twice\r\n3. See the error",
    );
    const journal = stored.journals?.at(-1);
    expect(journal?.notes).toBe("Clearer steps");
    expect(result).toMatchObject({
      uri,
      hash: await readHash(uri),
      total_length: stored.description?.length,
      journal: { id: journal?.id, note: 1 },
    });
    expect(result.hash).toBe(hashOf(stored.description ?? ""));
    expect(result.diff).toContain("- 1. Open the page\n- 2. Click Save\n+ 1. Open the form");
    expect(result).not.toHaveProperty("overwrote");

    const again = await call<Edited>("text_edit", {
      uri,
      hash: result.hash,
      edits: [{ old: "error", new: "warning" }],
    });
    expect(again.hash).toBe(await readHash(uri));
  });

  it("edits a description that holds the server's own key elsewhere, and Redmine keeps the key", async () => {
    const hidden = "[hidden by @redmine-ts/toolkit]";
    const id = await issueWith(`Config:\napi_key: ${server.adminKey}\nport: 80`);
    const uri = `redmine://issues/${id}/description`;
    const { issue } = await call<{ issue: { description: string; description_hash: string } }>(
      "issue_context",
      { issue_id: id },
    );
    expect(issue.description).toBe(`Config:\r\napi_key: ${hidden}\r\nport: 80`);
    const refusal = await refused({
      uri,
      hash: issue.description_hash,
      edits: [{ old: "api_key: [hidden", new: "token: [hidden" }],
    });
    expect(refusal.kind).toBe("invalid_input");
    const result = await call<Edited>("text_edit", {
      uri,
      hash: issue.description_hash,
      edits: [{ old: "port: 80", new: "port: 8080" }],
    });
    expect(result.diff).toBe(`@@ line 2 @@\n  api_key: ${hidden}\n- port: 80\n+ port: 8080`);
    expect(result.hash).toBe(await readHash(uri));
    expect(JSON.stringify(result).includes(server.adminKey)).toBe(false);
    // Compared as booleans, so that a failure never prints the key.
    const stored = (await sdk.issues.get({ issue_id: id })).description;
    expect(stored === `Config:\r\napi_key: ${server.adminKey}\r\nport: 8080`).toBe(true);
  });

  it("edits a journal's notes, a line break added included, with no journal in the result", async () => {
    const id = await issueWith("Notes host");
    await sdk.issues.update({ issue_id: id, notes: "One line" });
    const [journal] = (await sdk.issues.get({ issue_id: id, include: ["journals"] })).journals;
    const uri = `redmine://issues/${id}/journals/${journal!.id}/notes`;
    const read = await call<{ journals: Array<{ notes_hash: string }> }>("issues_get", {
      issue_id: id,
      include: ["journals"],
    });
    const result = await call<Edited>("text_edit", {
      uri,
      hash: read.journals[0]!.notes_hash,
      edits: [{ old: "One line", new: "One line\nand another" }],
    });
    const [after] = (await sdk.issues.get({ issue_id: id, include: ["journals"] })).journals;
    expect(after?.notes?.replaceAll("\r\n", "\n")).toBe("One line\nand another");
    expect(result.hash).toBe(await readHash(uri));
    expect(result).not.toHaveProperty("journal");
    expect(result).not.toHaveProperty("version");
  });

  it("edits a wiki page, sends the comment as the version's, and names the new version", async () => {
    const { identifier, uri } = await wikiWith("Install\nRun the installer");
    const page = await call<{ text_hash: string; version: number }>("wiki_get", {
      project_id: identifier,
      wiki_page_title: "Install",
    });
    expect(page.version).toBe(1);
    const result = await call<Edited>("text_edit", {
      uri,
      hash: page.text_hash,
      edits: [{ old: "Run the installer", new: "Run the installer as admin\nThen restart" }],
      comment: "Admin rights",
    });
    const stored = await sdk.wiki.get({ project_id: identifier, wiki_page_title: "Install" });
    expect(stored.version).toBe(2);
    expect(stored.comments).toBe("Admin rights");
    expect(stored.text.replaceAll("\r\n", "\n")).toBe(
      "Install\nRun the installer as admin\nThen restart",
    );
    expect(result).toMatchObject({ uri: `${uri}?version=2`, version: 2 });
    expect(result.hash).toBe(await readHash(`${uri}?version=2`));
  });

  it("refuses an old that is missing, one that occurs twice, and a count that does not match, and writes nothing", async () => {
    const id = await issueWith("save\nthen\nsave\nthen\nsave");
    const uri = `redmine://issues/${id}/description`;
    const hash = await readHash(uri);
    expect(
      await refused({
        uri,
        hash,
        edits: [
          { old: "then\nsave", new: "x", count: 2 },
          { old: "sav x", new: "y" },
        ],
      }),
    ).toMatchObject({ kind: "edit_not_found", edit: 1, closest: "@@ line 1 @@\n  save" });
    expect(await refused({ uri, hash, edits: [{ old: "then", new: "now" }] })).toMatchObject({
      kind: "edit_ambiguous",
      edit: 0,
      lines: [2, 4],
    });
    expect(
      await refused({ uri, hash, edits: [{ old: "save", new: "keep", count: 2 }] }),
    ).toMatchObject({ kind: "edit_count_mismatch", edit: 0, lines: [1, 3, 5] });
    await call("text_edit", { uri, hash, edits: [{ old: "save", new: "keep", count: 3 }] });
    const stored = await sdk.issues.get({ issue_id: id, include: ["journals"] });
    expect(stored.description).toBe("keep\r\nthen\r\nkeep\r\nthen\r\nkeep");
    expect(stored.journals).toHaveLength(1);
  });

  it("refuses a stale hash with text_changed and leaves the description as the other save left it", async () => {
    const id = await issueWith("Version one");
    const uri = `redmine://issues/${id}/description`;
    const hash = await readHash(uri);
    await sdk.issues.update({ issue_id: id, description: "Version two" });
    expect(await refused({ uri, hash, edits: [{ old: "one", new: "1" }] })).toEqual({
      kind: "text_changed",
      uri,
      hash: hashOf("Version two"),
    });
    expect((await sdk.issues.get({ issue_id: id })).description).toBe("Version two");
  });

  it("refuses with text_changed when the wiki page changed between the read and the edit, as Redmine answers 409", async () => {
    const { identifier, uri } = await wikiWith("Install\nRun the installer");
    const page = await call<{ text_hash: string; version: number }>("wiki_get", {
      project_id: identifier,
      wiki_page_title: "Install",
    });
    await sdk.wiki.update({
      project_id: identifier,
      wiki_page_title: "Install",
      text: "Install\nRun the new installer",
    });
    expect(
      await refused({
        uri: `${uri}?version=${page.version}`,
        hash: page.text_hash,
        edits: [{ old: "Install", new: "Setup" }],
      }),
    ).toMatchObject({ kind: "text_changed", uri: `${uri}?version=1` });
    const stored = await sdk.wiki.get({ project_id: identifier, wiki_page_title: "Install" });
    expect(stored).toMatchObject({ version: 2 });
    expect(stored.text.replaceAll("\r\n", "\n")).toBe("Install\nRun the new installer");
  });

  it("reports a description save that landed between its read and its write as overwrote", async () => {
    const id = await issueWith("a\nb\nc");
    const uri = `redmine://issues/${id}/description`;
    const hash = await readHash(uri);
    let raced = false;
    // Lands another save just before text_edit's PUT reaches Redmine, after its GET compared the hash.
    const racing: typeof fetch = async (input, init) => {
      const request = new Request(input, init);
      if (
        !raced &&
        request.method === "PUT" &&
        new URL(request.url).pathname.endsWith(`/issues/${id}.json`)
      ) {
        raced = true;
        await sdk.issues.update({ issue_id: id, description: "a\nb\nc\nd from someone else" });
      }
      return fetch(request);
    };
    const racer = await connect(
      {
        baseUrl: server.baseUrl,
        auth: { apiKey: server.adminKey },
        version: server.version,
        fetch: racing,
      },
      {},
    );
    const result = await call<Edited>(
      "text_edit",
      { uri, hash, edits: [{ old: "b", new: "B" }] },
      racer,
    );
    expect(raced).toBe(true);
    const stored = await sdk.issues.get({ issue_id: id, include: ["journals"] });
    expect(stored.description).toBe("a\r\nB\r\nc");
    expect(result.overwrote?.diff).toBe("@@ line 3 @@\n  c\n+ d from someone else");
    expect(result.journal?.id).toBe(stored.journals?.at(-1)?.id);
  });
});
