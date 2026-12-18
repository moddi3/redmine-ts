import { tmpdir } from "node:os";
import { TOOL_GROUPS } from "@redmine-ts/toolkit";
import { describe, expect, it } from "vite-plus/test";
import { parseCli } from "../../src/config.ts";
import { createRedmineMcpHandler } from "../../src/http.ts";
import { createRedmineMcpServer } from "../../src/server.ts";
import { texts } from "../connect.ts";
import { json, sent, serve } from "./harness.ts";

const TOOL_NAMES: ReadonlySet<string> = new Set([...TOOL_GROUPS.values()].flat());

const env = {
  REDMINE_URL: "https://tracker.example.com/redmine",
  REDMINE_API_KEY: "0d1e2a3d4b5e6e7f8a9b0c1d2e3f4a5b6c7d8e9f",
};

const ISSUES_AND_TIME_ENTRIES = [
  "text_read",
  "issues_list",
  "issues_create",
  "issues_delete_many",
  "issues_get",
  "issues_update",
  "issues_delete",
  "issues_add_watcher",
  "issues_remove_watcher",
  "time_entries_list",
  "time_entries_create",
  "time_entries_get",
  "time_entries_update",
  "time_entries_delete",
  "time_entries_delete_many",
];

const names = async (tools: ReadonlyArray<string>, access?: "read-only") => {
  const { client } = await serve({}, access === undefined ? {} : { access }, { tools });
  return (await client.listTools()).tools.map((tool) => tool.name);
};

describe("the tools setting", () => {
  it("lists only the tools of the groups it names", async () => {
    expect(await names(["issues", "time_entries"])).toEqual(ISSUES_AND_TIME_ENTRIES);
  });

  it("takes tool names beside groups, and lists the workflow tools first", async () => {
    expect(await names(["issues_get", "workflow"])).toEqual([
      "issue_context",
      "text_read",
      "text_edit",
      "reference_data",
      "people_find",
      "issues_transition",
      "issues_propose_update",
      "issues_apply_update",
      "attachments_upload",
      "attachments_download",
      "raw_request",
      "issues_get",
    ]);
  });

  it("adds text_read when it lists a tool that returns ranges, and only then", async () => {
    expect(await names(["issues_get"])).toEqual(["text_read", "issues_get"]);
    expect(await names(["wiki"])).toEqual(["text_read", ...TOOL_GROUPS.get("wiki")!]);
    expect(await names(["issue_context"])).toEqual(["issue_context", "text_read"]);
    expect(await names(["attachments_download"])).toEqual(["text_read", "attachments_download"]);
    expect(await names(["time_entries"])).not.toContain("text_read");
    expect(await names(["issues_list"])).toEqual(["issues_list"]);
    expect(await names(["text_read"])).toEqual(["text_read"]);
    const workflow = await names(["workflow"]);
    expect(workflow.filter((name) => name === "text_read")).toHaveLength(1);
    expect(workflow).toEqual((await names(["workflow", "issues_get"])).slice(0, -1));
  });

  it("calls text_read when it was added for a tool that returns ranges", async () => {
    const { client } = await serve(
      {
        "GET /projects/web/wiki/Big/3.json": () =>
          json({ wiki_page: { title: "Big", text: "Short page", version: 3 } }),
      },
      {},
      { tools: ["wiki_get"] },
    );
    const read = await client.callTool({
      name: "text_read",
      arguments: { uri: "redmine://projects/web/wiki/Big?version=3" },
    });
    expect(read.isError).toBeFalsy();
    expect(read.structuredContent).toMatchObject({ text: "Short page" });
  });

  it("refuses a call to a tool it leaves out, naming the setting and the tool's group", async () => {
    const { client, seen } = await serve(
      { "GET /issues/1.json": () => json({ issue: { id: 1 } }) },
      {},
      { tools: ["issues", "time_entries"] },
    );
    const refused = await client.callTool({ name: "issue_context", arguments: { issue_id: 1 } });
    expect(refused.isError).toBe(true);
    expect(texts(refused)[0]).toBe(
      "issue_context is in the workflow group, which the tools option leaves out. Nothing was sent. Add workflow or issue_context to that option to use it. redmine-mcp reads that option from REDMINE_MCP_TOOLS or --tools.",
    );
    expect(JSON.parse(texts(refused)[1]!)).toEqual({
      kind: "not_listed",
      tool: "issue_context",
      group: "workflow",
    });
    expect(seen).toEqual([]);
  });

  it("names its own settings in the refusals that the toolkit words by option", async () => {
    const { client } = await serve({ "GET /issues/1.json": () => json({ errors: [] }, 401) });
    const plugin = await client.callTool({
      name: "checklists_update",
      arguments: { issue_id: 1, add: [{ subject: "A" }] },
    });
    expect(texts(plugin)[0]).toBe(
      "checklists_update needs the checklists plugin, which the plugins option leaves out. Nothing was sent. redmine-mcp reads that option from REDMINE_MCP_PLUGINS or --plugins.",
    );
    const unauthorized = await client.callTool({ name: "issues_get", arguments: { issue_id: 1 } });
    expect(texts(unauthorized)[0]).toBe(
      "Redmine rejected the credentials (401). Check the API key or token in auth. For this server, check REDMINE_API_KEY, or the X-Redmine-API-Key header over HTTP; over OAuth, the sign-in was revoked in Redmine, so sign in again.",
    );
  });

  it("only removes tools: the access mode still hides and refuses writes in the groups it names", async () => {
    expect(await names(["issues"], "read-only")).toEqual([
      "text_read",
      "issues_list",
      "issues_get",
    ]);
    const { client, seen } = await serve({}, { access: "read-only" }, { tools: ["issues"] });
    const write = await client.callTool({ name: "issues_delete", arguments: { issue_id: 1 } });
    expect(texts(write)[0]).toContain('which the "read-only" access mode refuses');
    expect(sent(seen)).toEqual([]);
  });

  it("leaves sentences about tools it leaves out from the instructions", async () => {
    const instructions = async (tools?: ReadonlyArray<string>) => {
      const { client } = await serve({}, {}, tools === undefined ? {} : { tools });
      return client.getInstructions() ?? "";
    };
    const every = await instructions();
    const issues = await instructions(["issues", "time_entries"]);
    const workflow = await instructions(["workflow"]);
    expect(every).toMatch(
      /^Redmine issue tracker: workflow tools, plus one tool per REST operation such as issues_list\. Access: full/,
    );
    expect(issues).toMatch(
      /^Redmine issue tracker: one tool per REST operation such as issues_list\. Access: full/,
    );
    expect(workflow).toMatch(/^Redmine issue tracker: workflow tools\. Access: full/);
    for (const tool of ["issue_context", "reference_data", "people_find", "raw_request"]) {
      expect(every).toContain(tool);
      expect(issues).not.toContain(tool);
    }
    expect(issues).not.toContain("users_list");
    expect(issues).toContain("issues_list items carry only");
    expect(issues).toContain("Inputs take ids, not names.");
    expect(workflow).not.toContain("issues_list");
    expect(workflow).toContain("call issue_context first");
    expect(issues).toContain("come in ranges, and their <field>_range continues with text_read");
    expect(await instructions(["time_entries"])).not.toContain("come in ranges");
    for (const [text, selected] of [
      [issues, ISSUES_AND_TIME_ENTRIES],
      [workflow, TOOL_GROUPS.get("workflow")!],
    ] as const) {
      const named = (text.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? []).filter((word) =>
        TOOL_NAMES.has(word),
      );
      expect(named.filter((name) => !selected.includes(name))).toEqual([]);
    }
  });

  it("keeps each listed tool's sentence when it selects part of the tools a sentence could name", async () => {
    const instructions = async (tools: ReadonlyArray<string>, admin?: boolean) => {
      const { client } = await serve({}, {}, { tools, admin });
      return client.getInstructions() ?? "";
    };
    const issues = await instructions(["issues"]);
    expect(issues).toContain(
      "issues_get with journals stops there too and returns journals_before for the older ones.",
    );
    expect(issues).not.toContain("issue_context stops");
    expect(issues).not.toContain("admin key");
    const groups = await instructions(["groups"]);
    expect(groups).toContain('Tools whose description says "Needs an admin key" answer 403');
    expect(await instructions(["groups"], false)).not.toContain("admin key");
    const upload = await instructions(["attachments_upload"]);
    expect(upload).toContain("attachments_upload carries a file to Redmine.");
    expect(upload).not.toContain("attachments_download");
  });

  it("names at most one tool in each sentence of the instructions", async () => {
    const { client } = await serve({});
    const sentences = (client.getInstructions() ?? "").split(/(?<=\.)\s+/);
    const crowded = sentences.filter(
      (sentence) =>
        (sentence.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? []).filter((word) => TOOL_NAMES.has(word))
          .length > 1,
    );
    expect(crowded).toEqual([]);
  });

  it("refuses an unknown name when the server is created, listing the groups", () => {
    const create = (tools: ReadonlyArray<string>) => () =>
      createRedmineMcpServer({ baseUrl: "http://redmine.test", auth: { apiKey: "k" } }, { tools });
    expect(create(["issues", "wikis"])).toThrow(
      `tools names "wikis", which is neither a group nor a tool. The groups are ${[...TOOL_GROUPS.keys()].join(", ")}.`,
    );
    expect(create(["issues_lst"])).toThrow(
      `The issues tools are ${TOOL_GROUPS.get("issues")!.join(", ")}.`,
    );
    expect(create([])).toThrow("tools names no group or tool");
  });
});

describe("REDMINE_MCP_TOOLS and --tools", () => {
  it("select tools over stdio and HTTP", () => {
    expect(parseCli([], { ...env, REDMINE_MCP_TOOLS: " issues_get , wiki ," })).toMatchObject({
      kind: "serve",
      tools: ["issues_get", ...TOOL_GROUPS.get("wiki")!],
    });
    expect(parseCli(["--http", "--tools", "issues_get"], env)).toMatchObject({
      kind: "http",
      options: { tools: ["issues_get"] },
    });
    expect(parseCli([], { ...env, REDMINE_MCP_TOOLS: " " })).not.toHaveProperty("tools");
  });

  it("list text_read with a tool that returns ranges, also when both are set", async () => {
    const one = parseCli([], { ...env, REDMINE_MCP_TOOLS: "issues_get" });
    expect(one).toMatchObject({ kind: "serve", tools: ["issues_get"] });
    expect(await names(one.kind === "serve" ? (one.tools ?? []) : [])).toEqual([
      "text_read",
      "issues_get",
    ]);
    const both = parseCli(["--tools", "wiki"], {
      ...env,
      REDMINE_MCP_TOOLS: "wiki_get,time_entries",
    });
    expect(both).toMatchObject({ kind: "serve", tools: ["wiki_get"] });
    expect(await names(both.kind === "serve" ? (both.tools ?? []) : [])).toEqual([
      "text_read",
      "wiki_get",
    ]);
  });

  it("list only the tools both select when both are set", () => {
    expect(
      parseCli(["--tools", "issues", "--tools", "workflow"], {
        ...env,
        REDMINE_MCP_TOOLS: "issues_get,time_entries,issue_context",
      }),
    ).toMatchObject({ kind: "serve", tools: ["issues_get", "issue_context"] });
    expect(parseCli(["--tools", "wiki"], { ...env, REDMINE_MCP_TOOLS: "issues" })).toEqual({
      kind: "error",
      message: "REDMINE_MCP_TOOLS and --tools have no tool in common",
    });
  });

  it("stop the server at start when the access mode or version lists none of the tools they select", () => {
    expect(
      parseCli(["--read-only"], { ...env, REDMINE_MCP_TOOLS: "issues_delete,time_entries_create" }),
    ).toEqual({
      kind: "error",
      message: 'REDMINE_MCP_TOOLS selects no tool that the "read-only" access mode lists',
    });
    expect(
      parseCli(["--http", "--tools", "groups_remove_users"], { ...env, REDMINE_VERSION: "6.1" }),
    ).toEqual({
      kind: "error",
      message: '--tools selects no tool that the "full" access mode lists for Redmine 6.1',
    });
    expect(parseCli([], { ...env, REDMINE_MCP_TOOLS: "attachments_save" })).toEqual({
      kind: "error",
      message:
        "REDMINE_MCP_TOOLS selects no tool that is listed without a files directory, which attachments_save needs. Set one with REDMINE_MCP_FILES_DIR.",
    });
    expect(parseCli(["--http"], { ...env, REDMINE_MCP_TOOLS: "attachments_save" })).toEqual({
      kind: "error",
      message:
        "REDMINE_MCP_TOOLS selects no tool that is listed without a files directory, which attachments_save needs. Over HTTP the server serves no local files.",
    });
    expect(() =>
      createRedmineMcpHandler({ baseUrl: "http://redmine.test", tools: ["attachments_save"] }),
    ).toThrow(
      "tools selects no tool that is listed without a files directory, which attachments_save needs. Over HTTP the server serves no local files.",
    );
    expect(parseCli([], { ...env, REDMINE_MCP_TOOLS: "attachments_upload_link" })).toEqual({
      kind: "error",
      message:
        "REDMINE_MCP_TOOLS selects no tool that is listed without upload links, which attachments_upload_link needs. Over stdio the server hands out no upload links. Serve over --http instead. Set REDMINE_MCP_PUBLIC_URL to an https URL, or an http URL on localhost.",
    });
    expect(parseCli(["--http", "--tools", "attachments_upload_link"], env)).toEqual({
      kind: "error",
      message:
        "--tools selects no tool that is listed without upload links, which attachments_upload_link needs. Set REDMINE_MCP_PUBLIC_URL to an https URL, or an http URL on localhost.",
    });
    expect(() =>
      createRedmineMcpHandler({
        baseUrl: "http://redmine.test",
        tools: ["attachments_upload_link"],
      }),
    ).toThrow(
      "tools selects no tool that is listed without upload links, which attachments_upload_link needs. Set publicUrl to an https URL, or an http URL on localhost.",
    );
    expect(parseCli(["--http", "--read-only", "--tools", "attachments_upload_link"], env)).toEqual({
      kind: "error",
      message: '--tools selects no tool that the "read-only" access mode lists',
    });
    expect(
      parseCli(["--read-only"], { ...env, REDMINE_MCP_TOOLS: "attachments_save,issues_delete" }),
    ).toMatchObject({ kind: "error", message: expect.stringContaining("REDMINE_MCP_FILES_DIR") });
    expect(
      parseCli([], { ...env, REDMINE_MCP_TOOLS: "attachments_save,checklists_update" }),
    ).toEqual({
      kind: "error",
      message:
        "REDMINE_MCP_TOOLS selects no tool that is listed without the checklists plugin, which checklists_update needs. Add it to REDMINE_MCP_PLUGINS or --plugins.",
    });
    expect(() =>
      createRedmineMcpHandler({ baseUrl: "http://redmine.test", tools: ["checklists_update"] }),
    ).toThrow(
      "tools selects no tool that is listed without the checklists plugin, which checklists_update needs. Add it to the plugins option.",
    );
    expect(
      parseCli([], {
        ...env,
        REDMINE_MCP_TOOLS: "attachments_save",
        REDMINE_MCP_FILES_DIR: tmpdir(),
      }),
    ).toMatchObject({ kind: "serve", tools: ["attachments_save"] });
    expect(
      parseCli(["--read-only", "--tools", "issues"], { ...env, REDMINE_MCP_TOOLS: "issues_get" }),
    ).toMatchObject({ kind: "serve", tools: ["issues_get"] });
    expect(() =>
      createRedmineMcpHandler({
        baseUrl: "http://redmine.test",
        access: "no-delete",
        tools: ["issues_delete"],
      }),
    ).toThrow('tools selects no tool that the "no-delete" access mode lists');
  });

  it("stop the server at start on an unknown name, listing the groups", () => {
    const groups = [...TOOL_GROUPS.keys()].join(", ");
    expect(parseCli([], { ...env, REDMINE_MCP_TOOLS: "issues,timeentries" })).toEqual({
      kind: "error",
      message: `REDMINE_MCP_TOOLS names "timeentries", which is neither a group nor a tool. The groups are ${groups}.`,
    });
    expect(parseCli(["--http", "--tools", "wiki_read"], env)).toMatchObject({
      kind: "error",
      message: expect.stringMatching(/^--tools names "wiki_read".*The wiki tools are wiki_list, /),
    });
  });
});
