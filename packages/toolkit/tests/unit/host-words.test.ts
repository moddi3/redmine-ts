import type { Access } from "@redmine-ts/sdk";
import { describe, expect, test } from "vite-plus/test";
import { createRedmineTools, noneListed, noneListedText } from "../../src/index.ts";
import type { CallToolResult } from "../../src/index.ts";

/** The MCP server names these settings. A caller of createRedmineTools has none of them. */
const HOST_WORDS = /REDMINE_|--plugins|--tools|X-Redmine-API-Key|this server/i;

const refuse: typeof fetch = () => {
  throw new Error("the tools sent a request");
};

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function messageOf(result: CallToolResult): string {
  expect(result.isError).toBe(true);
  const [first] = result.content;
  return first?.type === "text" ? first.text : "";
}

describe("the texts of the tools name only the toolkit's own options", () => {
  test.each<Access>(["full", "no-delete", "read-only"])(
    "in the descriptions, schemas and instructions in %s",
    (access) => {
      const redmine = createRedmineTools(
        { baseUrl: "http://redmine.test", auth: { apiKey: "k" }, access, fetch: refuse },
        {
          plugins: ["checklists"],
          uploadLinks: { maxBytes: 1024, create: async () => [] },
        },
      );
      expect(redmine.instructions).not.toMatch(HOST_WORDS);
      for (const tool of redmine.tools) {
        expect(JSON.stringify(tool), tool.name).not.toMatch(HOST_WORDS);
      }
    },
  );

  test("in the refusals of call", async () => {
    const config = { baseUrl: "http://redmine.test", auth: { apiKey: "k" } };
    const offline = createRedmineTools({ ...config, fetch: refuse }, { tools: ["workflow"] });
    const unauthorized = createRedmineTools(
      { ...config, fetch: async () => json({ errors: [] }, 401) },
      {},
    );
    const messages = [
      messageOf(await offline.call("checklists_update", { issue_id: 7, add: [{ subject: "A" }] })),
      messageOf(await offline.call("issues_list", {})),
      messageOf(await offline.call("text_read", { uri: "redmine://issues/7" })),
      messageOf(await offline.call("attachments_upload", { filename: "a.txt", path: "a.txt" })),
      messageOf(
        await offline.call("attachments_upload", {
          filename: "a.txt",
          content_text: "x".repeat(6 * 1024 * 1024),
        }),
      ),
      messageOf(await unauthorized.call("issues_get", { issue_id: 7 })),
    ];
    for (const message of messages) {
      expect(message).not.toMatch(HOST_WORDS);
    }
    expect(messages[0]).toContain("the plugins option");
    expect(messages[1]).toContain("the tools option");
  });
});

describe("noneListed", () => {
  test("returns why none of the tools would be listed, and the host writes the text", () => {
    expect(noneListed(new Set(["checklists_update"]), "full", undefined)).toEqual({
      kind: "plugin",
      plugin: "checklists",
      tool: "checklists_update",
    });
    expect(noneListed(new Set(["attachments_save"]), "full", undefined)).toEqual({
      kind: "files_dir",
      tool: "attachments_save",
    });
    expect(noneListed(new Set(["attachments_upload_link"]), "full", undefined)).toEqual({
      kind: "upload_links",
      tool: "attachments_upload_link",
    });
    expect(
      noneListed(new Set(["attachments_save", "attachments_upload_link"]), "full", undefined),
    ).toEqual({ kind: "upload_links", tool: "attachments_upload_link" });
    expect(noneListed(new Set(["attachments_upload_link"]), "read-only", undefined)).toEqual({
      kind: "access",
      access: "read-only",
      version: undefined,
    });
    expect(noneListed(new Set(["issues_delete"]), "read-only", "6.1")).toEqual({
      kind: "access",
      access: "read-only",
      version: "6.1",
    });
    expect(
      noneListed(new Set(["attachments_save"]), "full", undefined, { dir: "/tmp" }),
    ).toBeUndefined();
  });

  test("has a default English text that names the toolkit's options", () => {
    const plugin = noneListedText({
      kind: "plugin",
      plugin: "checklists",
      tool: "checklists_update",
    });
    expect(plugin).toContain("checklists");
    expect(plugin).toContain("plugins option");
    expect(plugin).toContain("checklists_update");
    const filesDir = noneListedText({ kind: "files_dir", tool: "attachments_save" });
    expect(filesDir).toContain("files option");
    expect(filesDir).toContain("attachments_save");
    const uploadLinks = noneListedText({ kind: "upload_links", tool: "attachments_upload_link" });
    expect(uploadLinks).toContain("uploadLinks option");
    expect(uploadLinks).toContain("attachments_upload_link");
    const access = noneListedText({ kind: "access", access: "read-only", version: "6.1" });
    expect(access).toContain('"read-only"');
    expect(access).toContain("6.1");
  });
});
