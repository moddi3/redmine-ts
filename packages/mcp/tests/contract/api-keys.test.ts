import type { Client, Tool } from "@modelcontextprotocol/client";
import { createRedmine } from "@redmine-ts/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { lastJson, textContents, texts } from "../connect.ts";
import type { ToolArgs } from "../connect.ts";
import { checkedOutput, createAjv } from "../output.ts";
import { connectTo } from "./servers.ts";
import { describeServers } from "../../../toolkit/tests/contract/env.ts";

const HIDDEN = "[hidden by @redmine-ts/toolkit]";

function apiKeyValues(value: unknown): Array<unknown> {
  if (Array.isArray(value)) {
    return value.flatMap(apiKeyValues);
  }
  if (typeof value !== "object" || value === null) {
    return [];
  }
  const entries: Array<[string, unknown]> = Object.entries(value);
  return entries.flatMap(([key, field]) => [
    ...(key === "api_key" ? [field] : []),
    ...apiKeyValues(field),
  ]);
}

function apiKeyPaths(value: unknown, at = "$"): Array<string> {
  if (Array.isArray(value)) {
    return value.flatMap((item, i) => apiKeyPaths(item, `${at}[${i}]`));
  }
  if (typeof value !== "object" || value === null) {
    return [];
  }
  return Object.entries(value).flatMap(([key, field]) => [
    ...(key === "api_key" ? [`${at}.${key}`] : []),
    ...apiKeyPaths(field, `${at}.${key}`),
  ]);
}

describeServers("API keys", (server) => {
  const asAdminSdk = createRedmine({ baseUrl: server.baseUrl, auth: { apiKey: server.adminKey } });
  const asUserSdk = createRedmine({ baseUrl: server.baseUrl, auth: { apiKey: server.jsmithKey } });
  const ajv = createAjv();
  let asAdmin: Client;
  let asUser: Client;
  let tools: Array<Tool>;
  let adminId: number;
  let userId: number;

  function keysIn(result: Awaited<ReturnType<Client["callTool"]>>): Array<string> {
    const sent = JSON.stringify(result);
    return [server.adminKey, server.jsmithKey].flatMap((key) =>
      sent.includes(key) ? ["a key"] : [],
    );
  }

  async function returned(on: Client, name: string, args: ToolArgs) {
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
    asUser = await connectTo(server, "full", { apiKey: server.jsmithKey });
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
      headers: { "X-Redmine-API-Key": server.jsmithKey },
    }).then((response) => response.text());
    expect(xml.includes(server.jsmithKey), "Redmine sends the key in XML").toBe(true);
    const result = await asUser.callTool({
      name: "raw_request",
      arguments: { method: "GET", path: "users/current.xml" },
    });
    expect(keysIn(result)).toEqual([]);
  });

  describe("the key's own text across a cut", () => {
    let issue_id: number | undefined;
    const OVERVIEW = 32_000 / 8 - 2;
    const text = () => `${"z".repeat(OVERVIEW - 10)}${server.jsmithKey}${"z".repeat(30_000)}`;
    const keyParts = (value: string) =>
      Array.from({ length: server.jsmithKey.length - 3 }, (_, n) =>
        server.jsmithKey.slice(n, n + 4),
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
      if (issue_id !== undefined) {
        await asAdminSdk.issues.delete({ issue_id }).catch(() => {});
      }
    });

    it("issue_context cuts the description and the note after the key is hidden", async () => {
      const client = await connectTo(server, "full", { apiKey: server.jsmithKey });
      for (const journals of [0, 1]) {
        const result = await client.callTool({
          name: "issue_context",
          arguments: { issue_id, journals },
        });
        expect(result.isError, texts(result).join("\n")).toBeFalsy();
        const context = checkedOutput<{
          issue: { description: string; description_range?: object };
          journals: Array<{ notes: string; notes_range?: object }>;
        }>(ajv, tools, "issue_context", result.structuredContent);
        const cut = [context.issue.description, ...context.journals.map(({ notes }) => notes)];
        expect(
          [context.issue, ...context.journals].some(
            (holder) => "description_range" in holder || "notes_range" in holder,
          ),
          `journals ${journals}`,
        ).toBe(true);
        for (const value of cut) {
          expect(keyParts(value)).toEqual([]);
        }
      }
    });

    it("the issue resource cuts the description and the note after the key is hidden", async () => {
      const read = await asUser.readResource({ uri: `redmine://issues/${issue_id}` });
      const markdown = textContents(read.contents)[0]!.text;
      const cut = markdown.split("\n").filter((line) => line.includes("zzzz"));
      expect(cut).toHaveLength(2);
      for (const line of cut) {
        expect(keyParts(line)).toEqual([]);
      }
      const shown = markdown.matchAll(/\[shown (\d+) of \d+ characters; the rest: text_read /g);
      expect([...shown].map((match) => Number(match[1]))).toEqual([OVERVIEW, OVERVIEW]);
    });
  });
});
