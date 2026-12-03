import { Ajv2020 } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import type { Client, Tool } from "@modelcontextprotocol/client";
import { createRedmine } from "@redmine-ts/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { lastJson, texts } from "../connect.ts";
import { connectTo, describeServers } from "./servers.ts";

// ajv-formats is CommonJS with its plugin on `default`.
const addFormats = addFormatsModule as unknown as typeof addFormatsModule.default;

const HIDDEN = "[hidden by @redmine-ts/mcp]";

function apiKeyValues(value: unknown): unknown[] {
  if (Array.isArray(value)) return value.flatMap(apiKeyValues);
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, field]) => [
    ...(key === "api_key" ? [field] : []),
    ...apiKeyValues(field),
  ]);
}

function apiKeyPaths(value: unknown, at = "$"): string[] {
  if (Array.isArray(value)) return value.flatMap((item, i) => apiKeyPaths(item, `${at}[${i}]`));
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, field]) => [
    ...(key === "api_key" ? [`${at}.${key}`] : []),
    ...apiKeyPaths(field, `${at}.${key}`),
  ]);
}

describeServers("API keys", (server) => {
  const asAdminSdk = createRedmine({ baseUrl: server.baseUrl, auth: { apiKey: server.adminKey } });
  const asUserSdk = createRedmine({ baseUrl: server.baseUrl, auth: { apiKey: server.userKey } });
  const ajv = new Ajv2020({ strict: true, allowUnionTypes: true, allErrors: true });
  addFormats(ajv);
  let asAdmin: Client;
  let asUser: Client;
  let tools: Tool[];
  let adminId: number;
  let userId: number;

  function keysIn(result: Awaited<ReturnType<Client["callTool"]>>): string[] {
    const sent = JSON.stringify(result);
    return [server.adminKey, server.userKey].filter((key) => sent.includes(key)).map(() => "a key");
  }

  async function returned(on: Client, name: string, args: Record<string, unknown>) {
    const result = await on.callTool({ name, arguments: args });
    expect(result.isError, `${name}: ${texts(result).join("\n")}`).toBeFalsy();
    const validate = ajv.compile(tools.find((tool) => tool.name === name)!.outputSchema!);
    expect(validate(result.structuredContent) ? [] : validate.errors, name).toEqual([]);
    expect(keysIn(result), name).toEqual([]);
    return {
      structuredContent: apiKeyValues(result.structuredContent),
      text: apiKeyValues(lastJson(result)),
    };
  }

  const placeholder = { structuredContent: [HIDDEN], text: [HIDDEN] };

  beforeAll(async () => {
    asAdmin = await connectTo(server);
    asUser = await connectTo(server, "full", { apiKey: server.userKey });
    tools = (await asAdmin.listTools()).tools;
    adminId = (await asAdminSdk.users.current()).id;
    userId = (await asUserSdk.users.current()).id;
  });

  it("gets api_key from Redmine on these paths, so the cases below check a real exposure", async () => {
    const sent = [
      [asAdminSdk, "users/current.json"],
      [asUserSdk, "users/current.json"],
      [asUserSdk, "my/account.json"],
      [asUserSdk, `users/${userId}.json`],
      [asAdminSdk, `users/${userId}.json`],
    ] as const;
    for (const [rm, path] of sent) {
      expect(apiKeyPaths(await rm.request({ method: "GET", path })), path).toEqual([
        "$.user.api_key",
      ]);
    }
  });

  it("returns the placeholder from users_current and my_account_get", async () => {
    for (const on of [asAdmin, asUser]) {
      expect(await returned(on, "users_current", {})).toEqual(placeholder);
      expect(await returned(on, "my_account_get", {})).toEqual(placeholder);
    }
  });

  it("returns the placeholder from users_get for the key's own user and, with an admin key, another user", async () => {
    expect(await returned(asUser, "users_get", { user_id: userId })).toEqual(placeholder);
    expect(await returned(asAdmin, "users_get", { user_id: adminId })).toEqual(placeholder);
    expect(await returned(asAdmin, "users_get", { user_id: userId })).toEqual(placeholder);
  });

  it("returns the placeholder from raw_request on the same paths", async () => {
    for (const path of ["users/current.json", "my/account.json", `users/${userId}.json`]) {
      expect(await returned(asAdmin, "raw_request", { method: "GET", path }), path).toEqual(
        placeholder,
      );
    }
  });

  it("returns no key from raw_request on users/current.xml, which carries the key as XML", async () => {
    const xml = await fetch(`${server.baseUrl}/users/current.xml`, {
      headers: { "X-Redmine-API-Key": server.userKey },
    }).then((response) => response.text());
    expect(xml.includes(server.userKey), "Redmine sends the key in XML").toBe(true);
    const result = await asUser.callTool({
      name: "raw_request",
      arguments: { method: "GET", path: "users/current.xml" },
    });
    expect(keysIn(result)).toEqual([]);
  });

  describe("the key's own text across a cut", () => {
    let issue_id: number | undefined;
    /** 3,990 characters, the user's key across character 4000, and more after it. */
    const text = () => `${"z".repeat(3_990)}${server.userKey}${"z".repeat(4_000)}`;
    const keyParts = (value: string) =>
      Array.from({ length: server.userKey.length - 3 }, (_, n) =>
        server.userKey.slice(n, n + 4),
      ).filter((part) => value.includes(part));

    beforeAll(async () => {
      const created = await asAdminSdk.issues.create({
        project_id: server.projectIdentifier,
        subject: `MCP key across a cut ${Date.now()}`,
        description: text(),
      });
      issue_id = created.id;
      await asAdminSdk.issues.update({ issue_id, notes: text() });
    });

    afterAll(async () => {
      if (issue_id !== undefined) await asAdminSdk.issues.delete({ issue_id }).catch(() => {});
    });

    it("issue_context cuts the description and the note after the key is hidden", async () => {
      const client = await connectTo(server, "full", {
        apiKey: server.userKey,
        maxResultBytes: 7_000,
      });
      for (const journals of [0, 1]) {
        const result = await client.callTool({
          name: "issue_context",
          arguments: { issue_id, journals },
        });
        expect(result.isError, texts(result).join("\n")).toBeFalsy();
        const context = result.structuredContent as {
          issue: { description: string };
          journals: { notes: string }[];
        };
        const cut = [context.issue.description, ...context.journals.map(({ notes }) => notes)];
        expect(
          cut.some((value) => value.includes("[clipped:")),
          `journals ${journals}`,
        ).toBe(true);
        for (const value of cut) expect(keyParts(value)).toEqual([]);
      }
    });

    it("the issue resource cuts the description and the note after the key is hidden", async () => {
      const read = await asUser.readResource({ uri: `redmine://issues/${issue_id}` });
      const markdown = (read.contents[0] as { text: string }).text;
      const cut = markdown.split("\n").filter((line) => line.includes("zzzz"));
      expect(cut).toHaveLength(2);
      for (const line of cut) expect(keyParts(line)).toEqual([]);
      expect(markdown.match(/\[clipped:/g)).toHaveLength(2);
    });
  });
});
