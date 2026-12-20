import { readFileSync, writeFileSync } from "node:fs";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import type { JSONRPCMessage } from "@modelcontextprotocol/client";
import type { Access } from "@redmine-ts/sdk";
import { describe, expect, it } from "vite-plus/test";
import pkg from "../../package.json" with { type: "json" };
import { createRedmineMcpServer } from "../../src/index.ts";

const ACCESS: ReadonlyArray<Access> = ["full", "no-delete", "read-only"];

const UPDATE = process.env.UPDATE_LISTING === "1";

const VERSION = "<package.json version>";

const at = (file: string): URL => new URL(`../listing/${file}`, import.meta.url);

type Json = null | boolean | number | string | Array<Json> | { [key: string]: Json };
type JsonRecord = { [key: string]: Json };

interface Answers {
  readonly initialize: JsonRecord;
  readonly "tools/list": JsonRecord;
  readonly "resources/templates/list": JsonRecord;
}

function parse(text: string): Json {
  const value: Json = JSON.parse(text);
  return value;
}

const isRecord = (value: Json | undefined): value is JsonRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function record(value: Json | undefined, what: string): JsonRecord {
  if (!isRecord(value)) {
    throw new TypeError(`${what} is not an object`);
  }
  return value;
}

function list(value: Json | undefined, what: string): Array<Json> {
  if (!Array.isArray(value)) {
    throw new TypeError(`${what} is not an array`);
  }
  return value;
}

async function answers(access: Access): Promise<Answers> {
  const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
  const server = createRedmineMcpServer({
    baseUrl: "http://redmine.test",
    auth: { apiKey: "test-key" },
    access,
    fetch: () => Promise.reject(new Error("listing sends no request")),
  });
  await server.connect(serverEnd);
  const results: Array<Json> = [];
  const client = new Client({ name: "redmine-mcp-tests", version: "0.0.0" });
  const connected = client.connect(clientEnd);
  const receive = clientEnd.onmessage;
  clientEnd.onmessage = (message: JSONRPCMessage, extra) => {
    if ("result" in message) {
      results.push(parse(JSON.stringify(message.result)));
    }
    receive?.(message, extra);
  };
  await connected;
  await client.listTools();
  await client.listResourceTemplates();
  await client.close();
  const [initialize, tools, templates] = results.map((result, index) =>
    record(result, `result ${index}`),
  );
  const serverInfo = record(initialize?.serverInfo, "serverInfo");
  expect(serverInfo.version, "serverInfo.version").toBe(pkg.version);
  return {
    initialize: { ...initialize, serverInfo: { ...serverInfo, version: VERSION } },
    "tools/list": record(tools, "tools/list"),
    "resources/templates/list": record(templates, "resources/templates/list"),
  };
}

const toolsOf = (answer: Answers): Array<JsonRecord> =>
  list(answer["tools/list"].tools, "tools").map((tool) => record(tool, "tool"));

const nameOf = (tool: JsonRecord): string => String(tool.name);

function readTools(): Map<string, string> {
  const lines = readFileSync(at("tools.jsonl"), "utf8").trimEnd().split("\n");
  return new Map(lines.map((line) => [nameOf(record(JSON.parse(line), "tool")), line]));
}

// Runs only with UPDATE_LISTING=1, to rewrite the recorded answers.
describe.runIf(UPDATE)("update the listing", () => {
  it("writes every answer", async () => {
    const full = await answers("full");
    const shared = new Map(toolsOf(full).map((tool) => [nameOf(tool), JSON.stringify(tool)]));
    writeFileSync(at("tools.jsonl"), [...shared.values()].map((line) => `${line}\n`).join(""));
    for (const access of ACCESS) {
      const answer = access === "full" ? full : await answers(access);
      const tools = toolsOf(answer).map((tool) =>
        shared.get(nameOf(tool)) === JSON.stringify(tool) ? nameOf(tool) : tool,
      );
      const file = { ...answer, "tools/list": { ...answer["tools/list"], tools } };
      writeFileSync(at(`${access}.json`), `${JSON.stringify(file, null, 2)}\n`);
    }
  });
});

// UPDATE_LISTING=1 rewrites the recorded answers instead of comparing with them.
describe.skipIf(UPDATE)("the server's answers", () => {
  it.each(ACCESS)("stay the same for %s access, byte for byte", async (access) => {
    const shared = readTools();
    const expected = record(JSON.parse(readFileSync(at(`${access}.json`), "utf8")), access);
    const listed = record(expected["tools/list"], "tools/list");
    const tools = list(listed.tools, "tools").map((tool) =>
      typeof tool === "string" ? parse(shared.get(tool) ?? JSON.stringify(tool)) : tool,
    );
    const answer = await answers(access);
    expect(JSON.stringify(answer.initialize), "initialize").toBe(
      JSON.stringify(expected.initialize),
    );
    expect(JSON.stringify(answer["resources/templates/list"]), "resources/templates/list").toBe(
      JSON.stringify(expected["resources/templates/list"]),
    );
    expect(toolsOf(answer).map(nameOf), "tool names").toEqual(
      tools.map((tool) => nameOf(record(tool, "tool"))),
    );
    expect(JSON.stringify(answer["tools/list"]), "tools/list").toBe(
      JSON.stringify({ ...listed, tools }),
    );
  });
});
